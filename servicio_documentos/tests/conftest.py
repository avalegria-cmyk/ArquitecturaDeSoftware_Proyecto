import os
import sys
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(RAIZ))
sys.path.insert(0, str(RAIZ / "herramientas"))
os.environ.setdefault("DOCUMENTOS_CLAVE", "clave-solo-para-pruebas-unitarias")
os.environ.setdefault("INTERNAL_TOKEN", "prueba")
os.environ["DATABASE_URL"] = "sqlite:///" + str(RAIZ / "pruebas.db")
os.environ.pop("RABBITMQ_URL", None)
