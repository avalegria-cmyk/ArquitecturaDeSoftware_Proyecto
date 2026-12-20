"""Reglas de los documentos firmables.

- Solo el técnico de laboratorio genera la «Solicitud aprobada de préstamo» de una reserva aceptada.
- El acta de una acción en lote (mantenimiento, traslado, responsable, baja) la genera quien hizo la acción.
- Espacio izquierdo («elaborado»): lo firma quien generó el documento.
- Espacio derecho («aprobado»): lo firma el otro rol (si elaboró el técnico aprueba el jefe y al revés),
  después de «elaborado». Nunca la misma persona en los dos espacios.
- Si la contraseña no coincide con la firma guardada, no se firma nada.
"""
import hashlib
import os
from datetime import datetime, timezone

from fastapi import HTTPException

from config.database import SessionLocal
from models.documento import Documento, EspacioFirma, FirmaUsuario
from seguridad import ROLES, Usuario
from services import certificados, firmar, intentos, pdf

TIPO_SOLICITUD = "solicitud_prestamo"
ROL_ESPACIO = {"elaborado": "encargado", "aprobado": "administrador"}
# Tipo de documento de cada acta y prefijo de su folio.
ACTAS = {"mantenimiento": ("acta_mantenimiento", "AMT"), "traslado": ("acta_traslado", "ATR"),
         "responsable": ("acta_responsable", "ACR"), "baja": ("informe_baja", "IBJ")}
TIPOS_ACTA = {tipo for tipo, _ in ACTAS.values()}
# Quien aprueba es siempre el otro rol: una persona no aprueba lo que ella misma elaboró.
ROL_APROBADOR = {"encargado": "administrador", "administrador": "encargado"}


def motivo(documento: Documento, espacio: str) -> str:
    if espacio == "aprobado":
        rol = next((e.rol for e in documento.espacios if e.nombre == "aprobado"), "administrador")
        return f"Aprobación del {ROLES.get(rol, rol).lower()}"
    return "Elaboración de la solicitud aprobada de préstamo" if documento.tipo == TIPO_SOLICITUD else f"Elaboración: {documento.titulo}"


def url_verificacion(folio: str) -> str:
    return f"{os.getenv('APP_ORIGIN', 'http://localhost:8088').rstrip('/')}/api/v1/verification/{folio}"


def iso(fecha: datetime | None) -> str | None:
    if fecha is None:
        return None
    if fecha.tzinfo is None:
        fecha = fecha.replace(tzinfo=timezone.utc)
    return fecha.astimezone(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")


def puede_firmar(documento: Documento, espacio: EspacioFirma, usuario: Usuario) -> bool:
    if espacio.firmado is not None:
        return False
    anteriores_listos = all(e.firmado is not None for e in documento.espacios if e.orden < espacio.orden)
    if not anteriores_listos:
        return False
    if espacio.nombre == "elaborado":
        return usuario.id == documento.creado_por_id
    # Quien elaboró o ya firmó otro espacio no puede aprobar el mismo documento.
    if usuario.id == documento.creado_por_id or any(e.firmante_id == usuario.id for e in documento.espacios):
        return False
    return usuario.role == espacio.rol


def publico(documento: Documento, usuario: Usuario | None = None) -> dict:
    espacios = [{
        "name": e.nombre, "label": e.etiqueta, "role": e.rol, "roleLabel": ROLES.get(e.rol, e.rol), "order": e.orden,
        "page": e.pagina, "box": [e.x1, e.y1, e.x2, e.y2],
        "signedBy": e.firmante_nombre, "certificateHolder": e.titular_certificado, "signedAt": iso(e.firmado),
        "visible": (e.visible is not False) if e.firmado is not None else None,
        "canSign": bool(usuario and puede_firmar(documento, e, usuario)),
    } for e in documento.espacios]
    return {
        "id": documento.id, "folio": documento.folio, "type": documento.tipo, "title": documento.titulo,
        "reservationId": documento.referencia_id if documento.tipo == TIPO_SOLICITUD else None,
        "movementId": documento.referencia_id if documento.tipo in TIPOS_ACTA else None, "status": documento.estado, "sha256": documento.sha256,
        "createdBy": {"id": documento.creado_por_id, "name": documento.creado_por_nombre},
        "createdAt": iso(documento.creado), "updatedAt": iso(documento.actualizado),
        "verificationUrl": url_verificacion(documento.folio), "spaces": espacios,
        "canSign": any(e["canSign"] for e in espacios),
    }


def crear_solicitud(usuario: Usuario, reserva: dict) -> Documento:
    with SessionLocal() as db:
        if db.query(Documento).filter_by(tipo=TIPO_SOLICITUD, referencia_id=reserva["id"]).first():
            raise HTTPException(409, "Esta solicitud ya tiene su documento generado.")
        ahora = datetime.now(timezone.utc)
        documento = Documento(tipo=TIPO_SOLICITUD, referencia_id=reserva["id"], titulo="Solicitud aprobada de préstamo de equipo",
                              pdf=b"", sha256="", creado_por_id=usuario.id, creado_por_nombre=usuario.name, creado=ahora, actualizado=ahora)
        db.add(documento)
        db.flush()  # obtiene el id para el folio correlativo
        documento.folio = f"SAP-{ahora:%Y}-{documento.id:05d}"
        contenido, espacios = pdf.solicitud_prestamo(reserva, documento.folio, url_verificacion(documento.folio), ahora)
        contenido = firmar.con_campos(contenido, espacios)
        documento.pdf = contenido
        documento.sha256 = hashlib.sha256(contenido).hexdigest()
        for orden, (espacio, (_, accion, rol_visible)) in enumerate(zip(espacios, pdf.ESPACIOS), start=1):
            documento.espacios.append(EspacioFirma(
                nombre=espacio.nombre, etiqueta=f"{accion}: {rol_visible}", rol=ROL_ESPACIO[espacio.nombre], orden=orden,
                pagina=espacio.pagina, x1=espacio.caja[0], y1=espacio.caja[1], x2=espacio.caja[2], y2=espacio.caja[3]))
        db.commit()
        return documento


def crear_acta(usuario: Usuario, movimiento: dict) -> Documento:
    """Acta de una acción en lote. Firma a la izquierda quien la hizo y a la derecha el otro rol."""
    tipo, prefijo = ACTAS[movimiento["action"]]
    with SessionLocal() as db:
        if db.query(Documento).filter_by(tipo=tipo, referencia_id=movimiento["id"]).first():
            raise HTTPException(409, "Esta acción ya tiene su acta generada.")
        ahora = datetime.now(timezone.utc)
        documento = Documento(tipo=tipo, referencia_id=movimiento["id"], titulo=pdf.ACTAS[movimiento["action"]][1],
                              pdf=b"", sha256="", creado_por_id=usuario.id, creado_por_nombre=usuario.name, creado=ahora, actualizado=ahora)
        db.add(documento)
        db.flush()
        documento.folio = f"{prefijo}-{ahora:%Y}-{documento.id:05d}"
        contenido, espacios = pdf.acta(movimiento, documento.folio, url_verificacion(documento.folio), ahora, usuario.role)
        contenido = firmar.con_campos(contenido, espacios)
        documento.pdf = contenido
        documento.sha256 = hashlib.sha256(contenido).hexdigest()
        aprobador = ROL_APROBADOR.get(usuario.role, "administrador")
        etiquetas = {"elaborado": ("Elaborado por", ROLES.get(usuario.role, usuario.role), usuario.role),
                     "aprobado": ("Aprobado por", ROLES.get(aprobador, aprobador), aprobador)}
        for orden, espacio in enumerate(espacios, start=1):
            accion, rol_visible, rol = etiquetas[espacio.nombre]
            documento.espacios.append(EspacioFirma(
                nombre=espacio.nombre, etiqueta=f"{accion}: {rol_visible}", rol=rol, orden=orden,
                pagina=espacio.pagina, x1=espacio.caja[0], y1=espacio.caja[1], x2=espacio.caja[2], y2=espacio.caja[3]))
        db.commit()
        return documento


def firmar_espacio(documento_id: int, nombre: str, usuario: Usuario, contrasena: str, visible: bool = True) -> Documento:
    if intentos.bloqueado(usuario.id):
        raise HTTPException(429, "Demasiados intentos con una contraseña incorrecta. Espera unos minutos y vuelve a intentar.")
    with SessionLocal() as db:
        # Bloquea la fila: dos personas no pueden firmar la misma versión del PDF a la vez.
        documento = db.query(Documento).filter_by(id=documento_id).with_for_update().first()
        if documento is None:
            raise HTTPException(404, "El documento no existe.")
        espacio = next((e for e in documento.espacios if e.nombre == nombre), None)
        if espacio is None:
            raise HTTPException(422, "Selecciona un espacio de firma válido.")
        if espacio.firmado is not None:
            raise HTTPException(409, "Ese espacio ya está firmado.")
        if not puede_firmar(documento, espacio, usuario):
            if any(e.firmado is None for e in documento.espacios if e.orden < espacio.orden):
                raise HTTPException(409, "Primero debe firmar quien elaboró el documento.")
            if espacio.nombre == "aprobado" and usuario.id == documento.creado_por_id:
                raise HTTPException(403, "Quien elaboró el documento no puede aprobarlo. Lo aprueba el "
                                    f"{ROLES.get(espacio.rol, espacio.rol).lower()}.")
            raise HTTPException(403, "Este espacio de firma le corresponde a otra persona.")
        guardada = db.get(FirmaUsuario, usuario.id)
        if guardada is None:
            raise HTTPException(409, "Primero carga tu firma electrónica (.p12) en tu perfil.")
        p12 = certificados.descifrar(guardada.contenido, usuario.id)
        try:
            info = certificados.validar(p12, contrasena)
            firmado = firmar.firmar(documento.pdf, espacio.nombre, p12, contrasena, url_verificacion(documento.folio), motivo(documento, espacio.nombre), visible=visible)
        except certificados.FirmaInvalida as error:
            intentos.fallo(usuario.id)
            raise HTTPException(422, str(error))
        intentos.limpiar(usuario.id)
        ahora = datetime.now(timezone.utc)
        documento.pdf = firmado
        documento.sha256 = hashlib.sha256(firmado).hexdigest()
        documento.actualizado = ahora
        espacio.firmante_id = usuario.id
        espacio.firmante_nombre = usuario.name
        espacio.titular_certificado = info.titular
        espacio.serie_certificado = info.serie
        espacio.firmado = ahora
        espacio.visible = visible
        if all(e.firmado is not None for e in documento.espacios):
            documento.estado = "firmado"
        db.commit()
        return documento


def guardar_firma(usuario: Usuario, contenido: bytes, contrasena: str) -> FirmaUsuario:
    info = certificados.validar(contenido, contrasena)
    with SessionLocal() as db:
        firma = db.get(FirmaUsuario, usuario.id) or FirmaUsuario(user_id=usuario.id)
        firma.contenido = certificados.cifrar(contenido, usuario.id)
        firma.titular, firma.cedula, firma.emisor, firma.serie = info.titular, info.cedula, info.emisor, info.serie
        firma.valido_desde, firma.valido_hasta = info.valido_desde, info.valido_hasta
        firma.cargado = datetime.now(timezone.utc)
        db.merge(firma)
        db.commit()
        return firma


def firma_publica(firma: FirmaUsuario | None) -> dict | None:
    if firma is None:
        return None
    hasta = firma.valido_hasta if firma.valido_hasta.tzinfo else firma.valido_hasta.replace(tzinfo=timezone.utc)
    return {"holder": firma.titular, "idNumber": firma.cedula, "issuer": firma.emisor, "serial": firma.serie,
            "validFrom": iso(firma.valido_desde), "validUntil": iso(firma.valido_hasta), "uploadedAt": iso(firma.cargado),
            "expired": hasta < datetime.now(timezone.utc)}
