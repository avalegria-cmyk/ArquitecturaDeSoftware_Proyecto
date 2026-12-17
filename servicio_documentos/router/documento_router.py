"""Documentos firmables: generar la solicitud aprobada, ver el PDF y firmar en un espacio."""
import asyncio

from fastapi import APIRouter, Body, Depends, HTTPException
from fastapi.responses import Response

from config.database import SessionLocal
from models.documento import Documento
from seguridad import Usuario, usuario_actual
from services import clientes, documentos
from services.mensajeria import publicar

router = APIRouter(prefix="/api/v1/documents", tags=["Documentos"])


def _gestor(usuario: Usuario) -> None:
    if not usuario.gestiona:
        raise HTTPException(403, "Solo el técnico y el jefe de laboratorio acceden a los documentos.")


def _buscar(db, documento_id: int) -> Documento:
    documento = db.get(Documento, documento_id)
    if documento is None:
        raise HTTPException(404, "El documento no existe.")
    return documento


@router.get("")
def lista(usuario: Usuario = Depends(usuario_actual)):
    _gestor(usuario)
    with SessionLocal() as db:
        return {"documents": [documentos.publico(d, usuario) for d in db.query(Documento).order_by(Documento.id.desc()).all()]}


@router.get("/requests")
async def solicitudes_sin_documento(usuario: Usuario = Depends(usuario_actual)):
    """Reservas ya aceptadas en sus tres etapas que todavía no tienen documento."""
    _gestor(usuario)
    aceptadas = await clientes.reservas_aceptadas()
    with SessionLocal() as db:
        con_documento = {r for (r,) in db.query(Documento.referencia_id).filter_by(tipo=documentos.TIPO_SOLICITUD).all()}
    return {"requests": [{
        "id": r["id"], "requester": r["requester"]["name"], "teacher": r["teacher"]["name"],
        "equipment": f"{r['equipment']['code']} · {r['equipment']['name']}", "startsAt": r["startsAt"], "endsAt": r["endsAt"],
    } for r in aceptadas if r["id"] not in con_documento]}


@router.get("/movements")
async def acciones_sin_acta(usuario: Usuario = Depends(usuario_actual)):
    """Acciones en lote que hizo el usuario y que todavía no tienen su acta."""
    _gestor(usuario)
    recientes = await clientes.movimientos(usuario.id)
    with SessionLocal() as db:
        con_acta = {(t, r) for (t, r) in db.query(Documento.tipo, Documento.referencia_id).filter(Documento.tipo.in_(documentos.TIPOS_ACTA)).all()}
    return {"movements": [{
        "id": m["id"], "action": m["action"], "reason": m["reason"], "at": m["at"],
        "equipment": ", ".join(i["code"] for i in m["items"]), "count": len(m["items"]),
    } for m in recientes if (documentos.ACTAS[m["action"]][0], m["id"]) not in con_acta]}


@router.post("", status_code=201)
async def crear(datos: dict = Body(...), usuario: Usuario = Depends(usuario_actual)):
    movimiento_id = datos.get("movementId")
    if movimiento_id is not None:
        _gestor(usuario)
        if not isinstance(movimiento_id, int) or isinstance(movimiento_id, bool) or movimiento_id < 1:
            raise HTTPException(422, "Indica la acción de la que se genera el acta.")
        movimiento = await clientes.movimiento(movimiento_id)
        if movimiento is None:
            raise HTTPException(404, "La acción no existe.")
        if movimiento["actor"]["id"] != usuario.id:
            raise HTTPException(403, "El acta la genera quien realizó la acción.")
        documento = await asyncio.to_thread(documentos.crear_acta, usuario, movimiento)
        await publicar(f"document.created:{documento.id}", usuario.id)
        return {"document": documentos.publico(documento, usuario)}
    if usuario.role != "encargado":
        raise HTTPException(403, "El documento lo genera el técnico de laboratorio.")
    reserva_id = datos.get("reservationId")
    if not isinstance(reserva_id, int) or reserva_id < 1:
        raise HTTPException(422, "Indica la solicitud de préstamo.")
    reserva = await clientes.reserva(reserva_id)
    if reserva is None:
        raise HTTPException(404, "La solicitud no existe.")
    if reserva.get("status") != "aceptado":
        raise HTTPException(409, "El documento se genera cuando la solicitud ya fue aprobada en sus tres etapas.")
    documento = await asyncio.to_thread(documentos.crear_solicitud, usuario, reserva)
    await publicar(f"document.created:{documento.id}", usuario.id)
    return {"document": documentos.publico(documento, usuario)}


@router.get("/{documento_id}")
def detalle(documento_id: int, usuario: Usuario = Depends(usuario_actual)):
    _gestor(usuario)
    with SessionLocal() as db:
        return {"document": documentos.publico(_buscar(db, documento_id), usuario)}


@router.get("/{documento_id}/pdf")
def descargar(documento_id: int, usuario: Usuario = Depends(usuario_actual)):
    _gestor(usuario)
    with SessionLocal() as db:
        documento = _buscar(db, documento_id)
        return Response(documento.pdf, media_type="application/pdf", headers={
            "Content-Disposition": f'inline; filename="{documento.folio}.pdf"', "Cache-Control": "no-store", "X-Document-Sha256": documento.sha256})


@router.post("/{documento_id}/signatures")
async def firmar(documento_id: int, datos: dict = Body(...), usuario: Usuario = Depends(usuario_actual)):
    _gestor(usuario)
    espacio = datos.get("space")
    contrasena = datos.get("password")
    visible = datos.get("visible", True)
    if not isinstance(espacio, str) or not isinstance(contrasena, str) or not contrasena:
        raise HTTPException(422, "Selecciona el espacio e ingresa la contraseña de tu firma.")
    if not isinstance(visible, bool):
        raise HTTPException(422, "Indica si la firma se muestra o no en el documento.")
    documento = await asyncio.to_thread(documentos.firmar_espacio, documento_id, espacio, usuario, contrasena, visible)
    await publicar(f"document.signed:{documento.id}:{espacio}", usuario.id)
    return {"document": documentos.publico(documento, usuario), "message": "Documento firmado electrónicamente."}
