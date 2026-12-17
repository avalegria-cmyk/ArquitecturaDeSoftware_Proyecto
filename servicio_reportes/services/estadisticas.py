"""Estadísticas de uno o varios equipos, o de todos los de un laboratorio (Dashboard).

Une Catálogo (equipos), Préstamos (préstamos y su duración), Mantenimiento (revisiones y reportes de daño)
y las horas de uso y vida útil calculadas en services/horas.py.
"""
import asyncio
from datetime import datetime, timezone

import httpx
from fastapi import HTTPException

from services import clientes, horas

MESES = 6
ESTADOS = ("disponible", "prestado", "mantenimiento", "fuera_servicio")


def _fecha(valor: str) -> datetime:
    return datetime.fromisoformat(valor.replace("Z", "+00:00"))


def _meses(ahora: datetime, cantidad: int = MESES) -> list[str]:
    """Los últimos meses en formato AAAA-MM, del más antiguo al actual (hora de Ecuador)."""
    local = ahora.astimezone(horas.ECUADOR)
    anio, mes = local.year, local.month
    lista = []
    for _ in range(cantidad):
        lista.append(f"{anio:04d}-{mes:02d}")
        mes -= 1
        if mes == 0:
            anio, mes = anio - 1, 12
    return lista[::-1]


def componer(equipos: list, prestamos: list, revisiones: list, danos: list, ahora: datetime) -> dict:
    ids = {e["id"] for e in equipos}
    prestamos = [p for p in prestamos if p["equipmentId"] in ids]
    revisiones = [r for r in revisiones if r["equipmentId"] in ids]
    danos = [d for d in danos if d["equipment"]["id"] in ids]

    def duracion(p) -> float:
        fin = _fecha(p["returnedAt"]) if p.get("returnedAt") else ahora
        return max((fin - _fecha(p["startedAt"])).total_seconds() / 3600, 0)

    meses = _meses(ahora)
    por_mes = {m: {"month": m, "loans": 0, "hours": 0.0} for m in meses}
    for p in prestamos:
        clave = _fecha(p["startedAt"]).astimezone(horas.ECUADOR).strftime("%Y-%m")
        if clave in por_mes:
            por_mes[clave]["loans"] += 1
            por_mes[clave]["hours"] += duracion(p)

    filas = []
    for e in sorted(equipos, key=lambda x: x["code"]):
        propios = [p for p in prestamos if p["equipmentId"] == e["id"]]
        uso = horas.resumen(e, propios, ahora) if e.get("entryDate") else None
        filas.append({
            "id": e["id"], "code": e["code"], "name": e["name"], "status": e["status"], "location": e.get("location"),
            "responsible": e.get("responsible"),
            "loans": len(propios), "loanHours": round(sum(duracion(p) for p in propios), 1),
            "reviews": sum(1 for r in revisiones if r["equipmentId"] == e["id"]),
            "damageReports": sum(1 for d in danos if d["equipment"]["id"] == e["id"]),
            "totalHours": uso["totalHours"] if uso else None, "percentUsed": uso["percentUsed"] if uso else None,
            "lifeStatus": uso["lifeStatus"] if uso else None, "usefulLifeEnds": uso["usefulLifeEnds"] if uso else None,
        })

    con_uso = [f for f in filas if f["percentUsed"] is not None]
    return {
        "totals": {
            "equipment": len(filas),
            "totalHours": round(sum(f["totalHours"] or 0 for f in filas), 1),
            "loanHours": round(sum(f["loanHours"] for f in filas), 1),
            "loans": len(prestamos), "activeLoans": sum(1 for p in prestamos if not p.get("returnedAt")),
            "reviews": len(revisiones), "damageReports": len(danos),
            "pendingDamageReports": sum(1 for d in danos if d["status"] == "pendiente"),
            "averagePercentUsed": round(sum(f["percentUsed"] for f in con_uso) / len(con_uso), 1) if con_uso else None,
        },
        "byStatus": {s: sum(1 for f in filas if f["status"] == s) for s in ESTADOS},
        "byLife": {s: sum(1 for f in con_uso if f["lifeStatus"] == s) for s in ("vigente", "por_cumplir", "cumplida")},
        "monthlyLoans": [dict(m, hours=round(m["hours"], 1)) for m in por_mes.values()],
        "equipment": filas,
    }


async def estadisticas(equipment_ids: list[int], lab_id: int | None) -> dict:
    async with httpx.AsyncClient(timeout=8) as cliente:
        if lab_id:
            equipos = await clientes.equipos_de_laboratorio(cliente, lab_id)
        else:
            equipos = await clientes._get(cliente, f"{clientes._url('CATALOGO_URL', 'http://catalogo:3002')}/internal/equipment",
                                          "catálogo", "equipment", {"ids": ",".join(map(str, equipment_ids))} if equipment_ids else None)
        equipos = [e for e in equipos if e["status"] != "deshabilitado"]
        if not equipos:
            raise HTTPException(422, "No hay equipos activos en esa selección.")
        prestamos, revisiones, danos = await asyncio.gather(
            clientes.prestamos(cliente, None), clientes.revisiones(cliente, None), clientes.todos_los_danos(cliente))
    return componer(equipos, prestamos, revisiones, danos, datetime.now(timezone.utc))
