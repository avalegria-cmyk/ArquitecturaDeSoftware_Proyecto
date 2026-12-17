import { db } from "../config/database";

export type EstadoDano = "pendiente" | "en_mantenimiento" | "descartado" | "resuelto";

export interface ReporteDano {
  id: number;
  equipment_id: number;
  equipment_code: string;
  equipment_name: string;
  location: string;
  reporter_id: number;
  reporter_name: string;
  reporter_role: string;
  severity: "leve" | "moderado" | "grave";
  description: string;
  has_photo: number;
  status: EstadoDano;
  movement_id: number | null;
  review_id: number | null;
  resolution_note: string | null;
  resolved_by_name: string | null;
  resolved_at: string | null;
  created_at: string;
}

const COLUMNAS = `id, equipment_id, equipment_code, equipment_name, location, reporter_id, reporter_name, reporter_role, severity,
  description, photo IS NOT NULL AS has_photo, status, movement_id, review_id, resolution_note, resolved_by_name, resolved_at, created_at`;

export const Danos = {
  crear(d: Omit<ReporteDano, "id" | "has_photo" | "status" | "movement_id" | "review_id" | "resolution_note" | "resolved_by_name" | "resolved_at"> & { photo: Uint8Array | null }): number {
    const r = db
      .query(`INSERT INTO damage_reports (equipment_id, equipment_code, equipment_name, location, reporter_id, reporter_name, reporter_role,
              severity, description, photo, created_at)
              VALUES ($equipment_id, $equipment_code, $equipment_name, $location, $reporter_id, $reporter_name, $reporter_role,
              $severity, $description, $photo, $created_at)`)
      .run({
        $equipment_id: d.equipment_id, $equipment_code: d.equipment_code, $equipment_name: d.equipment_name, $location: d.location,
        $reporter_id: d.reporter_id, $reporter_name: d.reporter_name, $reporter_role: d.reporter_role, $severity: d.severity,
        $description: d.description, $photo: d.photo, $created_at: d.created_at,
      });
    return Number(r.lastInsertRowid);
  },
  uno(id: number): ReporteDano | null {
    return db.query(`SELECT ${COLUMNAS} FROM damage_reports WHERE id = ?`).get(id) as ReporteDano | null;
  },
  /** Filtros opcionales: equipo, quien reporta y estado. */
  lista(filtro: { equipmentId?: number; reporterId?: number; status?: string } = {}): ReporteDano[] {
    const condiciones: string[] = [];
    const valores: (number | string)[] = [];
    if (filtro.equipmentId) (condiciones.push("equipment_id = ?"), valores.push(filtro.equipmentId));
    if (filtro.reporterId) (condiciones.push("reporter_id = ?"), valores.push(filtro.reporterId));
    if (filtro.status) (condiciones.push("status = ?"), valores.push(filtro.status));
    const where = condiciones.length ? `WHERE ${condiciones.join(" AND ")}` : "";
    return db.query(`SELECT ${COLUMNAS} FROM damage_reports ${where} ORDER BY created_at DESC, id DESC`).all(...valores) as ReporteDano[];
  },
  pendienteDe(equipmentId: number, reporterId: number): boolean {
    return !!db.query("SELECT 1 FROM damage_reports WHERE equipment_id = ? AND reporter_id = ? AND status = 'pendiente'").get(equipmentId, reporterId);
  },
  /** Cambia el estado solo si sigue en el estado esperado (evita que dos personas lo atiendan a la vez). */
  atender(id: number, desde: EstadoDano, hacia: EstadoDano, datos: { note: string | null; by: string; movementId: number | null; at: string }): boolean {
    const r = db
      .query(`UPDATE damage_reports SET status = ?, resolution_note = ?, resolved_by_name = ?, movement_id = ?, resolved_at = ?
              WHERE id = ? AND status = ?`)
      .run(hacia, datos.note, datos.by, datos.movementId, datos.at, id, desde);
    return r.changes === 1;
  },
  /** Al registrar la revisión, los reportes que estaban en mantenimiento quedan resueltos. */
  resolverPorRevision(equipmentId: number, reviewId: number, by: string, at: string): number {
    return db
      .query(`UPDATE damage_reports SET status = 'resuelto', review_id = ?, resolved_by_name = ?, resolved_at = ?
              WHERE equipment_id = ? AND status = 'en_mantenimiento'`)
      .run(reviewId, by, at, equipmentId).changes;
  },
  foto(id: number): Uint8Array | null {
    const fila = db.query("SELECT photo FROM damage_reports WHERE id = ?").get(id) as { photo: Uint8Array | null } | null;
    return fila?.photo ?? null;
  },
};
