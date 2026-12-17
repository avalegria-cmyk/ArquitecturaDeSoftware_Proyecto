"""Trazabilidad de un equipo: une en una sola línea de tiempo lo que guarda cada servicio.

- Catálogo: ingreso al inventario y acciones (mantenimiento, traslado, responsable, baja) con su acta.
- Reservas y Préstamos: cada préstamo, quién lo pidió, el docente responsable y su solicitud firmada.
- Mantenimiento: revisiones y reportes de daño de docentes y estudiantes.
- Documentos: folio y estado de firma de cada documento.
"""
import asyncio

import httpx
from fastapi import HTTPException

from services import clientes

ACCIONES = {"mantenimiento": "Envío a mantenimiento", "traslado": "Traslado", "responsable": "Cambio de docente responsable", "baja": "Baja del inventario"}
ROLES = {"administrador": "Jefe de laboratorio", "encargado": "Técnico de laboratorio", "docente": "Docente", "estudiante": "Estudiante"}
GRAVEDAD = {"leve": "leve", "moderado": "moderado", "grave": "grave"}
ESTADO_DANO = {"pendiente": "Pendiente", "en_mantenimiento": "En mantenimiento", "descartado": "Descartado", "resuelto": "Resuelto"}


def _lugar(s: dict) -> str:
    return f"{s.get('location') or '—'} · puesto {s['seat']}" if s.get("seat") else s.get("location") or "—"


def _documento(d: dict | None) -> dict | None:
    if not d:
        return None
    return {"id": d["id"], "folio": d["folio"], "title": d["title"], "status": d["status"], "verificationUrl": d["verificationUrl"]}


def _detalle_movimiento(m: dict, item: dict) -> str:
    antes, despues = item["before"], item["after"]
    if m["action"] == "traslado":
        cambio = f"De {_lugar(antes)} a {_lugar(despues)}"
    elif m["action"] == "responsable":
        cambio = f"De {(antes.get('responsible') or {}).get('name') or 'sin responsable'} a {(despues.get('responsible') or {}).get('name')}"
    else:
        cambio = f"Estaba en {_lugar(antes)}"
    return f"{cambio}. Motivo: {m['reason']}"


def componer(equipo: dict, movimientos: list, prestamos: list, reservas: list, revisiones: list, danos: list, documentos: list) -> dict:
    por_reserva = {r["id"]: r for r in reservas}
    doc_reserva = {d["reservationId"]: d for d in documentos if d.get("reservationId")}
    doc_movimiento = {d["movementId"]: d for d in documentos if d.get("movementId")}
    eventos = []

    ingreso = equipo.get("entryDate") or equipo.get("createdAt")
    if ingreso:
        eventos.append({"kind": "ingreso", "at": ingreso, "title": "Ingreso al inventario", "actor": None,
                        "detail": f"{equipo['category']} · {equipo['location']}", "document": None, "photoUrl": None})

    for m in movimientos:
        item = next((i for i in m["items"] if i["id"] == equipo["id"]), None)
        if item is None:
            continue
        actor = f"{m['actor']['name']} ({ROLES.get(m['actor']['role'], m['actor']['role'])})"
        eventos.append({"kind": m["action"], "at": m["at"], "title": ACCIONES[m["action"]], "actor": actor,
                        "detail": _detalle_movimiento(m, item), "document": _documento(doc_movimiento.get(m["id"])), "photoUrl": None})

    for p in prestamos:
        r = por_reserva.get(p["reservationId"], {})
        solicitante = r.get("requester", {}).get("name") or p.get("requesterName")
        docente = r.get("teacher", {}).get("name")
        detalle = f"Solicitud #{p['reservationId']}" + (f" · docente {docente}" if docente else "") + (f" · {r['purpose']}" if r.get("purpose") else "")
        eventos.append({"kind": "prestamo", "at": p["startedAt"], "title": "Préstamo", "actor": solicitante, "detail": detalle,
                        "document": _documento(doc_reserva.get(p["reservationId"])),
                        "photoUrl": f"/api/v1/loans/{p['reservationId']}/photos/inicio"})
        if p.get("returnedAt"):
            eventos.append({"kind": "devolucion", "at": p["returnedAt"], "title": "Devolución", "actor": solicitante,
                            "detail": f"Solicitud #{p['reservationId']}", "document": None,
                            "photoUrl": f"/api/v1/loans/{p['reservationId']}/photos/devolucion"})

    for v in revisiones:
        eventos.append({"kind": "revision", "at": v["reviewedAt"], "title": "Revisión de mantenimiento", "actor": v["reviewer"],
                        "detail": v["comments"], "document": None, "photoUrl": v.get("photoUrl")})

    for d in danos:
        detalle = d["description"]
        if d.get("resolutionNote"):
            detalle += f" · Observación: {d['resolutionNote']}"
        eventos.append({"kind": "dano", "at": d["createdAt"], "title": f"Reporte de daño ({GRAVEDAD[d['severity']]})",
                        "actor": f"{d['reporter']['name']} ({ROLES.get(d['reporter']['role'], d['reporter']['role'])})",
                        "detail": detalle, "status": ESTADO_DANO[d["status"]], "document": None, "photoUrl": d.get("photoUrl")})

    eventos.sort(key=lambda e: e["at"], reverse=True)
    return {
        "equipment": {k: equipo.get(k) for k in ("id", "code", "name", "category", "status", "location", "entryDate", "responsible", "seat")},
        "summary": {"loans": len(prestamos), "reviews": len(revisiones), "damageReports": len(danos),
                    "pendingDamageReports": sum(1 for d in danos if d["status"] == "pendiente"), "actions": len(movimientos),
                    "documents": len(documentos)},
        "events": eventos,
    }


async def historial(equipment_id: int) -> dict:
    async with httpx.AsyncClient(timeout=6) as cliente:
        equipos, movimientos, prestamos, revisiones, danos = await asyncio.gather(
            clientes.equipos(cliente, equipment_id), clientes.movimientos(cliente, equipment_id), clientes.prestamos(cliente, equipment_id),
            clientes.revisiones(cliente, equipment_id), clientes.danos(cliente, equipment_id))
        if not equipos:
            raise HTTPException(404, "El equipo no existe.")
        reservas_ids = sorted({p["reservationId"] for p in prestamos})
        reservas, documentos = await asyncio.gather(
            clientes.reservas(cliente, reservas_ids), clientes.documentos(cliente, reservas_ids, [m["id"] for m in movimientos]))
    return componer(equipos[0], movimientos, prestamos, reservas, revisiones, danos, documentos)
