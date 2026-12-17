import os
import time

from sqlalchemy import create_engine, text
from sqlalchemy.orm import declarative_base, sessionmaker

# Base privada del servicio: documentos_db en el PostgreSQL de los microservicios.
DATABASE_URL = os.getenv("DATABASE_URL", "sqlite:///./documentos.db")

engine = create_engine(DATABASE_URL, pool_pre_ping=True, pool_recycle=1800)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine, expire_on_commit=False)
Base = declarative_base()


def crear_tablas(intentos: int = 30):
    """Crea las tablas al arrancar, esperando a que PostgreSQL esté listo."""
    for intento in range(1, intentos + 1):
        try:
            Base.metadata.create_all(bind=engine)
            _actualizar_columnas()
            return
        except Exception:
            if intento == intentos:
                raise
            print("Esperando a PostgreSQL...")
            time.sleep(2)


def _actualizar_columnas():
    """Columnas agregadas después de crear la base (create_all no altera tablas existentes)."""
    if engine.dialect.name != "postgresql":
        return
    with engine.begin() as conexion:
        conexion.execute(text("ALTER TABLE document_signatures ADD COLUMN IF NOT EXISTS visible BOOLEAN"))
