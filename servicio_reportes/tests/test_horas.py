"""Horas de uso: jornada de 07:00 a 16:00 de lunes a viernes, préstamos fuera de jornada y vida útil de 5 años."""
from datetime import date, datetime

from services import horas

E = horas.ECUADOR


def dt(*a):
    return datetime(*a, tzinfo=E)


def test_dias_habiles_cuenta_lunes_a_viernes():
    assert horas.dias_habiles(date(2026, 12, 14), date(2026, 12, 21)) == 5  # lunes a lunes
    assert horas.dias_habiles(date(2026, 12, 19), date(2026, 12, 21)) == 0  # fin de semana
    assert horas.dias_habiles(date(2026, 12, 21), date(2026, 12, 21)) == 0


def test_custodia_suma_jornadas_y_la_parte_de_hoy():
    # Ingresa el lunes 14; el miércoles 16 a las 10:30 lleva 2 jornadas completas + 3,5 horas.
    assert horas.horas_custodia(date(2026, 12, 14), dt(2026, 12, 16, 10, 30)) == 2 * 9 + 3.5
    # Hoy después de las 16:00 ya cuenta la jornada completa.
    assert horas.horas_custodia(date(2026, 12, 14), dt(2026, 12, 14, 18, 0)) == 9
    # Los fines de semana no suman.
    assert horas.horas_custodia(date(2026, 12, 19), dt(2026, 12, 20, 12, 0)) == 0


def test_prestamo_solo_suma_lo_que_cae_fuera_de_jornada():
    # De 14:00 a 19:00 un martes: 2 horas dentro (ya contadas) y 3 fuera.
    assert horas.horas_fuera_de_jornada(dt(2026, 12, 15, 14), dt(2026, 12, 15, 19)) == 3
    # Préstamo todo el sábado: cuenta completo.
    assert horas.horas_fuera_de_jornada(dt(2026, 12, 19, 8), dt(2026, 12, 19, 12)) == 4
    # Dentro de la jornada: no suma nada extra.
    assert horas.horas_fuera_de_jornada(dt(2026, 12, 15, 8), dt(2026, 12, 15, 12)) == 0


def test_resumen_y_vida_util():
    equipo = {"id": 1, "code": "LAP-001", "name": "Laptop", "status": "disponible", "entryDate": "2026-12-14"}
    prestamos = [{"startedAt": "2026-12-15T19:00:00Z", "returnedAt": "2026-12-16T00:00:00Z"}]  # 14:00 a 19:00 en Ecuador
    fila = horas.resumen(equipo, prestamos, dt(2026, 12, 16, 16, 0))
    assert fila["custodyHours"] == 27 and fila["loanHoursOutsideSchedule"] == 3 and fila["totalHours"] == 30
    assert fila["usefulLifeEnds"] == "2031-12-14" and fila["limitHours"] == horas.dias_habiles(date(2026, 12, 14), date(2031, 12, 14)) * 9
    assert fila["lifeStatus"] == "vigente"
    viejo = dict(equipo, entryDate="2021-01-04")
    assert horas.resumen(viejo, [], dt(2026, 12, 16, 16, 0))["lifeStatus"] == "cumplida"
