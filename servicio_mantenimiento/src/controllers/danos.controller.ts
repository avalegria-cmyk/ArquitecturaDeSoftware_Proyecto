import { Danos, type ReporteDano } from "../models/dano.model";
import { Catalogo } from "../services/clientes";
import { publicar } from "../services/eventos";
import { HttpError, invalido, prohibido } from "../services/errores";
import { decodificar, prepararFoto } from "../services/foto";
import type { Usuario } from "./mantenimiento.controller";

const SEVERIDADES = ["leve", "moderado", "grave"] as const;
const gestiona = (u: Usuario) => u.role === "administrador" || u.role === "encargado";
const iso = (fecha: Date) => fecha.toISOString().replace(/\.\d{3}Z$/, "Z");
const conflicto = (m: string) => new HttpError(409, m);

export function publico(r: ReporteDano) {
  return {
    id: r.id,
    equipment: { id: r.equipment_id, code: r.equipment_code, name: r.equipment_name, location: r.location },
    reporter: { id: r.reporter_id, name: r.reporter_name, role: r.reporter_role },
    severity: r.severity, description: r.description, status: r.status,
    photoUrl: r.has_photo ? `/api/v1/maintenance/damage-reports/${r.id}/photo` : null,
    movementId: r.movement_id, reviewId: r.review_id, resolutionNote: r.resolution_note,
    resolvedBy: r.resolved_by_name, resolvedAt: r.resolved_at, createdAt: r.created_at,
  };
}

/** Valida el reporte que envía un docente, estudiante o el personal del laboratorio. */
export function validarReporte(datos: any): { equipmentId: number; severity: (typeof SEVERIDADES)[number]; description: string; photo: string | null } {
  const equipmentId = datos?.equipmentId;
  if (!Number.isInteger(equipmentId) || equipmentId < 1) throw invalido("Selecciona el equipo dañado.");
  if (!SEVERIDADES.includes(datos?.severity)) throw invalido("Indica la gravedad: leve, moderado o grave.");
  const description = typeof datos?.description === "string" ? datos.description.trim() : "";
  if (description.length < 10 || description.length > 1000) throw invalido("Describe el daño (entre 10 y 1000 caracteres).");
  const photo = datos?.photo === undefined || datos?.photo === null || datos?.photo === "" ? null : datos.photo;
  if (photo !== null && typeof photo !== "string") throw invalido("La foto no es válida o supera 4 MB.");
  return { equipmentId, severity: datos.severity, description, photo };
}

/** POST /api/v1/maintenance/damage-reports: cualquier usuario reporta un equipo dañado. */
export async function reportar(usuario: Usuario, datos: unknown) {
  const reporte = validarReporte(datos);
  const foto = reporte.photo ? prepararFoto(decodificar(reporte.photo, "La foto no es válida o supera 4 MB.")) : null;
  const equipo = await Catalogo.equipo(reporte.equipmentId);
  if (equipo.status === "deshabilitado") throw conflicto("Ese equipo ya está dado de baja.");
  if (Danos.pendienteDe(equipo.id, usuario.id))
    throw conflicto("Ya reportaste este equipo y el reporte sigue pendiente. El técnico de laboratorio lo revisará.");
  const id = Danos.crear({
    equipment_id: equipo.id, equipment_code: equipo.code, equipment_name: equipo.name, location: equipo.location,
    reporter_id: usuario.id, reporter_name: usuario.name, reporter_role: usuario.role, severity: reporte.severity,
    description: reporte.description, photo: foto, created_at: iso(new Date()),
  });
  publicar(`maintenance.damage.reported:${id}:${equipo.id}`, usuario.id);
  return { report: publico(Danos.uno(id)!) };
}

/** GET /api/v1/maintenance/damage-reports: el personal ve todos; los demás, solo los suyos. */
export function listar(usuario: Usuario, filtro: { status?: string; equipmentId?: number }) {
  const status = filtro.status && ["pendiente", "en_mantenimiento", "descartado", "resuelto"].includes(filtro.status) ? filtro.status : undefined;
  const reportes = Danos.lista({ status, equipmentId: filtro.equipmentId, reporterId: gestiona(usuario) ? undefined : usuario.id });
  return { reports: reportes.map(publico) };
}

/**
 * PATCH /api/v1/maintenance/damage-reports/:id
 * - {status: "en_mantenimiento", movementId}: el equipo ya se envió a mantenimiento (acción en lote con su acta).
 * - {status: "descartado", note}: no hay daño que atender.
 */
export async function atender(usuario: Usuario, id: number, datos: any) {
  if (!gestiona(usuario)) throw prohibido("Solo el jefe y el técnico de laboratorio atienden los reportes de daño.");
  const reporte = Danos.uno(id);
  if (!reporte) throw new HttpError(404, "El reporte no existe.");
  if (reporte.status !== "pendiente") throw conflicto("Este reporte ya fue atendido.");
  const note = typeof datos?.note === "string" ? datos.note.trim() : "";
  if (note.length > 500) throw invalido("La observación admite hasta 500 caracteres.");
  let movementId: number | null = null;
  if (datos?.status === "en_mantenimiento") {
    const equipo = await Catalogo.equipo(reporte.equipment_id);
    if (equipo.status !== "mantenimiento") throw conflicto("Primero envía el equipo a mantenimiento.");
    if (datos?.movementId !== undefined && datos?.movementId !== null) {
      if (!Number.isInteger(datos.movementId) || datos.movementId < 1) throw invalido("La acción indicada no es válida.");
      movementId = datos.movementId;
    }
  } else if (datos?.status === "descartado") {
    if (note.length < 5) throw invalido("Explica por qué se descarta el reporte (mínimo 5 caracteres).");
  } else {
    throw invalido("Indica si el equipo pasa a mantenimiento o si el reporte se descarta.");
  }
  if (!Danos.atender(id, "pendiente", datos.status, { note: note || null, by: usuario.name, movementId, at: iso(new Date()) }))
    throw conflicto("Este reporte ya fue atendido.");
  publicar(`maintenance.damage.${datos.status}:${id}:${reporte.equipment_id}`, usuario.id);
  return { report: publico(Danos.uno(id)!) };
}

/** Foto del reporte: la ve el personal del laboratorio o quien la envió. */
export function foto(usuario: Usuario, id: number) {
  const reporte = Danos.uno(id);
  if (!reporte || (!gestiona(usuario) && reporte.reporter_id !== usuario.id)) throw new HttpError(404, "La foto no existe.");
  return Danos.foto(id) ?? (() => { throw new HttpError(404, "La foto no existe."); })();
}

/** GET /internal/damage-reports?equipmentId= (Reportes: historial del equipo) */
export function internos(equipmentId?: number) {
  return { reports: Danos.lista({ equipmentId }).map(publico) };
}
