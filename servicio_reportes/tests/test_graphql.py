"""Pruebas del schema GraphQL con los microservicios simulados."""
import asyncio

import pytest

import esquema_graphql.esquema as gql
from services import clientes

EQUIPOS = [{"id": 1, "code": "LAP-001", "name": "Laptop", "category": "Laptops", "status": "disponible", "location": "Lab", "description": "x"},
           {"id": 2, "code": "CAM-001", "name": "Cámara", "category": "Cámaras", "status": "mantenimiento", "location": "Lab", "description": "y"}]
PRESTAMOS = [{"id": 7, "equipmentId": 1, "reservationId": 3, "startedAt": "2026-11-20T15:00:00Z", "returnedAt": None}]
RESERVAS = [{"id": 3, "reference": "RES-00003", "requester": {"name": "Ana", "email": "ana@espe.edu.ec"}, "teacher": {"name": "Kevin"},
             "purpose": "Clase", "startsAt": "2026-11-20T14:00:00Z", "endsAt": "2026-11-20T16:00:00Z"}]


@pytest.fixture
def llamadas(monkeypatch):
    registro = []

    def simular(nombre, datos):
        async def funcion(*args, **kwargs):
            registro.append(nombre)
            return datos
        monkeypatch.setattr(clientes, nombre, funcion)

    simular("equipos", EQUIPOS)
    simular("prestamos", PRESTAMOS)
    simular("reservas", RESERVAS)
    simular("revisiones", [])
    return registro


def ejecutar(consulta, rol="administrador"):
    contexto = {"usuario": {"id": 1, "role": rol}, "cabeceras": {}, "cache": {}}
    return asyncio.run(gql.schema.execute(consulta, context_value=contexto))


def test_consulta_anidada_en_una_sola_peticion(llamadas):
    r = ejecutar("{ equipo(id: 1) { codigo totalPrestamos prestamos { estado reserva { referencia docente } } } }")
    assert r.errors is None
    equipo = r.data["equipo"]
    assert equipo["codigo"] == "LAP-001" and equipo["totalPrestamos"] == 1
    assert equipo["prestamos"][0]["reserva"] == {"referencia": "RES-00003", "docente": "Kevin"}
    assert equipo["prestamos"][0]["estado"] == "En uso · atrasado"


def test_solo_se_consulta_lo_que_se_pide(llamadas):
    ejecutar("{ equipos { codigo } }")
    assert llamadas == ["equipos"]


def test_filtro_por_estado(llamadas):
    r = ejecutar('{ equipos(estado: "mantenimiento") { codigo } }')
    assert r.data["equipos"] == [{"codigo": "CAM-001"}]


def test_un_estudiante_no_puede_consultar(llamadas):
    r = ejecutar("{ equipos { codigo } }", rol="estudiante")
    assert r.errors and "Solo administrador y encargado" in r.errors[0].message


def test_schema_tiene_queries_y_mutations():
    sdl = gql.schema.as_str()
    for texto in ("type Query", "type Mutation", "actualizarEquipo", "deshabilitarEquipo", "input EquipoInput"):
        assert texto in sdl
