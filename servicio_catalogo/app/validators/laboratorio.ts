import vine, { SimpleMessagesProvider } from '@vinejs/vine'
import { MAX_COLUMNAS, MAX_FILAS } from '#services/puestos'

const mensajes = new SimpleMessagesProvider({
  'name.required': 'Escribe el nombre del laboratorio.',
  'name.minLength': 'Escribe el nombre del laboratorio.',
  'name.maxLength': 'El nombre admite hasta 80 caracteres.',
  'building.maxLength': 'La ubicación admite hasta 120 caracteres.',
  'description.maxLength': 'La descripción admite hasta 500 caracteres.',
  'rows.required': `Indica cuántas filas tiene (1 a ${MAX_FILAS}).`,
  'rows.number': `Indica cuántas filas tiene (1 a ${MAX_FILAS}).`,
  'rows.min': `Indica cuántas filas tiene (1 a ${MAX_FILAS}).`,
  'rows.max': `Indica cuántas filas tiene (1 a ${MAX_FILAS}).`,
  'columns.required': `Indica cuántas columnas tiene (1 a ${MAX_COLUMNAS}).`,
  'columns.number': `Indica cuántas columnas tiene (1 a ${MAX_COLUMNAS}).`,
  'columns.min': `Indica cuántas columnas tiene (1 a ${MAX_COLUMNAS}).`,
  'columns.max': `Indica cuántas columnas tiene (1 a ${MAX_COLUMNAS}).`,
  'photo.string': 'La foto del laboratorio no es válida.',
  'active.required': 'Indica si el laboratorio queda habilitado.',
  'active.boolean': 'Indica si el laboratorio queda habilitado.',
  'removePhoto.boolean': 'Indica si se quita la foto del laboratorio.',
  'equipmentId.required': 'Selecciona un equipo.',
  'equipmentId.number': 'Selecciona un equipo válido.',
  'row.number': 'Selecciona un puesto válido.',
  'column.number': 'Selecciona un puesto válido.',
  'row.min': 'Selecciona un puesto válido.',
  'column.min': 'Selecciona un puesto válido.',
})

export const validarLaboratorio = vine.create({
  name: vine.string().trim().minLength(1).maxLength(80),
  building: vine.string().trim().maxLength(120).optional(),
  description: vine.string().trim().maxLength(500).optional(),
  rows: vine.number().withoutDecimals().min(1).max(MAX_FILAS),
  columns: vine.number().withoutDecimals().min(1).max(MAX_COLUMNAS),
  // JPEG en base64. Al editar, si no llega se conserva la foto actual.
  photo: vine.string().optional(),
  removePhoto: vine.boolean().optional(),
})
validarLaboratorio.messagesProvider = mensajes

export const validarPuesto = vine.create({
  equipmentId: vine.number().withoutDecimals().min(1),
  row: vine.number().withoutDecimals().min(1),
  column: vine.number().withoutDecimals().min(1),
})
validarPuesto.messagesProvider = mensajes

export const validarEstadoLaboratorio = vine.create({ active: vine.boolean({ strict: true }) })
validarEstadoLaboratorio.messagesProvider = mensajes
