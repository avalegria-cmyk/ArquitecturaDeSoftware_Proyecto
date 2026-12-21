"""Horas de uso y vida útil de cada equipo.

Regla acordada:
- Desde la fecha de ingreso, cada día de lunes a viernes suma la jornada de 07:00 a 16:00 (9 horas).
  Los feriados cuentan como días normales.
- Los préstamos suman solo las horas que caen FUERA de esa jornada (noches y fines de semana);
  las que caen dentro ya están contadas, así no se cuentan dos veces.
- La vida útil es de 5 años: el límite son las horas de jornada de esos 5 años desde el ingreso.
"""
from datetime import date, datetime, time, timedelta
from zoneinfo import ZoneInfo

ECUADOR = ZoneInfo("America/Guayaquil")
INICIO, FIN = time(7, 0), time(16, 0)
HORAS_DIA = 9
VIDA_UTIL_ANIOS = 5
AVISO = 0.9  # desde el 90 % se avisa que está por cumplir su vida útil


def dias_habiles(desde: date, hasta: date) -> int:
    """Días de lunes a viernes en [desde, hasta)."""
    if hasta <= desde:
        return 0
    total = (hasta - desde).days
    semanas, resto = divmod(total, 7)
    dias = semanas * 5
    for i in range(resto):
        if (desde.weekday() + i) % 7 < 5:
            dias += 1
    return dias


def _jornada(dia: date) -> tuple[datetime, datetime]:
    return datetime.combine(dia, INICIO, ECUADOR), datetime.combine(dia, FIN, ECUADOR)


def horas_en_jornada(inicio: datetime, fin: datetime) -> float:
    """Horas del intervalo que caen en la jornada de lunes a viernes."""
    inicio, fin = inicio.astimezone(ECUADOR), fin.astimezone(ECUADOR)
    if fin <= inicio:
        return 0.0
    total = 0.0
    dia = inicio.date()
    while dia <= fin.date():
        if dia.weekday() < 5:
            a, b = _jornada(dia)
            cruce = (min(b, fin) - max(a, inicio)).total_seconds()
            total += max(cruce, 0) / 3600
        dia += timedelta(days=1)
    return total


def horas_fuera_de_jornada(inicio: datetime, fin: datetime) -> float:
    return max((fin - inicio).total_seconds() / 3600 - horas_en_jornada(inicio, fin), 0.0)


def horas_custodia(entrada: date, ahora: datetime) -> float:
    """Jornadas completas desde el ingreso hasta ayer, más lo que va de la jornada de hoy."""
    hoy = ahora.astimezone(ECUADOR).date()
    if entrada > hoy:
        return 0.0
    completas = dias_habiles(entrada, hoy) * HORAS_DIA
    return completas + horas_en_jornada(datetime.combine(hoy, time(0), ECUADOR), ahora)


def fin_vida_util(entrada: date) -> date:
    try:
        return entrada.replace(year=entrada.year + VIDA_UTIL_ANIOS)
    except ValueError:  # 29 de febrero
        return entrada.replace(year=entrada.year + VIDA_UTIL_ANIOS, day=28)


def limite_horas(entrada: date) -> int:
    return dias_habiles(entrada, fin_vida_util(entrada)) * HORAS_DIA


def _fecha(valor: str) -> datetime:
    return datetime.fromisoformat(valor.replace("Z", "+00:00"))


def resumen(equipo: dict, prestamos: list[dict], ahora: datetime) -> dict:
    entrada = date.fromisoformat(equipo["entryDate"])
    custodia = horas_custodia(entrada, ahora)
    extra = sum(horas_fuera_de_jornada(_fecha(p["startedAt"]), _fecha(p["returnedAt"]) if p.get("returnedAt") else ahora)
                for p in prestamos if p.get("startedAt"))
    total = custodia + extra
    limite = limite_horas(entrada)
    porcentaje = total / limite * 100 if limite else 0
    estado = "cumplida" if porcentaje >= 100 else "por_cumplir" if porcentaje >= AVISO * 100 else "vigente"
    return {
        "id": equipo["id"], "code": equipo["code"], "name": equipo["name"], "status": equipo["status"], "location": equipo.get("location"),
        "entryDate": equipo["entryDate"], "usefulLifeEnds": fin_vida_util(entrada).isoformat(),
        "custodyHours": round(custodia, 1), "loanHoursOutsideSchedule": round(extra, 1), "totalHours": round(total, 1),
        "limitHours": limite, "remainingHours": round(max(limite - total, 0), 1), "percentUsed": round(porcentaje, 1),
        "lifeStatus": estado, "loans": len(prestamos),
    }
