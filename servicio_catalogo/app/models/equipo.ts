import mongoose, { Schema } from 'mongoose'

export const ESTADOS = [
  'disponible',
  'prestado',
  'mantenimiento',
  'fuera_servicio',
  'deshabilitado',
] as const
export type Estado = (typeof ESTADOS)[number]

/**
 * Un documento por unidad física. El `id` numérico se conserva del monolito
 * porque los otros servicios (Reservas, Préstamos...) guardan ese número.
 */
const equipoSchema = new Schema(
  {
    id: { type: Number, required: true, unique: true },
    code: { type: String, required: true, unique: true },
    // Código de la etiqueta de la universidad y número de serie del fabricante.
    universityCode: { type: String, default: null },
    serialNumber: { type: String, default: null },
    name: { type: String, required: true },
    category: { type: String, required: true },
    status: { type: String, enum: ESTADOS, default: 'disponible' },
    location: { type: String, required: true },
    description: { type: String, required: true },
    // Fecha en que la unidad ingresó a la universidad: desde ahí se cuentan sus horas de uso y su vida útil.
    entryDate: { type: Date },
    // Docente a cargo de la unidad (se guarda id y nombre de Identidad).
    responsible: { type: new Schema({ id: Number, name: String }, { _id: false }), default: null },
    // Puesto en un laboratorio: fila y columna de la cuadrícula.
    labId: { type: Number, default: null },
    seat: { type: new Schema({ row: Number, column: Number }, { _id: false }), default: null },
    createdAt: { type: Date, default: () => new Date() },
  },
  { collection: 'equipment', versionKey: false }
)
// Un puesto solo puede tener un equipo.
equipoSchema.index(
  { 'labId': 1, 'seat.row': 1, 'seat.column': 1 },
  { unique: true, partialFilterExpression: { labId: { $type: 'number' } } }
)
// Cada código identifica a una sola unidad física; los equipos sin código no chocan entre sí.
for (const campo of ['universityCode', 'serialNumber'])
  equipoSchema.index(
    { [campo]: 1 },
    { unique: true, partialFilterExpression: { [campo]: { $type: 'string' } } }
  )

export interface EquipoDoc {
  id: number
  code: string
  universityCode?: string | null
  serialNumber?: string | null
  name: string
  category: string
  status: Estado
  location: string
  description: string
  entryDate?: Date | null
  responsible?: { id: number; name: string } | null
  labId?: number | null
  seat?: { row: number; column: number } | null
  createdAt?: Date
}

export const Equipo = mongoose.model('Equipo', equipoSchema)

const fechaIso = (fecha?: Date | null) =>
  fecha ? new Date(fecha).toISOString().slice(0, 10) : null

export const publico = (e: EquipoDoc) => ({
  id: e.id,
  code: e.code,
  universityCode: e.universityCode ?? null,
  serialNumber: e.serialNumber ?? null,
  name: e.name,
  category: e.category,
  status: e.status,
  location: e.location,
  description: e.description,
  // Equipos registrados antes de este campo: se toma la fecha en que se registraron.
  entryDate: fechaIso(e.entryDate ?? e.createdAt),
  responsible: e.responsible?.id ? { id: e.responsible.id, name: e.responsible.name } : null,
  labId: e.labId ?? null,
  seat: e.seat?.row ? { row: e.seat.row, column: e.seat.column } : null,
})
