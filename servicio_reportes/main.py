import asyncio
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from config.database import crear_tablas
from seguridad import solo_interno
from services.mensajeria import consumir
from services.vida_util import vigilar
import models.alerta  # noqa: F401  (tabla lifespan_alerts)
from esquema_graphql.esquema import router as graphql_router
from router.interno_router import router as interno_router
from router.reporte_router import router as reporte_router


@asynccontextmanager
async def ciclo_de_vida(_: FastAPI):
    crear_tablas()
    consumidor = asyncio.create_task(consumir())
    vida_util = asyncio.create_task(vigilar())
    yield
    consumidor.cancel()
    vida_util.cancel()


app = FastAPI(title="Servicio Reportes", version="1.0.0",
              description="Microservicio de reportes y bitácora de UniEquipos (FastAPI + MySQL)", lifespan=ciclo_de_vida)


# Todas las respuestas de error tienen la forma { message } que espera el frontend.
@app.exception_handler(HTTPException)
async def error_http(_: Request, error: HTTPException):
    mensaje = error.detail if isinstance(error.detail, str) else "Solicitud no válida."
    return JSONResponse({"message": "Ruta no encontrada." if error.status_code == 404 and mensaje == "Not Found" else mensaje}, error.status_code)


@app.exception_handler(RequestValidationError)
async def error_validacion(_: Request, error: RequestValidationError):
    return JSONResponse({"message": "Datos no válidos."}, 422)


app.include_router(reporte_router)
app.include_router(interno_router)
# GraphQL: un solo endpoint para consultar y modificar (además de la API REST).
app.include_router(graphql_router, prefix="/api/v1/graphql", dependencies=[Depends(solo_interno)])


@app.get("/health")
def salud():
    return {"status": "ok", "service": "reportes"}
