import mongoose, { Schema } from 'mongoose'

export const ACCIONES = ['mantenimiento', 'traslado', 'responsable', 'baja'] as const
export type Accion = (typeof ACCIONES)[number]

export interface Situacion {
  status: string
  location: string
  labId: number | null
  seat: string | null
  responsible: { id: number; name: string } | null
}

export interface ItemMovimiento {
  id: number
  code: string
  name: string
  category: string
  before: Situacion
  after: Situacion
}

/**
 * Registro de una acción sobre uno o varios equipos (mantenimiento, traslado, cambio de
 * responsable o baja). Es la base del acta que se firma y del historial de cada equipo.
 */
const movimientoSchema = new Schema(
  {
    id: { type: Number, required: true, unique: true },
    action: { type: String, enum: ACCIONES, required: true },
    reason: { type: String, required: true },
    actor: { type: Schema.Types.Mixed, required: true },
    lab: { type: Schema.Types.Mixed, default: null },
    responsible: { type: Schema.Types.Mixed, default: null },
    items: { type: [Schema.Types.Mixed], required: true },
    equipmentIds: { type: [Number], index: true },
    at: { type: Date, default: () => new Date() },
  },
  { collection: 'movements', versionKey: false }
)

export interface MovimientoDoc {
  id: number
  action: Accion
  reason: string
  actor: { id: number; name: string; role: string }
  lab: { id: number; name: string } | null
  responsible: { id: number; name: string } | null
  items: ItemMovimiento[]
  equipmentIds: number[]
  at: Date
}

export const Movimiento = mongoose.model('Movimiento', movimientoSchema)

export const movimientoPublico = (m: MovimientoDoc) => ({
  id: m.id,
  action: m.action,
  reason: m.reason,
  actor: m.actor,
  lab: m.lab,
  responsible: m.responsible,
  items: m.items,
  at: new Date(m.at).toISOString().replace(/\.\d{3}Z$/, 'Z'),
})
