"""Publica los eventos del servicio en RabbitMQ (exchange topic «uniequipos.eventos»).

Reportes los guarda en la bitácora y Notificaciones avisa a los navegadores. Si el broker
no responde, el evento se registra como pendiente y la operación del usuario no se interrumpe.
"""
import json
import logging
import os
from datetime import datetime, timezone

import aio_pika

EXCHANGE = "uniequipos.eventos"
log = logging.getLogger("documentos.eventos")
_conexion = None
_exchange = None


async def _abrir():
    global _conexion, _exchange
    if _exchange is None or _conexion is None or _conexion.is_closed:
        _conexion = await aio_pika.connect_robust(os.environ["RABBITMQ_URL"], timeout=5)
        canal = await _conexion.channel()
        _exchange = await canal.declare_exchange(EXCHANGE, aio_pika.ExchangeType.TOPIC, durable=True)
    return _exchange


async def publicar(accion: str, usuario_id: int | None) -> None:
    """`accion` como «document.signed:7:aprobado»; la clave de ruteo es la parte antes de «:»."""
    if not os.getenv("RABBITMQ_URL"):
        return
    evento = {"userId": usuario_id, "action": accion, "service": "documentos",
              "at": datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")}
    try:
        exchange = await _abrir()
        await exchange.publish(aio_pika.Message(json.dumps(evento).encode(), content_type="application/json",
                                                delivery_mode=aio_pika.DeliveryMode.PERSISTENT, app_id="documentos"),
                               routing_key=accion.split(":")[0])
    except Exception as error:  # noqa: BLE001
        log.warning("Evento pendiente, RabbitMQ no disponible: %s (%s)", accion, error)
