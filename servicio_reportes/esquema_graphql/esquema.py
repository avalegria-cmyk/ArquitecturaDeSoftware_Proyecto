"""API GraphQL de UniEquipos (Strawberry).

Un solo endpoint, /api/v1/graphql, donde el cliente pide exactamente los campos que necesita.
Cada campo tiene un resolver que consulta al microservicio dueño del dato, y solo se ejecuta
si el cliente pidió ese campo (evita over-fetching y las llamadas encadenadas del under-fetching).
"""
from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Awaitable, Callable, Optional

import httpx
import strawberry
from fastapi import HTTPException, Request
from fastapi.responses import HTMLResponse
from graphql import GraphQLError
from strawberry.fastapi import GraphQLRouter
from strawberry.permission import BasePermission
from strawberry.types import Info

from config.database import SessionLocal
from models.auditoria import Auditoria
from services import clientes

_http: httpx.AsyncClient | None = None


def http() -> httpx.AsyncClient:
    global _http
    if _http is None:
        _http = httpx.AsyncClient(timeout=5)
    return _http


async def cargar(info: Info, clave: str, consulta: Callable[[], Awaitable[Any]]) -> Any:
    """Caché por petición: si dos campos necesitan el mismo dato, se pide una sola vez."""
    cache = info.context["cache"]
    if clave not in cache:
        try:
            cache[clave] = await consulta()
        except HTTPException as error:
            raise GraphQLError(error.detail) from error
    return cache[clave]


def ahora_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


# ---------------------------------------------------------------- Tipos (schema)

@strawberry.type(description="Revisión de mantenimiento de una unidad")
class Revision:
    id: strawberry.ID
    comentarios: str
    revisor: str
    fecha: str


@strawberry.type(description="Reserva que originó un préstamo (datos del servicio de Reservas)")
class Reserva:
    id: strawberry.ID
    referencia: str
    solicitante: str
    correo: str
    docente: str
    motivo: str
    inicio: str
    fin: str


@strawberry.type(description="Préstamo de una unidad (datos del servicio de Préstamos)")
class Prestamo:
    id: strawberry.ID
    inicio: str
    devolucion: Optional[str]
    activo: bool
    equipo_id: strawberry.Private[int]
    reserva_id: strawberry.Private[int]

    @strawberry.field(description="Devuelto, En uso o En uso · atrasado")
    async def estado(self, info: Info) -> str:
        if not self.activo:
            return "Devuelto"
        reserva = await reserva_por_id(info, self.reserva_id)
        return "En uso · atrasado" if reserva and reserva.fin < ahora_iso() else "En uso"

    @strawberry.field(description="Equipo prestado (lo pide a Catálogo)")
    async def equipo(self, info: Info) -> Optional[Equipo]:
        return await equipo_por_id(info, self.equipo_id)

    @strawberry.field(description="Reserva del préstamo (la pide a Reservas)")
    async def reserva(self, info: Info) -> Optional[Reserva]:
        return await reserva_por_id(info, self.reserva_id)


@strawberry.type(description="Unidad física del catálogo")
class Equipo:
    id: strawberry.ID
    codigo: str
    nombre: str
    categoria: str
    estado: str
    ubicacion: str
    descripcion: str

    @strawberry.field(description="Préstamos de la unidad (los pide a Préstamos solo si se consultan)")
    async def prestamos(self, info: Info) -> list[Prestamo]:
        return await prestamos_de(info, int(self.id))

    @strawberry.field(description="Cuántas veces se prestó")
    async def total_prestamos(self, info: Info) -> int:
        return len(await prestamos_de(info, int(self.id)))

    @strawberry.field(description="Revisiones de mantenimiento (las pide a Mantenimiento solo si se consultan)")
    async def revisiones(self, info: Info) -> list[Revision]:
        datos = await cargar(info, "revisiones", lambda: clientes.revisiones(http(), None))
        return [Revision(id=strawberry.ID(str(r["id"])), comentarios=r["comments"], revisor=r["reviewer"], fecha=r["reviewedAt"])
                for r in datos if r["equipmentId"] == int(self.id)]


@strawberry.type(description="Acción registrada en la bitácora central")
class EventoBitacora:
    id: strawberry.ID
    usuario_id: int
    accion: str
    servicio: Optional[str]
    fecha: str


@strawberry.input(description="Campos a cambiar; los que no se envían se conservan")
class EquipoInput:
    nombre: Optional[str] = None
    categoria: Optional[str] = None
    ubicacion: Optional[str] = None
    descripcion: Optional[str] = None
    estado: Optional[str] = None


# ---------------------------------------------------------------- Conversión y carga

def a_equipo(e: dict) -> Equipo:
    return Equipo(id=strawberry.ID(str(e["id"])), codigo=e["code"], nombre=e["name"], categoria=e["category"],
                  estado=e["status"], ubicacion=e["location"], descripcion=e["description"])


async def todos_los_equipos(info: Info) -> list[Equipo]:
    datos = await cargar(info, "equipos", lambda: clientes.equipos(http(), None))
    return [a_equipo(e) for e in sorted(datos, key=lambda x: x["code"])]


async def equipo_por_id(info: Info, equipo_id: int) -> Optional[Equipo]:
    return next((e for e in await todos_los_equipos(info) if int(e.id) == equipo_id), None)


async def reserva_por_id(info: Info, reserva_id: int) -> Optional[Reserva]:
    datos = await cargar(info, f"reserva:{reserva_id}", lambda: clientes.reservas(http(), [reserva_id]))
    if not datos:
        return None
    r = datos[0]
    return Reserva(id=strawberry.ID(str(r["id"])), referencia=r["reference"], solicitante=r["requester"]["name"],
                   correo=r["requester"]["email"], docente=r["teacher"]["name"], motivo=r["purpose"],
                   inicio=r["startsAt"], fin=r["endsAt"])


async def prestamos_de(info: Info, equipo_id: int) -> list[Prestamo]:
    return [p for p in await todos_los_prestamos(info) if p.equipo_id == equipo_id]


async def todos_los_prestamos(info: Info) -> list[Prestamo]:
    datos = await cargar(info, "prestamos", lambda: clientes.prestamos(http(), None))
    return [Prestamo(id=strawberry.ID(str(p["id"])), inicio=p["startedAt"], devolucion=p["returnedAt"],
                     activo=p["returnedAt"] is None, equipo_id=p["equipmentId"], reserva_id=p["reservationId"]) for p in datos]


# ---------------------------------------------------------------- Permisos

class SoloGestores(BasePermission):
    message = "Solo administrador y encargado pueden consultar y modificar mediante GraphQL."

    def has_permission(self, source: Any, info: Info, **kwargs: Any) -> bool:
        usuario = info.context.get("usuario")
        return bool(usuario) and usuario["role"] in ("administrador", "encargado")


# ---------------------------------------------------------------- Queries y Mutations

@strawberry.type
class Query:
    @strawberry.field(description="Equipos del catálogo, opcionalmente filtrados por estado", permission_classes=[SoloGestores])
    async def equipos(self, info: Info, estado: Optional[str] = None) -> list[Equipo]:
        lista = await todos_los_equipos(info)
        return [e for e in lista if estado is None or e.estado == estado]

    @strawberry.field(description="Un equipo por su id", permission_classes=[SoloGestores])
    async def equipo(self, info: Info, id: strawberry.ID) -> Optional[Equipo]:
        return await equipo_por_id(info, int(id))

    @strawberry.field(description="Préstamos; con soloActivos=true, solo los que no se han devuelto", permission_classes=[SoloGestores])
    async def prestamos(self, info: Info, solo_activos: bool = False) -> list[Prestamo]:
        return [p for p in await todos_los_prestamos(info) if p.activo or not solo_activos]

    @strawberry.field(description="Últimas acciones de la bitácora central", permission_classes=[SoloGestores])
    def bitacora(self, limite: int = 20, servicio: Optional[str] = None) -> list[EventoBitacora]:
        with SessionLocal() as db:
            consulta = db.query(Auditoria)
            if servicio:
                consulta = consulta.filter(Auditoria.service == servicio)
            filas = consulta.order_by(Auditoria.id.desc()).limit(min(max(limite, 1), 200)).all()
            return [EventoBitacora(id=strawberry.ID(str(f.id)), usuario_id=f.user_id, accion=f.action, servicio=f.service,
                                   fecha=f.created_at.strftime("%Y-%m-%dT%H:%M:%SZ")) for f in filas]


async def cambiar_equipo(info: Info, equipo_id: int, metodo: str, cuerpo: dict | None = None) -> Equipo:
    try:
        await clientes.modificar_equipo(http(), equipo_id, metodo, info.context["cabeceras"], cuerpo)
        actual = await clientes.equipo_actual(http(), equipo_id)
    except HTTPException as error:
        raise GraphQLError(error.detail) from error
    if not actual:
        raise GraphQLError("El equipo no existe.")
    return a_equipo(actual)


@strawberry.type
class Mutation:
    @strawberry.mutation(description="Modifica un equipo. El resolver llama a la API REST de Catálogo, que aplica sus reglas.",
                         permission_classes=[SoloGestores])
    async def actualizar_equipo(self, info: Info, id: strawberry.ID, datos: EquipoInput) -> Equipo:
        actual = await equipo_por_id(info, int(id))
        if not actual:
            raise GraphQLError("El equipo no existe.")
        cuerpo = {"name": datos.nombre or actual.nombre, "category": datos.categoria or actual.categoria,
                  "location": datos.ubicacion or actual.ubicacion, "description": datos.descripcion or actual.descripcion,
                  "status": datos.estado or actual.estado}
        return await cambiar_equipo(info, int(id), "PUT", cuerpo)

    @strawberry.mutation(description="Deshabilita un equipo (baja lógica)", permission_classes=[SoloGestores])
    async def deshabilitar_equipo(self, info: Info, id: strawberry.ID) -> Equipo:
        return await cambiar_equipo(info, int(id), "DELETE")


schema = strawberry.Schema(query=Query, mutation=Mutation)


# ---------------------------------------------------------------- Contexto y GraphiQL

async def contexto(request: Request) -> dict:
    """Usuario que validó el gateway, cabeceras para reenviar a Catálogo y caché de la petición."""
    usuario_id = request.headers.get("x-user-id", "")
    rol = request.headers.get("x-user-role", "")
    usuario = {"id": int(usuario_id), "role": rol} if usuario_id.isdigit() and rol else None
    cabeceras = {k: v for k, v in request.headers.items() if k.lower().startswith("x-user-")}
    return {"usuario": usuario, "cabeceras": cabeceras, "cache": {}}


CONSULTA_EJEMPLO = """# Un equipo con sus préstamos, la reserva y las revisiones, en una sola petición.
query {
  equipo(id: 1) {
    codigo
    nombre
    estado
    totalPrestamos
    prestamos {
      inicio
      devolucion
      estado
      reserva { referencia solicitante docente }
    }
    revisiones { fecha revisor comentarios }
  }
}
"""

GRAPHIQL = """<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8">
  <title>UniEquipos · GraphQL</title>
  <link rel="stylesheet" href="https://unpkg.com/graphiql@3.8.3/graphiql.min.css">
  <style>body { margin: 0; height: 100vh; } #graphiql { height: 100vh; }</style>
</head>
<body>
  <div id="graphiql"></div>
  <script src="https://unpkg.com/react@18.3.1/umd/react.production.min.js"></script>
  <script src="https://unpkg.com/react-dom@18.3.1/umd/react-dom.production.min.js"></script>
  <script src="https://unpkg.com/graphiql@3.8.3/graphiql.min.js"></script>
  <script>
    // El API Gateway exige esta cabecera en los POST; la sesión viaja en la cookie.
    const fetcher = GraphiQL.createFetcher({ url: '/api/v1/graphql', headers: { 'X-Requested-With': 'UniEquipos' } });
    ReactDOM.createRoot(document.getElementById('graphiql'))
      .render(React.createElement(GraphiQL, { fetcher, defaultQuery: __CONSULTA__ }));
  </script>
</body>
</html>"""


class RouterGraphQL(GraphQLRouter):
    async def render_graphql_ide(self, request: Request) -> HTMLResponse:
        import json
        return HTMLResponse(GRAPHIQL.replace("__CONSULTA__", json.dumps(CONSULTA_EJEMPLO)))


router = RouterGraphQL(schema, context_getter=contexto)
