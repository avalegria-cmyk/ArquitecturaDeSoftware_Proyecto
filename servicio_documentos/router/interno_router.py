"""Consultas internas: Reportes arma el historial de un equipo con sus documentos."""
from fastapi import APIRouter, Depends, Query

from config.database import SessionLocal
from models.documento import Documento
from seguridad import solo_interno
from services import documentos

router = APIRouter(prefix="/internal/documents", tags=["Interno"], dependencies=[Depends(solo_interno)])


def _ids(valor: str) -> list[int]:
    return [int(x) for x in valor.split(",") if x.strip().isdigit()][:500]


@router.get("")
def por_referencia(reservationIds: str = Query(default=""), movementIds: str = Query(default="")):
    """Documentos de unas reservas (solicitud de préstamo) y de unos movimientos (actas)."""
    reservas, movimientos = _ids(reservationIds), _ids(movementIds)
    with SessionLocal() as db:
        encontrados = []
        if reservas:
            encontrados += db.query(Documento).filter(Documento.tipo == documentos.TIPO_SOLICITUD, Documento.referencia_id.in_(reservas)).all()
        if movimientos:
            encontrados += db.query(Documento).filter(Documento.tipo.in_(documentos.TIPOS_ACTA), Documento.referencia_id.in_(movimientos)).all()
        return {"documents": [{
            "id": d.id, "folio": d.folio, "type": d.tipo, "title": d.titulo, "status": d.estado,
            "reservationId": d.referencia_id if d.tipo == documentos.TIPO_SOLICITUD else None,
            "movementId": d.referencia_id if d.tipo in documentos.TIPOS_ACTA else None,
            "verificationUrl": documentos.url_verificacion(d.folio), "createdAt": documentos.iso(d.creado),
        } for d in encontrados]}
