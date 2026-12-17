from controllers.reporte_controller import componer, estado_prestamo
from services.excel import exportar, fecha

EQUIPOS = [{"id": 1, "code": "LAP-001", "name": "Laptop", "category": "Laptops", "status": "disponible", "location": "Lab", "description": "x"}]
PRESTAMOS = [{"id": 7, "equipmentId": 1, "reservationId": 3, "requesterName": "Ana", "startedAt": "2026-11-20T15:00:00Z", "returnedAt": None}]
RESERVAS = [{"id": 3, "requester": {"name": "Ana", "email": "ana@espe.edu.ec"}, "teacher": {"name": "Kevin"}, "purpose": "Clase",
             "startsAt": "2026-11-20T14:00:00Z", "endsAt": "2026-11-20T16:00:00Z", "equipment": {}}]


def test_compone_los_datos_de_los_servicios():
    reporte = componer(EQUIPOS, PRESTAMOS, [], RESERVAS, "2026-11-24T00:00:00Z")
    assert reporte["equipment"][0]["totalLoans"] == 1
    assert reporte["equipment"][0]["activeLoans"] == 1
    assert reporte["loans"][0]["teacher"] == "Kevin"
    assert reporte["loans"][0]["state"] == "En uso · atrasado"


def test_estado_devuelto():
    assert estado_prestamo({"returnedAt": "2026-11-20T16:00:00Z"}, None, "2026-11-24T00:00:00Z") == "Devuelto"


def test_fecha_en_hora_de_ecuador():
    assert fecha("2026-11-20T15:00:00Z") == "20/11/2026 10:00:00"


def test_excel_tiene_cuatro_hojas():
    from io import BytesIO
    from openpyxl import load_workbook
    libro = load_workbook(BytesIO(exportar(componer(EQUIPOS, PRESTAMOS, [], RESERVAS, "2026-11-24T00:00:00Z"))))
    assert libro.sheetnames == ["Equipos", "Préstamos", "Revisiones", "Información"]
    assert libro["Equipos"]["F2"].value == 1



def test_evento_de_rabbitmq_se_guarda_en_la_bitacora(monkeypatch, tmp_path):
    from sqlalchemy import create_engine
    from sqlalchemy.orm import sessionmaker
    from config.database import Base
    from models.auditoria import Auditoria
    import services.mensajeria as mensajeria
    motor = create_engine(f"sqlite:///{tmp_path}/prueba.db")
    Base.metadata.create_all(bind=motor)
    Sesion = sessionmaker(bind=motor)
    monkeypatch.setattr(mensajeria, "SessionLocal", Sesion)
    mensajeria.guardar({"userId": 5, "action": "loan.started:3", "service": "prestamos", "at": "2026-11-25T10:00:00Z"})
    with Sesion() as db:
        fila = db.query(Auditoria).one()
        assert (fila.user_id, fila.action, fila.service) == (5, "loan.started:3", "prestamos")


def test_historial_une_los_servicios_en_una_linea_de_tiempo():
    from services.historial import componer as historial

    equipo = dict(EQUIPOS[0], entryDate="2026-03-02", responsible={"id": 9, "name": "Kevin"}, seat="A1")
    situacion = {"status": "disponible", "location": "Laboratorio 1", "labId": 1, "seat": "A1", "responsible": {"id": 9, "name": "Kevin"}}
    movimientos = [{"id": 4, "action": "traslado", "reason": "Reorganización", "at": "2026-12-01T15:00:00Z",
                    "actor": {"id": 3, "name": "Técnico", "role": "encargado"},
                    "items": [{"id": 1, "code": "LAP-001", "before": situacion, "after": dict(situacion, location="Hublab", seat="B2")}]}]
    revisiones = [{"id": 2, "equipmentId": 1, "comments": "Limpieza", "reviewer": "Técnico", "reviewedAt": "2026-11-25T10:00:00Z",
                   "photoUrl": "/api/v1/maintenance/reviews/2/photo"}]
    danos = [{"id": 5, "severity": "grave", "description": "No enciende", "status": "pendiente", "createdAt": "2026-12-10T12:00:00Z",
              "reporter": {"id": 9, "name": "Ana", "role": "estudiante"}, "photoUrl": None, "resolutionNote": None}]
    documentos = [{"id": 1, "folio": "ATR-2026-00001", "title": "Acta de traslado de equipos", "status": "firmado", "movementId": 4,
                   "reservationId": None, "verificationUrl": "http://x/v/ATR-2026-00001"},
                  {"id": 2, "folio": "SAP-2026-00001", "title": "Solicitud", "status": "pendiente", "movementId": None,
                   "reservationId": 3, "verificationUrl": "http://x/v/SAP-2026-00001"}]
    h = historial(equipo, movimientos, PRESTAMOS, RESERVAS, revisiones, danos, documentos)

    assert [e["kind"] for e in h["events"]] == ["dano", "traslado", "revision", "prestamo", "ingreso"]
    traslado = h["events"][1]
    assert traslado["document"]["folio"] == "ATR-2026-00001"
    assert "Laboratorio 1 · puesto A1 a Hublab · puesto B2" in traslado["detail"]
    assert h["events"][0]["actor"] == "Ana (Estudiante)"
    assert h["events"][3]["document"]["folio"] == "SAP-2026-00001" and "docente Kevin" in h["events"][3]["detail"]
    assert h["summary"]["pendingDamageReports"] == 1
