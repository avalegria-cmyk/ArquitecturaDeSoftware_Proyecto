"""Composición de APIs: Reportes pide los datos a cada servicio por REST (no hay JOIN entre bases)."""
import os

import httpx
from fastapi import HTTPException


def _url(variable: str, defecto: str) -> str:
    return os.getenv(variable, defecto)


async def _get(cliente: httpx.AsyncClient, url: str, servicio: str, clave: str, params: dict | None = None) -> list:
    try:
        respuesta = await cliente.get(url, params=params, headers={"X-Internal-Token": os.getenv("INTERNAL_TOKEN", ""), "X-Service": "reportes"})
        respuesta.raise_for_status()
        return respuesta.json()[clave]
    except (httpx.HTTPError, KeyError, ValueError):
        raise HTTPException(503, f"El servicio de {servicio} no está disponible. Intenta nuevamente en unos segundos.")


async def equipos(cliente, equipment_id: int | None):
    params = {"ids": str(equipment_id)} if equipment_id else None
    return await _get(cliente, f"{_url('CATALOGO_URL', 'http://catalogo:3002')}/internal/equipment", "catálogo", "equipment", params)


async def prestamos(cliente, equipment_id: int | None):
    params = {"equipmentId": str(equipment_id)} if equipment_id else None
    return await _get(cliente, f"{_url('PRESTAMOS_URL', 'http://prestamos:3004')}/internal/loans", "préstamos", "loans", params)


async def revisiones(cliente, equipment_id: int | None):
    params = {"equipmentId": str(equipment_id)} if equipment_id else None
    return await _get(cliente, f"{_url('MANTENIMIENTO_URL', 'http://mantenimiento:3005')}/internal/reviews", "mantenimiento", "reviews", params)


async def reservas(cliente, ids: list[int]):
    if not ids:
        return []
    return await _get(cliente, f"{_url('RESERVAS_URL', 'http://reservas:3003')}/internal/reservations", "reservas", "reservations",
                      {"ids": ",".join(map(str, ids))})



async def equipos_de_laboratorio(cliente, lab_id: int):
    return await _get(cliente, f"{_url('CATALOGO_URL', 'http://catalogo:3002')}/internal/equipment", "catálogo", "equipment",
                      {"labId": str(lab_id)})


async def todos_los_danos(cliente):
    return await _get(cliente, f"{_url('MANTENIMIENTO_URL', 'http://mantenimiento:3005')}/internal/damage-reports", "mantenimiento",
                      "reports")


async def movimientos(cliente, equipment_id: int):
    return await _get(cliente, f"{_url('CATALOGO_URL', 'http://catalogo:3002')}/internal/movements", "catálogo", "movements",
                      {"equipmentId": str(equipment_id)})


async def danos(cliente, equipment_id: int):
    return await _get(cliente, f"{_url('MANTENIMIENTO_URL', 'http://mantenimiento:3005')}/internal/damage-reports", "mantenimiento",
                      "reports", {"equipmentId": str(equipment_id)})


async def documentos(cliente, reservas: list[int], movimientos: list[int]):
    if not reservas and not movimientos:
        return []
    return await _get(cliente, f"{_url('DOCUMENTOS_URL', 'http://documentos:3008')}/internal/documents", "documentos", "documents",
                      {"reservationIds": ",".join(map(str, reservas)), "movementIds": ",".join(map(str, movimientos))})


async def equipo_actual(cliente, equipment_id: int) -> dict | None:
    lista = await equipos(cliente, equipment_id)
    return lista[0] if lista else None


async def modificar_equipo(cliente, equipment_id: int, metodo: str, cabeceras_usuario: dict, cuerpo: dict | None = None) -> None:
    """Llama a la API v1 de Catálogo en nombre del usuario: Catálogo aplica sus propias reglas y permisos."""
    cabeceras = {"X-Internal-Token": os.getenv("INTERNAL_TOKEN", ""), "X-Service": "reportes", **cabeceras_usuario}
    try:
        respuesta = await cliente.request(metodo, f"{_url('CATALOGO_URL', 'http://catalogo:3002')}/api/v1/equipment/{equipment_id}",
                                          json=cuerpo, headers=cabeceras)
    except httpx.HTTPError:
        raise HTTPException(503, "El servicio de catálogo no está disponible. Intenta nuevamente en unos segundos.")
    if respuesta.status_code >= 400:
        mensaje = respuesta.json().get("message", "No se pudo modificar el equipo.") if respuesta.content else "No se pudo modificar el equipo."
        raise HTTPException(respuesta.status_code, mensaje)
