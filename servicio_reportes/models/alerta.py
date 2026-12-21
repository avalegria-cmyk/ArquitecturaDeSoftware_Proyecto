from sqlalchemy import Column, DateTime, Integer, String, func

from config.database import Base


class AlertaVidaUtil(Base):
    """Avisos de vida útil ya enviados: cada equipo avisa una vez por nivel (por_cumplir y cumplida)."""

    __tablename__ = "lifespan_alerts"
    equipment_id = Column(Integer, primary_key=True, autoincrement=False)
    level = Column(String(20), primary_key=True)
    created_at = Column(DateTime, nullable=False, server_default=func.now())
