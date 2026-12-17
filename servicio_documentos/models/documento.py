from datetime import datetime, timezone

from sqlalchemy import Boolean, Column, DateTime, Float, ForeignKey, Integer, LargeBinary, String, UniqueConstraint
from sqlalchemy.orm import relationship

from config.database import Base


def ahora():
    return datetime.now(timezone.utc)


class FirmaUsuario(Base):
    """Firma electrónica (.p12) de un usuario. Solo el archivo, cifrado; la contraseña nunca se guarda."""
    __tablename__ = "user_signatures"

    user_id = Column(Integer, primary_key=True, autoincrement=False)
    contenido = Column(LargeBinary, nullable=False)
    titular = Column(String(200), nullable=False)
    cedula = Column(String(30))
    emisor = Column(String(200), nullable=False)
    serie = Column(String(80), nullable=False)
    valido_desde = Column(DateTime(timezone=True), nullable=False)
    valido_hasta = Column(DateTime(timezone=True), nullable=False)
    cargado = Column(DateTime(timezone=True), nullable=False, default=ahora)


class Documento(Base):
    __tablename__ = "documents"

    id = Column(Integer, primary_key=True)
    folio = Column(String(30), unique=True)
    tipo = Column(String(40), nullable=False)
    # Solicitud de préstamo: id de la reserva. Acta: id del movimiento en Catálogo.
    # (La columna conserva su nombre original para no migrar la base.)
    referencia_id = Column("reserva_id", Integer, nullable=False)
    titulo = Column(String(200), nullable=False)
    estado = Column(String(20), nullable=False, default="pendiente")  # pendiente | firmado
    pdf = Column(LargeBinary, nullable=False)
    sha256 = Column(String(64), nullable=False)
    creado_por_id = Column(Integer, nullable=False)
    creado_por_nombre = Column(String(120), nullable=False)
    creado = Column(DateTime(timezone=True), nullable=False, default=ahora)
    actualizado = Column(DateTime(timezone=True), nullable=False, default=ahora)
    espacios = relationship("EspacioFirma", order_by="EspacioFirma.orden", lazy="selectin", cascade="all, delete-orphan")

    __table_args__ = (UniqueConstraint("tipo", "reserva_id", name="uq_documento_reserva"),)


class EspacioFirma(Base):
    """Recuadro de firma dentro del PDF (página y coordenadas) y quién lo firmó."""
    __tablename__ = "document_signatures"

    id = Column(Integer, primary_key=True)
    documento_id = Column(Integer, ForeignKey("documents.id"), nullable=False, index=True)
    nombre = Column(String(30), nullable=False)
    etiqueta = Column(String(60), nullable=False)
    rol = Column(String(30), nullable=False)
    orden = Column(Integer, nullable=False)
    pagina = Column(Integer, nullable=False)
    x1 = Column(Float, nullable=False)
    y1 = Column(Float, nullable=False)
    x2 = Column(Float, nullable=False)
    y2 = Column(Float, nullable=False)
    firmante_id = Column(Integer)
    firmante_nombre = Column(String(120))
    titular_certificado = Column(String(200))
    serie_certificado = Column(String(80))
    firmado = Column(DateTime(timezone=True))
    # Firma visible (sello con QR en el recuadro) u oculta (firmada y verificable, sin sello dibujado).
    visible = Column(Boolean)

    __table_args__ = (UniqueConstraint("documento_id", "nombre", name="uq_espacio_documento"),)
