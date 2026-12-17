import mongoose, { Schema } from 'mongoose'

/**
 * Localidad donde están los equipos (Laboratorio 1, Laboratorio 6, Hublab...).
 * Su distribución es una cuadrícula de filas y columnas, como las butacas de un cine.
 */
const laboratorioSchema = new Schema(
  {
    id: { type: Number, required: true, unique: true },
    name: { type: String, required: true },
    // Nombre en minúsculas para impedir dos laboratorios con el mismo nombre.
    key: { type: String, required: true, unique: true },
    building: { type: String, default: '' },
    rows: { type: Number, required: true },
    columns: { type: Number, required: true },
    description: { type: String, default: '' },
    createdAt: { type: Date, default: () => new Date() },
  },
  { collection: 'labs', versionKey: false }
)

export interface LaboratorioDoc {
  id: number
  name: string
  key: string
  building: string
  rows: number
  columns: number
  description: string
  createdAt?: Date
}

export const Laboratorio = mongoose.model('Laboratorio', laboratorioSchema)

export const claveLaboratorio = (nombre: string) =>
  nombre.trim().replace(/\s+/g, ' ').toLocaleLowerCase('es')

export const laboratorioPublico = (l: LaboratorioDoc) => ({
  id: l.id,
  name: l.name,
  building: l.building,
  rows: l.rows,
  columns: l.columns,
  description: l.description,
})
