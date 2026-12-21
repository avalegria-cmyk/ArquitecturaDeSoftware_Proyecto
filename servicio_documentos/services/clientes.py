"""Datos de otros servicios por REST interno (no hay JOIN entre bases)."""
import os

import httpx
from fastapi import HTTPException

CABECERAS = lambda: {"X-Internal-Token": os.getenv("INTERNAL_TOKEN", ""), "X-Service": "documentos"}  # noqa: E731


def _catalogo_url() -> str:
    return os.getenv("CATALOGO_URL", "http://catalogo:3002")


def _reservas_url() -> str:
    return os.getenv("RESERVAS_URL", "http://reservas:3003")


async def reserva(reserva_id: int) -> dict | None:
    try:
        async with httpx.AsyncClient(timeout=8) as cliente:
            respuesta = await cliente.get(f"{_reservas_url()}/internal/reservations/{reserva_id}", headers=CABECERAS())
        if respuesta.status_code == 404:
            return None
        respuesta.raise_for_status()
        return respuesta.json()["reservation"]
    except (httpx.HTTPError, KeyError, ValueError):
        raise HTTPException(503, "El servicio de reservas no está disponible. Intenta nuevamente en unos segundos.")


async def reservas_aceptadas() -> list[dict]:
    try:
        async with httpx.AsyncClient(timeout=8) as cliente:
            respuesta = await cliente.get(f"{_reservas_url()}/internal/reservations", params={"status": "aceptado"}, headers=CABECERAS())
        respuesta.raise_for_status()
        return respuesta.json()["reservations"]
    except (httpx.HTTPError, KeyError, ValueError):
        raise HTTPException(503, "El servicio de reservas no está disponible. Intenta nuevamente en unos segundos.")


async def movimiento(movimiento_id: int) -> dict | None:
    """Acción en lote registrada en Catálogo (mantenimiento, traslado, responsable o baja)."""
    try:
        async with httpx.AsyncClient(timeout=8) as cliente:
            respuesta = await cliente.get(f"{_catalogo_url()}/internal/movements/{movimiento_id}", headers=CABECERAS())
        if respuesta.status_code == 404:
            return None
        respuesta.raise_for_status()
        return respuesta.json()["movement"]
    except (httpx.HTTPError, KeyError, ValueError):
        raise HTTPException(503, "El servicio de catálogo no está disponible. Intenta nuevamente en unos segundos.")


async def movimientos(actor_id: int) -> list[dict]:
    try:
        async with httpx.AsyncClient(timeout=8) as cliente:
            respuesta = await cliente.get(f"{_catalogo_url()}/internal/movements", params={"actorId": actor_id}, headers=CABECERAS())
        respuesta.raise_for_status()
        return respuesta.json()["movements"]
    except (httpx.HTTPError, KeyError, ValueError):
        raise HTTPException(503, "El servicio de catálogo no está disponible. Intenta nuevamente en unos segundos.")
