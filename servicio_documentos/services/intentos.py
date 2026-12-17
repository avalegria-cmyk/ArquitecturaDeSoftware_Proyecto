"""Límite de contraseñas incorrectas al firmar: 5 errores en 10 minutos bloquean 10 minutos."""
import threading
import time

MAXIMO = 5
VENTANA = 600
_fallos: dict[int, list[float]] = {}
_candado = threading.Lock()


def bloqueado(usuario_id: int) -> bool:
    with _candado:
        recientes = [t for t in _fallos.get(usuario_id, []) if time.monotonic() - t < VENTANA]
        _fallos[usuario_id] = recientes
        return len(recientes) >= MAXIMO


def fallo(usuario_id: int) -> None:
    with _candado:
        _fallos.setdefault(usuario_id, []).append(time.monotonic())


def limpiar(usuario_id: int) -> None:
    with _candado:
        _fallos.pop(usuario_id, None)
