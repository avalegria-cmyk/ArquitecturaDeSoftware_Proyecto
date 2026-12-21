"""Horas de uso por equipo y revisión diaria de la vida útil."""
import asyncio
import json
import os
from datetime import datetime, timezone

import aio_pika
import httpx

from config.database import SessionLocal
from models.alerta import AlertaVidaUtil
from services import clientes, horas

EXCHANGE = "uniequipos.eventos"
CADA = 24 * 3600


async def calcular(equipo_id: int | None = None) -> list[dict]:
    async with httpx.AsyncClient(timeout=8) as cliente:
        equipos, prestamos = await asyncio.gather(clientes.equipos(cliente, equipo_id), clientes.prestamos(cliente, equipo_id))
    por_equipo: dict[int, list] = {}
    for p in prestamos:
        por_equipo.setdefault(p["equipmentId"], []).append(p)
    ahora = datetime.now(timezone.utc)
    return [horas.resumen(e, por_equipo.get(e["id"], []), ahora)
            for e in sorted(equipos, key=lambda x: x["code"]) if e.get("entryDate") and e["status"] != "deshabilitado"]


def _nuevos_avisos(filas: list[dict]) -> list[tuple[int, str]]:
    """Guarda y devuelve los avisos que todavía no se enviaron."""
    nuevos = []
    with SessionLocal() as db:
        for fila in filas:
            if fila["lifeStatus"] == "vigente":
                continue
            if db.get(AlertaVidaUtil, (fila["id"], fila["lifeStatus"])) is None:
                db.add(AlertaVidaUtil(equipment_id=fila["id"], level=fila["lifeStatus"]))
                nuevos.append((fila["id"], fila["lifeStatus"]))
        db.commit()
    return nuevos


async def _publicar(avisos: list[tuple[int, str]]) -> None:
    url = os.getenv("RABBITMQ_URL")
    if not url or not avisos:
        return
    conexion = await aio_pika.connect_robust(url, timeout=5)
    async with conexion:
        canal = await conexion.channel()
        exchange = await canal.declare_exchange(EXCHANGE, aio_pika.ExchangeType.TOPIC, durable=True)
        for equipo_id, nivel in avisos:
            evento = {"userId": None, "action": f"equipment.lifespan:{equipo_id}:{nivel}", "service": "reportes",
                      "at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")}
            await exchange.publish(aio_pika.Message(json.dumps(evento).encode(), content_type="application/json",
                                                    delivery_mode=aio_pika.DeliveryMode.PERSISTENT, app_id="reportes"),
                                   routing_key="equipment.lifespan")


async def vigilar() -> None:
    """Una vez al día: si un equipo llega al 90 % o al 100 % de su vida útil, se avisa a los navegadores."""
    await asyncio.sleep(60)
    while True:
        try:
            avisos = await asyncio.to_thread(_nuevos_avisos, await calcular())
            await _publicar(avisos)
            if avisos:
                print(f"Avisos de vida útil enviados: {avisos}")
        except asyncio.CancelledError:
            raise
        except Exception as error:  # noqa: BLE001
            print(f"No se pudo revisar la vida útil ({error}); se intenta en la próxima revisión.")
        await asyncio.sleep(CADA)
