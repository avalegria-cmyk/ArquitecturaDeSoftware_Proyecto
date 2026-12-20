"""Genera la colección de Postman de la API v1 de UniEquipos.

Uso: python3 docs/postman/generar_coleccion.py
La foto de prueba (JPEG pequeño en base64) se conserva de la colección anterior.
"""
import json
import uuid
from pathlib import Path

CARPETA = Path(__file__).parent
SALIDA = CARPETA / "UniEquipos-Microservicios.postman_collection.json"


def foto_actual() -> str:
    if SALIDA.exists():
        for variable in json.loads(SALIDA.read_text())["variable"]:
            if variable["key"] == "fotoBase64":
                return variable["value"]
    raise SystemExit("No se encontró la foto de prueba en la colección actual.")


def peticion(nombre, metodo, ruta, cuerpo=None, esperado=200, prueba="", descripcion="", antes=""):
    cabeceras = [{"key": "X-Requested-With", "value": "UniEquipos"}]
    ruta_sin_query, _, query = ruta.partition("?")
    url = {"raw": "{{base}}" + ruta, "host": ["{{base}}"], "path": ruta_sin_query.strip("/").split("/")}
    if query:
        url["query"] = [dict(zip(("key", "value"), q.split("=", 1))) for q in query.split("&")]
    req = {"method": metodo, "header": cabeceras, "url": url}
    if cuerpo is not None:
        cabeceras.append({"key": "Content-Type", "value": "application/json"})
        req["body"] = {"mode": "raw", "raw": json.dumps(cuerpo, indent=2, ensure_ascii=False), "options": {"raw": {"language": "json"}}}
    if descripcion:
        req["description"] = descripcion
    esperados = esperado if isinstance(esperado, list) else [esperado]
    codigos = " o ".join(map(str, esperados))
    script = [f"pm.test('Responde {codigos}', () => pm.expect(pm.response.code).to.be.oneOf({esperados}));"]
    if prueba:
        script.append(prueba)
    eventos = [{"listen": "test", "script": {"type": "text/javascript", "exec": script}}]
    if antes:
        eventos.insert(0, {"listen": "prerequest", "script": {"type": "text/javascript", "exec": [antes]}})
    return {"name": nombre, "request": req, "event": eventos}


def peticion_graphql(nombre, consulta, prueba, variables=None):
    item = peticion(nombre, "POST", "/api/v1/graphql", {}, 200, prueba)
    item["request"]["body"] = {"mode": "graphql", "graphql": {"query": consulta, "variables": json.dumps(variables or {})}}
    return item


def subir_firma(nombre, archivo, contrasena, esperado, prueba=""):
    """PUT multipart con el .p12 (generado con servicio_documentos/herramientas/generar_p12_prueba.py)."""
    item = peticion(nombre, "PUT", "/api/v1/signatures/me", None, esperado, prueba)
    item["request"]["body"] = {"mode": "formdata", "formdata": [
        {"key": "file", "type": "file", "src": f"firmas_prueba/{archivo}"},
        {"key": "password", "type": "text", "value": contrasena},
    ]}
    return item


def login(correo, clave, nombre):
    return peticion(nombre, "POST", "/api/v1/auth/session", {"email": correo, "password": clave}, 200,
                    "pm.test('No devuelve la contraseña', () => pm.expect(pm.response.json().user).to.not.have.property('passwordHash'));")


ADMIN = ("administrador@demo.uniequipos.test", "DemoEquipos2026!")
ENCARGADO = ("encargado@demo.uniequipos.test", "DemoEquipos2026!")
DOCENTE = ("kevin.chuquitarco@demo.uniequipos.test", "Inicio2026!")
ESTUDIANTE = ("aperez.demo@espe.edu.ec", "aperez.demo")
FIRMA = "Prueba2026!"  # contraseña de los .p12 de prueba
EVIDENCIA = {"photo": "{{fotoBase64}}", "completeDeviceConfirmed": True}

coleccion = {
    "info": {
        "name": "UniEquipos · Microservicios (API v1)",
        "_postman_id": str(uuid.uuid4()),
        "description": "Pruebas de los 7 microservicios a través del API Gateway (http://localhost:3000) con la API v1 orientada a recursos. "
                       "Ejecutar las carpetas en orden con el Collection Runner. Postman guarda la cookie de sesión uni_session automáticamente.",
        "schema": "https://schema.getpostman.com/json/collection/v2.1.0/collection.json",
    },
    "variable": [
        {"key": "base", "value": "http://localhost:3000"},
        {"key": "fotoBase64", "value": foto_actual()},
        {"key": "equipoId", "value": ""}, {"key": "reservaId", "value": ""}, {"key": "loanId", "value": ""},
        {"key": "docenteId", "value": "9"}, {"key": "requestKey", "value": ""},
        {"key": "documentoId", "value": ""}, {"key": "folio", "value": ""}, {"key": "laboratorioId", "value": ""}, {"key": "responsableId", "value": ""}, {"key": "computadoraId", "value": ""}, {"key": "serieComputadora", "value": ""}, {"key": "movimientoId", "value": ""}, {"key": "danoId", "value": ""}, {"key": "equipoAntiguoId", "value": ""}, {"key": "danoDocenteId", "value": ""},
        {"key": "inicioReserva", "value": "2027-01-15T08:00"}, {"key": "finReserva", "value": "2027-01-15T10:00"},
    ],
    "item": [
        {"name": "0. API Gateway", "item": [
            peticion("Estado de todos los servicios", "GET", "/api/v1/health", None, 200,
                     "pm.test('Los 8 servicios responden', () => pm.expect(Object.keys(pm.response.json().services)).to.have.length(8));"),
            peticion("Ruta sin versión → 410 Gone", "GET", "/api/equipment", None, 410, descripcion="Versionamiento: la API sin prefijo se retiró."),
            peticion("Sin sesión → 401", "GET", "/api/v1/equipment", None, 401),
            peticion("Ruta interna bloqueada → 404", "GET", "/internal/equipment", None, 404),
        ]},
        {"name": "1. Identidad (PHP + MySQL)", "item": [
            peticion("Iniciar sesión con clave incorrecta → 401", "POST", "/api/v1/auth/session", {"email": ADMIN[0], "password": "incorrecta"}, 401),
            login(*ADMIN, "Iniciar sesión (administrador)"),
            peticion("Usuario actual", "GET", "/api/v1/users/me", None, 200,
                     "pm.test('Rol administrador', () => pm.expect(pm.response.json().user.role).to.eql('administrador'));"),
            peticion("Lista de usuarios", "GET", "/api/v1/users", None, 200),
            peticion("Docentes responsables", "GET", "/api/v1/teachers", None, 200),
            peticion("Cambiar contraseña con la actual incorrecta → 422", "PUT", "/api/v1/users/me/password",
                     {"currentPassword": "x", "newPassword": "NuevaClave123", "confirmation": "NuevaClave123"}, 422),
        ]},
        {"name": "2. Catálogo (AdonisJS + MongoDB)", "item": [
            peticion("Listar equipos", "GET", "/api/v1/equipment", None, 200),
            peticion("Categorías para registrar", "GET", "/api/v1/equipment/categories", None, 200,
                     "pm.test('Lista fija de categorías', () => pm.expect(pm.response.json().categories).to.include('Proyectores'));"),
            peticion("Responsables (jefe o técnico)", "GET", "/api/v1/equipment/responsibles", None, 200,
                     "const r = pm.response.json().responsibles;\n"
                     "pm.test('Solo jefes y técnicos', () => pm.expect(r.every(p => ['administrador', 'encargado'].includes(p.role))).to.be.true);\n"
                     "pm.collectionVariables.set('responsableId', r.find(p => p.role === 'encargado').id);"),
            peticion("Crear laboratorio", "POST", "/api/v1/labs",
                     {"name": "Laboratorio Postman {{$timestamp}}", "building": "Bloque B", "rows": 3, "columns": 4}, 201,
                     "pm.collectionVariables.set('laboratorioId', pm.response.json().lab.id);\n"
                     "pm.test('Se crea sin foto', () => pm.expect(pm.response.json().lab.photo).to.eql(null));"),
            peticion("Laboratorio sin foto → 404", "GET", "/api/v1/labs/{{laboratorioId}}/photo", None, 404),
            peticion("Poner foto al laboratorio", "PUT", "/api/v1/labs/{{laboratorioId}}",
                     {"name": "Laboratorio Postman {{$timestamp}}", "building": "Bloque B", "rows": 3, "columns": 4, "photo": "{{fotoBase64}}"}, 200),
            peticion("Ver la foto del laboratorio", "GET", "/api/v1/labs/{{laboratorioId}}/photo", None, 200,
                     "pm.test('Es un JPEG', () => pm.expect(pm.response.headers.get('Content-Type')).to.include('image/jpeg'));"),
            peticion("Foto no válida → 422", "PUT", "/api/v1/labs/{{laboratorioId}}",
                     {"name": "Laboratorio Postman {{$timestamp}}", "rows": 3, "columns": 4, "photo": "no-es-una-foto"}, 422),
            peticion("Editar sin enviar foto", "PUT", "/api/v1/labs/{{laboratorioId}}",
                     {"name": "Laboratorio Postman {{$timestamp}}", "building": "Bloque B", "rows": 3, "columns": 4}, 200),
            peticion("La foto se conserva", "GET", "/api/v1/labs/{{laboratorioId}}", None, 200,
                     "pm.test('Sigue teniendo foto', () => pm.expect(pm.response.json().lab.photo).to.match(/\\/photo\\?v=\\d+$/));"),
            peticion("Quitar la foto", "PUT", "/api/v1/labs/{{laboratorioId}}",
                     {"name": "Laboratorio Postman {{$timestamp}}", "building": "Bloque B", "rows": 3, "columns": 4, "removePhoto": True}, 200),
            peticion("Ya no tiene foto → 404", "GET", "/api/v1/labs/{{laboratorioId}}/photo", None, 404),
            peticion("Crear equipo en el puesto B3", "POST", "/api/v1/equipment",
                     {"name": "Proyector Postman", "category": "Proyectores", "status": "disponible", "labId": "{{laboratorioId}}",
                      "seat": {"row": 2, "column": 3}, "description": "Creado desde Postman", "entryDate": "2026-03-02",
                      "responsibleId": "{{responsableId}}", "photos": ["{{fotoBase64}}"]}, 201,
                     "const e = pm.response.json().equipment;\n"
                     "pm.collectionVariables.set('equipoId', e.id);\n"
                     "pm.test('Tiene responsable', () => pm.expect(e.responsible.id).to.eql(Number(pm.collectionVariables.get('responsableId'))));\n"
                     "pm.test('Queda en el laboratorio y puesto elegidos', () => { pm.expect(e.labId).to.eql(Number(pm.collectionVariables.get('laboratorioId'))); pm.expect(e.seat).to.eql({ row: 2, column: 3 }); pm.expect(e.location).to.match(/^Laboratorio Postman/); });\n"
                     "pm.test('Código automático PRO-xxx', () => pm.expect(e.code).to.match(/^PRO-\\d{3}$/));"),
            peticion("Puesto ocupado → 409", "POST", "/api/v1/equipment",
                     {"name": "Otro proyector", "category": "Proyectores", "status": "disponible", "labId": "{{laboratorioId}}",
                      "seat": {"row": 2, "column": 3}, "description": "D", "entryDate": "2026-03-02", "responsibleId": "{{responsableId}}"}, 409),
            peticion("Categoría fuera de la lista → 422", "POST", "/api/v1/equipment",
                     {"name": "Otro proyector", "category": "Inventada", "status": "disponible", "labId": "{{laboratorioId}}",
                      "seat": {"row": 1, "column": 2}, "description": "D", "entryDate": "2026-03-02", "responsibleId": "{{responsableId}}"}, 422),
            peticion("Docente como responsable → 422", "POST", "/api/v1/equipment",
                     {"name": "Otro proyector", "category": "Proyectores", "status": "disponible", "labId": "{{laboratorioId}}",
                      "seat": {"row": 1, "column": 2}, "description": "D", "entryDate": "2026-03-02", "responsibleId": "{{docenteId}}"}, 422),
            peticion("Sin laboratorio → 422", "POST", "/api/v1/equipment",
                     {"name": "Otro proyector", "category": "Proyectores", "status": "disponible", "description": "D",
                      "entryDate": "2026-03-02", "responsibleId": "{{responsableId}}"}, 422),
            peticion("Sin responsable → 422", "POST", "/api/v1/equipment",
                     {"name": "Sin responsable", "category": "Proyectores", "status": "disponible", "labId": "{{laboratorioId}}",
                      "seat": {"row": 1, "column": 2}, "description": "D", "entryDate": "2026-03-02"}, 422),
            peticion("Computadora sin sus códigos → 422", "POST", "/api/v1/equipment",
                     {"name": "Computadora Postman", "category": "Computadoras", "status": "disponible", "labId": "{{laboratorioId}}", "description": "Core i7, 16 GB RAM", "entryDate": "2026-03-02", "responsibleId": "{{responsableId}}", "seat": {"row": 1, "column": 2}}, 422),
            peticion("Laptop sin sus códigos → 422", "POST", "/api/v1/equipment",
                     {"name": "Laptop Postman", "category": "Laptops", "status": "disponible", "labId": "{{laboratorioId}}", "description": "Laptop HP",
                      "entryDate": "2026-03-02", "responsibleId": "{{responsableId}}", "seat": {"row": 1, "column": 2}}, 422),
            peticion("Crear computadora con sus dos códigos", "POST", "/api/v1/equipment",
                     {"name": "Computadora Postman", "category": "Computadoras", "status": "disponible", "labId": "{{laboratorioId}}", "description": "Core i7, 16 GB RAM", "entryDate": "2026-03-02", "responsibleId": "{{responsableId}}", "seat": {"row": 1, "column": 2},
                      "universityCode": "U{{$timestamp}}", "serialNumber": "pm {{$timestamp}}"}, 201,
                     "const e = pm.response.json().equipment;\n"
                     "pm.collectionVariables.set('computadoraId', e.id);\n"
                     "pm.collectionVariables.set('serieComputadora', e.serialNumber);\n"
                     "pm.test('Guarda los dos códigos', () => { pm.expect(e.universityCode).to.match(/^U\\d+$/); pm.expect(e.serialNumber).to.match(/^PM\\d+$/); });"),
            peticion("Número de serie repetido → 409", "POST", "/api/v1/equipment",
                     {"name": "Otra computadora", "category": "Computadoras", "status": "disponible", "labId": "{{laboratorioId}}", "description": "Core i7, 16 GB RAM", "entryDate": "2026-03-02", "responsibleId": "{{responsableId}}", "seat": {"row": 1, "column": 3},
                      "universityCode": "X{{$timestamp}}", "serialNumber": "{{serieComputadora}}"}, 409,
                     "pm.test('Dice qué equipo la tiene', () => pm.expect(pm.response.json().message).to.match(/ya está registrado en ESC-\\d+/));"),
            peticion("Quitar la computadora del laboratorio", "DELETE", "/api/v1/labs/{{laboratorioId}}/seats/{{computadoraId}}", None, 200),
            peticion("Deshabilitar la computadora", "DELETE", "/api/v1/equipment/{{computadoraId}}", None, 200),
            peticion("Consultar el equipo creado", "GET", "/api/v1/equipment/{{equipoId}}", None, 200,
                     "pm.test('Tiene su imagen', () => pm.expect(pm.response.json().equipment.images).to.have.length(1));"),
            peticion("Campos vacíos → 422", "POST", "/api/v1/equipment",
                     {"name": "", "category": "Proyectores", "status": "disponible", "labId": "{{laboratorioId}}",
                      "seat": {"row": 1, "column": 2}, "description": "D"}, 422),
            peticion("Poner 'prestado' desde el catálogo → 403", "PUT", "/api/v1/equipment/{{equipoId}}",
                     {"name": "Proyector Postman", "category": "Proyectores", "status": "prestado", "location": "Laboratorio 1", "description": "x"}, 403),
            peticion("Modificar equipo", "PUT", "/api/v1/equipment/{{equipoId}}",
                     {"name": "Proyector Postman editado", "category": "Proyectores", "status": "disponible", "location": "Otra",
                      "description": "Editado desde Postman"}, 200),
            peticion("La ubicación sigue siendo el laboratorio", "GET", "/api/v1/equipment/{{equipoId}}", None, 200,
                     "pm.test('No cambia con la edición', () => pm.expect(pm.response.json().equipment.location).to.match(/^Laboratorio Postman/));"),
            peticion("Equipo inexistente → 404", "GET", "/api/v1/equipment/999999", None, 404),
            peticion("Cambiar el equipo al puesto C4", "PUT", "/api/v1/labs/{{laboratorioId}}/seats",
                     {"equipmentId": "{{equipoId}}", "row": 3, "column": 4}, 200),
            peticion("Puesto fuera de la cuadrícula → 422", "PUT", "/api/v1/labs/{{laboratorioId}}/seats",
                     {"equipmentId": "{{equipoId}}", "row": 9, "column": 1}, 422),
            peticion("Vista tipo butacas del laboratorio", "GET", "/api/v1/labs/{{laboratorioId}}", None, 200,
                     "const d = pm.response.json();\n"
                     "pm.test('El equipo está en C4', () => pm.expect(d.equipment.find(e => e.id == pm.collectionVariables.get('equipoId')).seatName).to.eql('C4'));"),
            peticion("Reducir el laboratorio dejando el equipo fuera → 409", "PUT", "/api/v1/labs/{{laboratorioId}}",
                     {"name": "Laboratorio Postman {{$timestamp}}", "rows": 1, "columns": 4}, 409),
            peticion("Deshabilitar laboratorio con equipos → 409", "PATCH", "/api/v1/labs/{{laboratorioId}}", {"active": False}, 409),
            peticion("Eliminar laboratorio con equipos → 409", "DELETE", "/api/v1/labs/{{laboratorioId}}", None, 409),
            peticion("Tarjetas de laboratorios", "GET", "/api/v1/labs", None, 200),
        ]},
        {"name": "3. Reservas (NestJS + PostgreSQL)", "item": [
            login(*ESTUDIANTE, "Iniciar sesión (estudiante)"),
            peticion("Disponibilidad en un horario", "GET", "/api/v1/availability?startsAt={{inicioReserva}}&endsAt={{finReserva}}", None, 200),
            peticion("Crear reserva", "POST", "/api/v1/reservations",
                     {"equipmentId": "{{equipoId}}", "teacherId": "{{docenteId}}", "startsAt": "{{inicioReserva}}", "endsAt": "{{finReserva}}",
                      "purpose": "Prueba desde Postman", "requestKey": "{{requestKey}}"}, 201,
                     "pm.collectionVariables.set('reservaId', pm.response.json().reservation.id);",
                     antes="pm.collectionVariables.set('requestKey', require('uuid').v4());"),
            peticion("Mismo horario otra vez → 409", "POST", "/api/v1/reservations",
                     {"equipmentId": "{{equipoId}}", "teacherId": "{{docenteId}}", "startsAt": "{{inicioReserva}}", "endsAt": "{{finReserva}}",
                      "purpose": "Choque", "requestKey": "00000000-0000-0000-0000-000000000001"}, 409),
            peticion("Mis reservas", "GET", "/api/v1/reservations", None, 200),
            peticion("Estudiante sin bandeja de aprobaciones → 403", "GET", "/api/v1/approvals", None, 403),
            login(*DOCENTE, "Iniciar sesión (docente)"),
            peticion("Bandeja del docente", "GET", "/api/v1/approvals", None, 200),
            peticion("Docente aprueba", "POST", "/api/v1/reservations/{{reservaId}}/decisions",
                     {"step": "docente", "outcome": "completado", "note": ""}, 201),
            login(*ADMIN, "Iniciar sesión (administrador = jefe de laboratorio)"),
            peticion("Jefe de laboratorio aprueba", "POST", "/api/v1/reservations/{{reservaId}}/decisions",
                     {"step": "jefe_laboratorio", "outcome": "completado", "note": ""}, 201),
            login(*ENCARGADO, "Iniciar sesión (encargado)"),
            peticion("Encargado aprueba → aceptado", "POST", "/api/v1/reservations/{{reservaId}}/decisions",
                     {"step": "encargado_laboratorio", "outcome": "completado", "note": ""}, 201,
                     "pm.test('Reserva aceptada', () => pm.expect(pm.response.json().reservation.status).to.eql('aceptado'));"),
            peticion("Decisión sobre reserva inexistente → 404", "POST", "/api/v1/reservations/999999/decisions",
                     {"step": "encargado_laboratorio", "outcome": "completado", "note": ""}, 404),
        ]},
        {"name": "4. Documentos y firma electrónica (FastAPI + pyHanko)", "item": [
            login(*ENCARGADO, "Iniciar sesión (técnico de laboratorio)"),
            subir_firma("Cargar .p12 con contraseña incorrecta → 422", "tecnico.p12", "otra-clave", 422),
            subir_firma("Cargar firma del técnico", "tecnico.p12", FIRMA, 200,
                        "pm.test('No guarda la contraseña', () => pm.expect(JSON.stringify(pm.response.json())).to.not.include('" + FIRMA + "'));"),
            peticion("Mi firma", "GET", "/api/v1/signatures/me", None, 200,
                     "pm.test('Titular del certificado', () => pm.expect(pm.response.json().signature.holder).to.include('TÉCNICO'));"),
            peticion("Solicitudes aceptadas sin documento", "GET", "/api/v1/documents/requests", None, 200,
                     "pm.test('Aparece la reserva aceptada', () => pm.expect(pm.response.json().requests.map(r => r.id)).to.include(Number(pm.collectionVariables.get('reservaId'))));"),
            peticion("Generar solicitud aprobada", "POST", "/api/v1/documents", {"reservationId": "{{reservaId}}"}, 201,
                     "const d = pm.response.json().document;\npm.collectionVariables.set('documentoId', d.id);\npm.collectionVariables.set('folio', d.folio);\n"
                     "pm.test('Folio SAP-AAAA-NNNNN', () => pm.expect(d.folio).to.match(/^SAP-\\d{4}-\\d{5}$/));\n"
                     "pm.test('Dos espacios sin firmar', () => pm.expect(d.spaces.filter(s => !s.signedAt)).to.have.length(2));"),
            peticion("Generar otra vez la misma → 409", "POST", "/api/v1/documents", {"reservationId": "{{reservaId}}"}, 409),
            peticion("PDF del documento", "GET", "/api/v1/documents/{{documentoId}}/pdf", None, 200,
                     "pm.test('Es PDF', () => pm.expect(pm.response.headers.get('Content-Type')).to.include('application/pdf'));"),
            peticion("Firmar el espacio del jefe → 409", "POST", "/api/v1/documents/{{documentoId}}/signatures",
                     {"space": "aprobado", "password": FIRMA}, [403, 409]),
            peticion("Firmar con contraseña incorrecta → 422", "POST", "/api/v1/documents/{{documentoId}}/signatures",
                     {"space": "elaborado", "password": "incorrecta"}, 422),
            peticion("Mostrar firma con un valor que no es sí/no → 422", "POST", "/api/v1/documents/{{documentoId}}/signatures",
                     {"space": "elaborado", "password": FIRMA, "visible": "no"}, 422),
            peticion("Técnico firma (izquierda) sin mostrar el sello", "POST", "/api/v1/documents/{{documentoId}}/signatures",
                     {"space": "elaborado", "password": FIRMA, "visible": False}, 200,
                     "pm.test('Firma sin sello visible', () => pm.expect(pm.response.json().document.spaces[0].visible).to.eql(false));\n"
                     "pm.test('Sigue pendiente del jefe', () => pm.expect(pm.response.json().document.status).to.eql('pendiente'));"),
            login(*ADMIN, "Iniciar sesión (jefe de laboratorio)"),
            subir_firma("Cargar firma del jefe", "jefe.p12", FIRMA, 200),
            peticion("Jefe firma (derecha)", "POST", "/api/v1/documents/{{documentoId}}/signatures",
                     {"space": "aprobado", "password": FIRMA}, 200,
                     "pm.test('Documento firmado', () => pm.expect(pm.response.json().document.status).to.eql('firmado'));"),
            peticion("Verificación pública (JSON)", "GET", "/api/v1/verification/{{folio}}?format=json", None, 200,
                     "pm.test('Dos firmas íntegras', () => pm.expect(pm.response.json().signatures.every(s => s.intact === true)).to.be.true);"),
            peticion("Folio con formato inválido → 404", "GET", "/api/v1/verification/NO-VALE?format=json", None, [404, 422]),
        ]},
        {"name": "5. Préstamos (Rust + PostgreSQL)", "item": [
            login(*ADMIN, "Iniciar sesión (administrador, modo prueba)"),
            peticion("Devolver sin iniciar → 409", "PATCH", "/api/v1/loans/{{reservaId}}", {"status": "devuelto", **EVIDENCIA}, 409),
            peticion("Iniciar préstamo", "POST", "/api/v1/loans", {"reservationId": "{{reservaId}}", **EVIDENCIA}, 201,
                     "pm.test('En uso', () => pm.expect(pm.response.json().loan.state).to.eql('en_uso'));",
                     descripcion="Saga: guarda el préstamo y Catálogo marca la unidad como prestada."),
            peticion("Repetir el inicio (idempotente) → 200", "POST", "/api/v1/loans", {"reservationId": "{{reservaId}}", **EVIDENCIA}, 200),
            peticion("Lista de préstamos", "GET", "/api/v1/loans", None, 200),
            peticion("Foto de inicio", "GET", "/api/v1/loans/{{reservaId}}/photos/inicio", None, 200,
                     "pm.test('Es JPEG', () => pm.expect(pm.response.headers.get('Content-Type')).to.eql('image/jpeg'));"),
            peticion("Devolver préstamo", "PATCH", "/api/v1/loans/{{reservaId}}", {"status": "devuelto", **EVIDENCIA}, 200,
                     "pm.test('Devuelto', () => pm.expect(pm.response.json().loan.state).to.eql('devuelto'));"),
        ]},
        {"name": "6. Mantenimiento (Bun + SQLite)", "item": [
            peticion("Unidades en revisión", "GET", "/api/v1/maintenance", None, 200,
                     "const e = pm.response.json().equipment.find(x => x.id == pm.collectionVariables.get('equipoId'));\n"
                     "pm.test('El equipo devuelto está en revisión', () => pm.expect(e).to.exist);\n"
                     "if (e) pm.collectionVariables.set('loanId', e.loanId);"),
            peticion("Registrar revisión", "POST", "/api/v1/maintenance/reviews",
                     {"equipmentId": "{{equipoId}}", "loanId": "{{loanId}}", "comments": "Revisado desde Postman, en buen estado", "photo": "{{fotoBase64}}"}, 201),
            peticion("Historial de revisiones", "GET", "/api/v1/maintenance/reviews", None, 200),
        ]},
        {"name": "7. Reportes (FastAPI + MySQL)", "item": [
            peticion("Reporte general", "GET", "/api/v1/reports", None, 200),
            peticion("Reporte del equipo", "GET", "/api/v1/reports?equipmentId={{equipoId}}", None, 200,
                     "pm.test('Un préstamo y una revisión', () => { const d = pm.response.json(); "
                     "pm.expect(d.equipment[0].totalLoans).to.eql(1); pm.expect(d.equipment[0].totalReviews).to.eql(1); });"),
            peticion("Reporte en Excel", "GET", "/api/v1/reports/excel", None, 200),
            peticion("Horas de uso y vida útil", "GET", "/api/v1/reports/usage?equipmentId={{equipoId}}", None, 200,
                     "const e = pm.response.json().equipment[0];\n"
                     "pm.test('Cuenta desde la fecha de ingreso', () => pm.expect(e.entryDate).to.eql('2026-03-02'));\n"
                     "pm.test('Límite de 5 años', () => pm.expect(e.usefulLifeEnds).to.eql('2031-03-02'));"),
            peticion("Equipo inexistente → 422", "GET", "/api/v1/reports?equipmentId=99999", None, 422),
            peticion("Estadísticas de todos los equipos", "GET", "/api/v1/reports/stats", None, 200,
                     "const d = pm.response.json();\n"
                     "pm.test('Seis meses de préstamos', () => pm.expect(d.monthlyLoans).to.have.length(6));\n"
                     "pm.test('Cuenta los equipos', () => pm.expect(d.totals.equipment).to.be.above(0));"),
            peticion("Estadísticas de un equipo", "GET", "/api/v1/reports/stats?equipmentIds={{equipoId}}", None, 200,
                     "const t = pm.response.json().totals;\n"
                     "pm.test('Un equipo con un préstamo y una revisión', () => { pm.expect(t.equipment).to.eql(1); pm.expect(t.loans).to.eql(1); pm.expect(t.reviews).to.eql(1); });"),
            peticion("Estadísticas con ids inválidos → 422", "GET", "/api/v1/reports/stats?equipmentIds=1,abc", None, 422),
            peticion("Laboratorio sin equipos → 422", "GET", "/api/v1/reports/stats?labId=999999", None, 422),
            peticion("Equipos y laboratorio a la vez → 422", "GET", "/api/v1/reports/stats?equipmentIds=1&labId=1", None, 422),
            peticion("Equipo con 5 años de uso", "POST", "/api/v1/equipment",
                     {"name": "Proyector antiguo Postman", "category": "Proyectores", "status": "disponible", "labId": "{{laboratorioId}}",
                      "seat": {"row": 1, "column": 1}, "description": "Ingresó hace más de 5 años", "entryDate": "2021-01-04",
                      "responsibleId": "{{responsableId}}",
                      "photos": ["{{fotoBase64}}"]}, 201,
                     "pm.collectionVariables.set('equipoAntiguoId', pm.response.json().equipment.id);"),
            peticion("Aviso: vida útil cumplida", "GET", "/api/v1/reports/usage?equipmentId={{equipoAntiguoId}}", None, 200,
                     "pm.test('Cumplida', () => pm.expect(pm.response.json().equipment[0].lifeStatus).to.eql('cumplida'));"),
            peticion("Dar de baja el equipo antiguo", "POST", "/api/v1/equipment/actions",
                     {"action": "baja", "equipmentIds": ["{{equipoAntiguoId}}"], "reason": "Cumplió sus 5 años de vida útil"}, 201,
                     "pm.collectionVariables.set('movimientoId', pm.response.json().movement.id);"),
            peticion("Informe de baja del equipo antiguo", "POST", "/api/v1/documents", {"movementId": "{{movimientoId}}"}, 201,
                     "pm.test('Folio IBJ', () => pm.expect(pm.response.json().document.folio).to.match(/^IBJ-/));"),
            peticion("Ya no aparece en el aviso", "GET", "/api/v1/reports/usage?equipmentId={{equipoAntiguoId}}", None, 200,
                     "pm.test('Sin aviso', () => pm.expect(pm.response.json().equipment).to.have.length(0));"),
        ]},
        {"name": "8. GraphQL (en Reportes)", "item": [
            peticion_graphql("Query anidada: equipo con préstamos, reserva y revisiones",
                             "query Equipo($id: ID!) {\n  equipo(id: $id) {\n    codigo\n    nombre\n    estado\n    totalPrestamos\n"
                             "    prestamos { estado reserva { referencia solicitante docente } }\n    revisiones { revisor comentarios }\n  }\n}",
                             "const e = pm.response.json().data.equipo;\n"
                             "pm.test('Sin errores', () => pm.expect(pm.response.json().errors).to.be.undefined);\n"
                             "pm.test('Un préstamo con su reserva y una revisión', () => { pm.expect(e.totalPrestamos).to.eql(1); "
                             "pm.expect(e.prestamos[0].reserva.referencia).to.match(/^RES-/); pm.expect(e.revisiones).to.have.length(1); });",
                             {"id": "{{equipoId}}"}),
            peticion_graphql("Query con parámetro: equipos en mantenimiento",
                             "{\n  equipos(estado: \"mantenimiento\") { codigo nombre }\n}",
                             "pm.test('Devuelve una lista', () => pm.expect(pm.response.json().data.equipos).to.be.an('array'));"),
            peticion_graphql("Mutation: cambiar solo la descripción",
                             "mutation Cambiar($id: ID!) {\n  actualizarEquipo(id: $id, datos: { descripcion: \"Editado desde GraphQL\" }) { codigo descripcion ubicacion }\n}",
                             "const e = pm.response.json().data.actualizarEquipo;\n"
                             "pm.test('Descripción actualizada', () => pm.expect(e.descripcion).to.eql('Editado desde GraphQL'));\n"
                             "pm.test('La ubicación sigue siendo su laboratorio', () => pm.expect(e.ubicacion).to.match(/^Laboratorio Postman/));",
                             {"id": "{{equipoId}}"}),
            peticion_graphql("Mutation con regla de negocio → error",
                             "mutation Prestar($id: ID!) {\n  actualizarEquipo(id: $id, datos: { estado: \"prestado\" }) { codigo }\n}",
                             "pm.test('Error de Catálogo', () => pm.expect(pm.response.json().errors[0].message).to.include('préstamo'));",
                             {"id": "{{equipoId}}"}),
            peticion_graphql("Bitácora central (últimas acciones)",
                             "{\n  bitacora(limite: 5) { accion servicio fecha }\n}",
                             "pm.test('Trae acciones', () => pm.expect(pm.response.json().data.bitacora.length).to.be.above(0));"),
        ]},
        {"name": "9. Reportes de daño y trazabilidad (Mantenimiento + Reportes)", "item": [
            login(*ESTUDIANTE, "Iniciar sesión (estudiante)"),
            peticion("Estudiante reporta un daño", "POST", "/api/v1/maintenance/damage-reports",
                     {"equipmentId": "{{equipoId}}", "severity": "moderado", "description": "La pantalla parpadea al encender"}, 201,
                     "const r = pm.response.json().report;\n"
                     "pm.collectionVariables.set('danoId', r.id);\n"
                     "pm.test('Queda pendiente', () => pm.expect(r.status).to.eql('pendiente'));"),
            peticion("Repetir el reporte pendiente → 409", "POST", "/api/v1/maintenance/damage-reports",
                     {"equipmentId": "{{equipoId}}", "severity": "moderado", "description": "La pantalla parpadea al encender"}, 409),
            peticion("Descripción muy corta → 422", "POST", "/api/v1/maintenance/damage-reports",
                     {"equipmentId": "{{equipoId}}", "severity": "leve", "description": "roto"}, 422),
            peticion("Mis reportes", "GET", "/api/v1/maintenance/damage-reports", None, 200,
                     "pm.test('Solo los propios', () => pm.expect(pm.response.json().reports.every(r => r.reporter.role === 'estudiante')).to.be.true);"),
            peticion("Estudiante no atiende reportes → 403", "PATCH", "/api/v1/maintenance/damage-reports/{{danoId}}",
                     {"status": "descartado", "note": "No aplica"}, 403),
            peticion("Estudiante no ve el historial → 403", "GET", "/api/v1/reports/equipment/{{equipoId}}/history", None, 403),
            login(*DOCENTE, "Iniciar sesión (docente)"),
            peticion("Docente reporta un daño", "POST", "/api/v1/maintenance/damage-reports",
                     {"equipmentId": "{{equipoId}}", "severity": "leve", "description": "Le falta una tecla de función"}, 201,
                     "pm.collectionVariables.set('danoDocenteId', pm.response.json().report.id);"),
            login(*ADMIN, "Iniciar sesión (jefe de laboratorio)"),
            peticion("Reportes pendientes", "GET", "/api/v1/maintenance/damage-reports?status=pendiente", None, 200,
                     "pm.test('Están los dos reportes', () => pm.expect(pm.response.json().reports.length).to.be.at.least(2));"),
            peticion("Pasar a mantenimiento sin enviar el equipo → 409", "PATCH", "/api/v1/maintenance/damage-reports/{{danoId}}",
                     {"status": "en_mantenimiento"}, 409),
            peticion("Descartar sin motivo → 422", "PATCH", "/api/v1/maintenance/damage-reports/{{danoDocenteId}}", {"status": "descartado"}, 422),
            peticion("Descartar el reporte del docente", "PATCH", "/api/v1/maintenance/damage-reports/{{danoDocenteId}}",
                     {"status": "descartado", "note": "Se revisó y la tecla funciona"}, 200),
            peticion("Enviar a mantenimiento por el reporte", "POST", "/api/v1/equipment/actions",
                     {"action": "mantenimiento", "equipmentIds": ["{{equipoId}}"], "reason": "Reporte de daño: la pantalla parpadea"}, 201,
                     "pm.collectionVariables.set('movimientoId', pm.response.json().movement.id);"),
            peticion("Enlazar el reporte con la acción", "PATCH", "/api/v1/maintenance/damage-reports/{{danoId}}",
                     {"status": "en_mantenimiento", "movementId": "{{movimientoId}}"}, 200),
            peticion("Unidades en revisión (último préstamo)", "GET", "/api/v1/maintenance", None, 200,
                     "const e = pm.response.json().equipment.find(x => x.id == pm.collectionVariables.get('equipoId'));\n"
                     "pm.collectionVariables.set('loanId', e.loanId);"),
            peticion("Registrar la revisión", "POST", "/api/v1/maintenance/reviews",
                     {"equipmentId": "{{equipoId}}", "loanId": "{{loanId}}", "comments": "Se cambió el cable de la pantalla", "photo": "{{fotoBase64}}"}, 201),
            peticion("El reporte quedó resuelto", "GET", "/api/v1/maintenance/damage-reports", None, 200,
                     "const r = pm.response.json().reports.find(x => x.id == pm.collectionVariables.get('danoId'));\n"
                     "pm.test('Resuelto por la revisión', () => { pm.expect(r.status).to.eql('resuelto'); pm.expect(r.reviewId).to.be.a('number'); });"),
            peticion("Historial completo del equipo", "GET", "/api/v1/reports/equipment/{{equipoId}}/history", None, 200,
                     "const h = pm.response.json();\n"
                     "const tipos = h.events.map(e => e.kind);\n"
                     "pm.test('Une todos los servicios', () => ['ingreso', 'prestamo', 'devolucion', 'revision', 'dano', 'mantenimiento'].forEach(k => pm.expect(tipos).to.include(k)));\n"
                     "pm.test('El préstamo trae su solicitud firmada', () => pm.expect(h.events.find(e => e.kind === 'prestamo').document.folio).to.match(/^SAP-/));\n"
                     "pm.test('Dos reportes de daño', () => pm.expect(h.summary.damageReports).to.eql(2));"),
            peticion("Historial de equipo inexistente → 404", "GET", "/api/v1/reports/equipment/999999/history", None, 404),
        ]},
        {"name": "10. Acciones en lote y actas (Catálogo + Documentos)", "item": [
            peticion("Responsable docente → 422", "POST", "/api/v1/equipment/actions",
                     {"action": "responsable", "equipmentIds": ["{{equipoId}}"], "responsibleId": "{{docenteId}}",
                      "reason": "Un docente no puede quedar a cargo"}, 422),
            peticion("Cambiar responsable", "POST", "/api/v1/equipment/actions",
                     {"action": "responsable", "equipmentIds": ["{{equipoId}}"], "responsibleId": "{{responsableId}}",
                      "reason": "Cambio de técnico del laboratorio"}, 201,
                     "const m = pm.response.json().movement;\n"
                     "pm.collectionVariables.set('movimientoId', m.id);\n"
                     "pm.test('Guarda el antes y el después', () => pm.expect(m.items[0].after.responsible.id).to.eql(Number(pm.collectionVariables.get('responsableId'))));"),
            peticion("Generar acta del cambio", "POST", "/api/v1/documents", {"movementId": "{{movimientoId}}"}, 201,
                     "const d = pm.response.json().document;\n"
                     "pm.test('Folio de acta de responsable', () => pm.expect(d.folio).to.match(/^ACR-\\d{4}-\\d{5}$/));\n"
                     "pm.test('Firma quien la hizo y aprueba el jefe', () => pm.expect(d.spaces.map(s => s.name)).to.eql(['elaborado', 'aprobado']));"),
            peticion("Repetir el acta → 409", "POST", "/api/v1/documents", {"movementId": "{{movimientoId}}"}, 409),
            peticion("Enviar a mantenimiento", "POST", "/api/v1/equipment/actions",
                     {"action": "mantenimiento", "equipmentIds": ["{{equipoId}}"], "reason": "Revisión preventiva del semestre"}, 201,
                     "pm.collectionVariables.set('movimientoId', pm.response.json().movement.id);"),
            peticion("Enviarlo otra vez → 409", "POST", "/api/v1/equipment/actions",
                     {"action": "mantenimiento", "equipmentIds": ["{{equipoId}}"], "reason": "Revisión preventiva del semestre"}, 409),
            peticion("Sin motivo → 422", "POST", "/api/v1/equipment/actions",
                     {"action": "baja", "equipmentIds": ["{{equipoId}}"], "reason": ""}, 422),
            peticion("Acciones sin acta", "GET", "/api/v1/documents/movements", None, 200,
                     "pm.test('Aparece el envío a mantenimiento', () => pm.expect(pm.response.json().movements.map(m => m.id)).to.include(Number(pm.collectionVariables.get('movimientoId'))));"),
            peticion("Historial de acciones del equipo", "GET", "/api/v1/equipment/{{equipoId}}/movements", None, 200,
                     "pm.test('Tres acciones registradas', () => pm.expect(pm.response.json().movements).to.have.length(3));"),
            peticion("Dar de baja", "POST", "/api/v1/equipment/actions",
                     {"action": "baja", "equipmentIds": ["{{equipoId}}"], "reason": "Equipo de prueba de Postman"}, 201,
                     "pm.collectionVariables.set('movimientoId', pm.response.json().movement.id);"),
            peticion("Generar informe de baja", "POST", "/api/v1/documents", {"movementId": "{{movimientoId}}"}, 201,
                     "pm.test('Folio de informe de baja', () => pm.expect(pm.response.json().document.folio).to.match(/^IBJ-/));"),
            peticion("Acción sobre un equipo dado de baja → 409", "POST", "/api/v1/equipment/actions",
                     {"action": "responsable", "equipmentIds": ["{{equipoId}}"], "responsibleId": "{{responsableId}}", "reason": "No debería aplicarse"}, 409),
        ]},
        {"name": "11. Limpieza", "item": [
            peticion("Estado de laboratorio no válido → 422", "PATCH", "/api/v1/labs/{{laboratorioId}}", {"active": "tal vez"}, 422),
            peticion("Deshabilitar el laboratorio (ya vacío)", "PATCH", "/api/v1/labs/{{laboratorioId}}", {"active": False}, 200),
            peticion("El laboratorio aparece deshabilitado", "GET", "/api/v1/labs/{{laboratorioId}}", None, 200,
                     "pm.test('Está deshabilitado', () => pm.expect(pm.response.json().lab.active).to.be.false);"),
            peticion("Registrar equipo en un laboratorio deshabilitado → 409", "POST", "/api/v1/equipment",
                     {"name": "Proyector Postman", "category": "Proyectores", "status": "disponible", "labId": "{{laboratorioId}}",
                      "seat": {"row": 1, "column": 1}, "description": "D", "entryDate": "2026-03-02", "responsibleId": "{{responsableId}}"}, 409),
            peticion("Habilitar el laboratorio", "PATCH", "/api/v1/labs/{{laboratorioId}}", {"active": True}, 200),
            peticion("Eliminar el laboratorio de Postman (ya vacío)", "DELETE", "/api/v1/labs/{{laboratorioId}}", None, 200),
            peticion("Cerrar sesión", "DELETE", "/api/v1/auth/session", None, 200),
        ]},
    ],
}

texto = json.dumps(coleccion, indent=2, ensure_ascii=False)
# Los ids numéricos se envían como número, no como texto.
for variable in ("equipoId", "reservaId", "loanId", "docenteId", "documentoId", "movimientoId", "danoId", "danoDocenteId", "equipoAntiguoId", "responsableId", "laboratorioId"):
    texto = texto.replace(f'\\"{{{{{variable}}}}}\\"', f"{{{{{variable}}}}}")
SALIDA.write_text(texto + "\n")
total = sum(len(carpeta["item"]) for carpeta in coleccion["item"])
print(f"Colección generada: {total} peticiones en {SALIDA.name}")
