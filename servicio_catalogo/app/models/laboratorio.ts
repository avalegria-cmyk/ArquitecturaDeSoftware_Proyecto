import mongoose, { Schema } from 'mongoose'
import { conflicto } from '#exceptions/errores'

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
    // Foto vigente en lab_images; null si el laboratorio no tiene foto.
    photoId: { type: Number, default: null },
    // Un laboratorio deshabilitado se conserva, pero no recibe equipos.
    active: { type: Boolean, default: true },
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
  photoId?: number | null
  active?: boolean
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
  // Los laboratorios creados antes de este campo están habilitados.
  active: l.active !== false,
  // La versión cambia con cada foto, así el navegador no muestra la anterior.
  photo: l.photoId ? `/api/v1/labs/${l.id}/photo?v=${l.photoId}` : null,
})

/** Un laboratorio deshabilitado no recibe equipos: ni nuevos, ni colocados, ni trasladados. */
export function exigirHabilitado(l: Pick<LaboratorioDoc, 'name' | 'active'>) {
  if (l.active === false)
    throw conflicto(`${l.name} está deshabilitado. Habilítalo para poner equipos.`)
}
