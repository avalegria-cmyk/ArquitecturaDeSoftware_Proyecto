"""Pruebas del flujo de firma: perfil, generación, orden de firmas y verificación."""
from datetime import datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient

import generar_p12_prueba as g
from config.database import Base, engine
from main import app
from services import certificados, clientes, intentos

CLAVE = g.CONTRASENA_PRUEBA
TECNICO = {"X-User-Id": "3", "X-User-Role": "encargado", "X-User-Name": "Tecnico Demo", "X-Internal-Token": "prueba"}
JEFE = {"X-User-Id": "1", "X-User-Role": "administrador", "X-User-Name": "Jefe Demo", "X-Internal-Token": "prueba"}
ESTUDIANTE = {"X-User-Id": "9", "X-User-Role": "estudiante", "X-User-Name": "Ana", "X-Internal-Token": "prueba"}
RESERVA = {
    "id": 7, "status": "aceptado", "purpose": "Práctica de redes", "startsAt": "2026-12-18T14:00:00Z", "endsAt": "2026-12-18T16:00:00Z",
    "requester": {"name": "Ana Pérez", "email": "ana@espe.edu.ec"}, "teacher": {"name": "Docente Demo", "email": "docente@espe.edu.ec"},
    "equipment": {"code": "LAP-001", "name": "Laptop", "category": "Laptops", "location": "Laboratorio 1"},
    "createdAt": "2026-12-16T15:00:00Z",
    # Misma forma que GET /internal/reservations/:id de Reservas.
    "timeline": [{"key": "enviado", "state": "completado", "actor": "Ana Pérez", "at": "2026-12-16T15:00:00Z", "note": None},
                 {"key": "docente", "state": "completado", "actor": "Docente Demo", "at": "2026-12-16T16:00:00Z", "note": None},
                 {"key": "jefe_laboratorio", "state": "completado", "actor": "Jefe Demo", "at": "2026-12-16T17:00:00Z", "note": None},
                 {"key": "encargado_laboratorio", "state": "completado", "actor": "Tecnico Demo", "at": "2026-12-17T13:00:00Z", "note": "Revisado"}],
}

SITUACION = {"status": "disponible", "location": "Laboratorio 1", "labId": 1, "seat": "A1", "responsible": {"id": 9, "name": "Kevin Chuquitarco"}}
# Misma forma que GET /internal/movements/:id de Catálogo.
MOVIMIENTO = {
    "id": 4, "action": "traslado", "reason": "Reorganización del bloque B", "at": "2026-12-17T15:00:00Z",
    "actor": {"id": 1, "name": "Jefe Demo", "role": "administrador"}, "lab": {"id": 6, "name": "Laboratorio 6"}, "responsible": None,
    "items": [{"id": 1, "code": "LAP-001", "name": "Laptop", "category": "Laptops", "before": SITUACION,
               "after": dict(SITUACION, location="Laboratorio 6", labId=6, seat="B2")}],
}


@pytest.fixture(scope="module")
def ca():
    return g.autoridad()


@pytest.fixture()
def cliente(monkeypatch):
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    intentos._fallos.clear()

    async def reserva(reserva_id):
        return dict(RESERVA, id=reserva_id) if reserva_id < 100 else None

    async def aceptadas():
        return [RESERVA]

    monkeypatch.setattr(clientes, "reserva", reserva)
    monkeypatch.setattr(clientes, "reservas_aceptadas", aceptadas)

    async def movimiento(movimiento_id):
        return dict(MOVIMIENTO, id=movimiento_id) if movimiento_id < 100 else None

    async def movimientos(actor_id):
        return [MOVIMIENTO, dict(MOVIMIENTO, id=5, action="baja")] if actor_id == 1 else []

    monkeypatch.setattr(clientes, "movimiento", movimiento)
    monkeypatch.setattr(clientes, "movimientos", movimientos)
    with TestClient(app) as c:
        yield c


def cargar(cliente, cabeceras, p12, clave=CLAVE):
    return cliente.put("/api/v1/signatures/me", headers=cabeceras, files={"file": ("firma.p12", p12, "application/x-pkcs12")}, data={"password": clave})


def test_carga_de_firma_valida_y_no_guarda_contrasena(cliente, ca):
    p12 = g.p12("TECNICO DEMO", "1700000001", *ca)
    assert cargar(cliente, TECNICO, p12, "otra").status_code == 422
    r = cargar(cliente, TECNICO, p12)
    assert r.status_code == 200 and r.json()["signature"]["holder"] == "TECNICO DEMO"
    from config.database import SessionLocal
    from models.documento import FirmaUsuario
    with SessionLocal() as db:
        guardada = db.get(FirmaUsuario, 3)
        assert guardada.contenido != p12 and CLAVE.encode() not in guardada.contenido
        assert certificados.descifrar(guardada.contenido, 3) == p12


def test_firma_caducada_se_rechaza(cliente, ca):
    vieja = g.p12("CADUCADA", "1", *ca, dias=10, desde=datetime.now(timezone.utc) - timedelta(days=40))
    r = cargar(cliente, TECNICO, vieja)
    assert r.status_code == 422 and "caducó" in r.json()["message"]


def test_solo_el_tecnico_genera_y_una_vez_por_solicitud(cliente):
    assert cliente.post("/api/v1/documents", headers=JEFE, json={"reservationId": 7}).status_code == 403
    assert cliente.post("/api/v1/documents", headers=ESTUDIANTE, json={"reservationId": 7}).status_code == 403
    r = cliente.post("/api/v1/documents", headers=TECNICO, json={"reservationId": 7})
    assert r.status_code == 201
    doc = r.json()["document"]
    assert doc["folio"].startswith("SAP-") and [e["name"] for e in doc["spaces"]] == ["elaborado", "aprobado"]
    assert cliente.post("/api/v1/documents", headers=TECNICO, json={"reservationId": 7}).status_code == 409
    assert cliente.get("/api/v1/documents/requests", headers=TECNICO).json()["requests"] == []


def test_flujo_completo_de_firmas(cliente, ca):
    cargar(cliente, TECNICO, g.p12("TECNICO DEMO", "1700000001", *ca))
    cargar(cliente, JEFE, g.p12("JEFE DEMO", "1700000002", *ca))
    doc = cliente.post("/api/v1/documents", headers=TECNICO, json={"reservationId": 7}).json()["document"]
    url = f"/api/v1/documents/{doc['id']}/signatures"

    # El jefe no puede firmar antes que el técnico, ni en el espacio del técnico.
    assert cliente.post(url, headers=JEFE, json={"space": "aprobado", "password": CLAVE}).status_code == 409
    assert cliente.post(url, headers=JEFE, json={"space": "elaborado", "password": CLAVE}).status_code == 403
    # Contraseña incorrecta: no se firma.
    r = cliente.post(url, headers=TECNICO, json={"space": "elaborado", "password": "mala"})
    assert r.status_code == 422 and "contraseña" in r.json()["message"]
    assert cliente.get(f"/api/v1/documents/{doc['id']}", headers=TECNICO).json()["document"]["spaces"][0]["signedAt"] is None

    r = cliente.post(url, headers=TECNICO, json={"space": "elaborado", "password": CLAVE})
    assert r.status_code == 200 and r.json()["document"]["status"] == "pendiente"
    assert r.json()["document"]["sha256"] != doc["sha256"]
    r = cliente.post(url, headers=JEFE, json={"space": "aprobado", "password": CLAVE})
    assert r.status_code == 200 and r.json()["document"]["status"] == "firmado"
    assert cliente.post(url, headers=JEFE, json={"space": "aprobado", "password": CLAVE}).status_code == 409

    pdf = cliente.get(f"/api/v1/documents/{doc['id']}/pdf", headers=JEFE)
    assert pdf.headers["content-type"] == "application/pdf" and pdf.content.startswith(b"%PDF")
    verif = cliente.get(f"/api/v1/verification/{doc['folio']}?format=json").json()
    assert verif["status"] == "firmado" and all(s["intact"] for s in verif["signatures"])
    assert "Íntegra" in cliente.get(f"/api/v1/verification/{doc['folio']}").text


def test_sin_firma_cargada_y_bloqueo_por_intentos(cliente, ca):
    doc = cliente.post("/api/v1/documents", headers=TECNICO, json={"reservationId": 8}).json()["document"]
    url = f"/api/v1/documents/{doc['id']}/signatures"
    r = cliente.post(url, headers=TECNICO, json={"space": "elaborado", "password": CLAVE})
    assert r.status_code == 409 and "perfil" in r.json()["message"]
    cargar(cliente, TECNICO, g.p12("TECNICO DEMO", "1700000001", *ca))
    for _ in range(5):
        assert cliente.post(url, headers=TECNICO, json={"space": "elaborado", "password": "mala"}).status_code == 422
    assert cliente.post(url, headers=TECNICO, json={"space": "elaborado", "password": CLAVE}).status_code == 429


def test_cabeceras_sin_token_interno_se_rechazan(cliente):
    falsas = dict(TECNICO, **{"X-Internal-Token": "otro"})
    assert cliente.get("/api/v1/documents", headers=falsas).status_code == 403
    assert cliente.get("/api/v1/verification/SAP-2026-99999").status_code == 404


def test_pdf_muestra_la_aprobacion_de_cada_etapa():
    """El PDF lee la línea de tiempo real de Reservas: responsable y resultado de cada etapa."""
    from io import BytesIO

    from pyhanko.pdf_utils.reader import PdfFileReader

    from services import pdf

    contenido, espacios = pdf.solicitud_prestamo(RESERVA, "SAP-2026-00099", "http://localhost/v", datetime.now(timezone.utc))
    lector = PdfFileReader(BytesIO(contenido))
    texto = b"".join(lector.root["/Pages"]["/Kids"][i]["/Contents"].data for i in range(int(lector.root["/Pages"]["/Count"])))
    for esperado in (b"Docente Demo", b"Jefe Demo", b"Tecnico Demo", b"Aprobado", b"Revisado"):
        assert esperado in texto
    # Cada dato de la solicitud va en su propia fila (hora de Ecuador, UTC-5).
    for esperado in (b"Nombres del solicitante", b"Correo del solicitante", b"ana@espe.edu.ec", b"Correo del docente",
                     b"docente@espe.edu.ec", b"Fecha de inicio", b"Hora de inicio", b"09:00", b"Fecha de fin",
                     b"Hora de fin", b"11:00", b"18/12/2026", b"Fecha de solicitud", b"Hora de solicitud", b"16/12/2026", b"10:00"):
        assert esperado in texto, esperado
    assert b"Periodo de uso" not in texto
    assert b"Pendiente" not in texto
    assert [e.nombre for e in espacios] == ["elaborado", "aprobado"]


def test_acta_la_genera_quien_hizo_la_accion_y_la_aprueba_el_otro_rol(cliente, ca):
    assert cliente.post("/api/v1/documents", headers=TECNICO, json={"movementId": 4}).status_code == 403
    assert cliente.post("/api/v1/documents", headers=JEFE, json={"movementId": 999}).status_code == 404
    pendientes = cliente.get("/api/v1/documents/movements", headers=JEFE).json()["movements"]
    assert [m["id"] for m in pendientes] == [4, 5]

    r = cliente.post("/api/v1/documents", headers=JEFE, json={"movementId": 4})
    assert r.status_code == 201
    doc = r.json()["document"]
    assert doc["folio"].startswith("ATR-") and doc["movementId"] == 4 and doc["reservationId"] is None
    assert doc["spaces"][0]["label"] == "Elaborado por: Jefe de laboratorio"
    assert doc["spaces"][1]["label"] == "Aprobado por: Técnico de laboratorio"
    assert doc["spaces"][1]["role"] == "encargado"
    assert cliente.post("/api/v1/documents", headers=JEFE, json={"movementId": 4}).status_code == 409
    assert [m["id"] for m in cliente.get("/api/v1/documents/movements", headers=JEFE).json()["movements"]] == [5]

    # El jefe hizo la acción y la elabora; no puede aprobarla él mismo: la aprueba el técnico.
    cargar(cliente, JEFE, g.p12("JEFE DEMO", "1700000002", *ca))
    cargar(cliente, TECNICO, g.p12("TECNICO DEMO", "1700000001", *ca))
    url = f"/api/v1/documents/{doc['id']}/signatures"
    assert cliente.post(url, headers=JEFE, json={"space": "elaborado", "password": CLAVE}).status_code == 200
    propio = cliente.post(url, headers=JEFE, json={"space": "aprobado", "password": CLAVE})
    assert propio.status_code == 403 and "no puede aprobarlo" in propio.json()["message"]
    assert cliente.get(f"/api/v1/documents/{doc['id']}", headers=JEFE).json()["document"]["canSign"] is False
    r = cliente.post(url, headers=TECNICO, json={"space": "aprobado", "password": CLAVE})
    assert r.json()["document"]["status"] == "firmado"
    assert "Acción registrada" in cliente.get(f"/api/v1/verification/{doc['folio']}").text


def test_pdf_del_acta_lista_equipos_con_ubicacion_y_responsable():
    from io import BytesIO

    from pyhanko.pdf_utils.reader import PdfFileReader

    from services import pdf

    contenido, espacios = pdf.acta(MOVIMIENTO, "ATR-2026-00001", "http://localhost/v", datetime.now(timezone.utc), "encargado")
    lector = PdfFileReader(BytesIO(contenido))
    texto = lector.root["/Pages"]["/Kids"][0]["/Contents"].data
    for esperado in (b"ACTA DE TRASLADO", b"LAP-001", b"Kevin Chuquitarco", b"A1", b"Laboratorio 6", b"B2", b"Reorganizaci", b"cnico de laboratorio"):
        assert esperado in texto, esperado
    assert [e.nombre for e in espacios] == ["elaborado", "aprobado"]
    # Lo elaboró el técnico: aprueba el jefe. Si lo elabora el jefe, aprueba el técnico.
    assert b"Jefe de laboratorio" in texto
    del_jefe, _ = pdf.acta(MOVIMIENTO, "ATR-2026-00002", "http://localhost/v", datetime.now(timezone.utc), "administrador")
    texto_jefe = PdfFileReader(BytesIO(del_jefe)).root["/Pages"]["/Kids"][0]["/Contents"].data
    assert b"Jefe de laboratorio" in texto_jefe and b"cnico de laboratorio" in texto_jefe


def _apariencia(pdf: bytes, campo: str) -> bytes:
    """Contenido dibujado en el recuadro de un campo de firma."""
    from io import BytesIO

    from pyhanko.pdf_utils.reader import PdfFileReader

    lector = PdfFileReader(BytesIO(pdf))
    campo_pdf = next(f.get_object() for f in lector.root["/AcroForm"]["/Fields"] if f.get_object()["/T"] == campo)
    normal = campo_pdf["/AP"]["/N"].get_object()

    def contenido(x):
        datos = x.data
        for recurso in x.get("/Resources", {}).get("/XObject", {}).values():
            datos += contenido(recurso.get_object())
        return datos

    return contenido(normal)


def test_firma_oculta_queda_firmada_y_verificable_sin_sello(cliente, ca):
    cargar(cliente, TECNICO, g.p12("TECNICO DEMO", "1700000001", *ca))
    cargar(cliente, JEFE, g.p12("JEFE DEMO", "1700000002", *ca))
    doc = cliente.post("/api/v1/documents", headers=TECNICO, json={"reservationId": 7}).json()["document"]
    url = f"/api/v1/documents/{doc['id']}/signatures"
    assert cliente.post(url, headers=TECNICO, json={"space": "elaborado", "password": CLAVE, "visible": "no"}).status_code == 422
    r = cliente.post(url, headers=TECNICO, json={"space": "elaborado", "password": CLAVE, "visible": False})
    assert r.status_code == 200 and r.json()["document"]["spaces"][0]["visible"] is False
    r = cliente.post(url, headers=JEFE, json={"space": "aprobado", "password": CLAVE})
    assert r.json()["document"]["spaces"][1]["visible"] is True and r.json()["document"]["status"] == "firmado"

    pdf = cliente.get(f"/api/v1/documents/{doc['id']}/pdf", headers=JEFE).content
    oculto, visible = _apariencia(pdf, "elaborado"), _apariencia(pdf, "aprobado")
    # El sello visible dibuja el QR (muchos rectángulos) y el texto; el oculto, nada de eso.
    assert visible.count(b" re") > 50 and oculto.count(b" re") < 5 and b"Tj" not in oculto.replace(b"( ) Tj", b"")
    verif = cliente.get(f"/api/v1/verification/{doc['folio']}?format=json").json()
    assert all(s["intact"] for s in verif["signatures"])


def test_nombre_largo_del_sello_pasa_a_otra_linea():
    from services.firmar import nombre_en_lineas

    assert nombre_en_lineas("JAVIER JOSE CEVALLOS FARIAS") == "JAVIER JOSE CEVALLOS FARIAS"
    assert nombre_en_lineas("JEFE DE LABORATORIO DEMO UNIEQUIPOS") == "JEFE DE LABORATORIO DEMO\nUNIEQUIPOS"
    assert all(len(linea) <= 28 for linea in nombre_en_lineas("KEVIN JAIR CHUQUITARCO VELASCO").split("\n"))
