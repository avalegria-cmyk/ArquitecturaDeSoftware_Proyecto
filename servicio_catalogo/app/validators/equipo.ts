import vine, { SimpleMessagesProvider } from '@vinejs/vine'
import { CATEGORIAS } from '#services/codigo_equipo'

const LIMITES = 'Completa los campos del equipo y respeta sus límites de longitud.'
// Categorías que siempre llevan código de la universidad y número de serie.
const CON_CODIGOS = ['Computadoras', 'Laptops']
const CODIGO_INVALIDO =
  'Los códigos admiten hasta 60 caracteres: letras, números, puntos, guiones y barras.'
const texto = (maximo: number) => vine.string().trim().minLength(1).maxLength(maximo)
// Fecha de ingreso a la universidad (AAAA-MM-DD), nunca posterior a hoy.
const ingreso = vine.date({ formats: ['YYYY-MM-DD'] }).beforeOrEqual('today')
// Se guardan en mayúsculas y sin espacios para que el mismo código no se repita escrito distinto.
const codigo = () =>
  vine
    .string()
    .trim()
    .maxLength(60)
    .regex(/^[A-Za-z0-9][A-Za-z0-9 ./-]*$/)
    .transform((valor) => valor.replace(/\s+/g, '').toUpperCase())
const fotos = vine.array(vine.string()).maxLength(5).optional()

const mensajes = new SimpleMessagesProvider({
  'required': LIMITES,
  'string': LIMITES,
  'minLength': LIMITES,
  'maxLength': LIMITES,
  'enum': 'Selecciona un estado válido.',
  'universityCode.required': 'Escribe el código de la universidad que está en la etiqueta.',
  'universityCode.regex': CODIGO_INVALIDO,
  'universityCode.maxLength': CODIGO_INVALIDO,
  'serialNumber.required': 'Escribe el número de serie del fabricante.',
  'serialNumber.regex': CODIGO_INVALIDO,
  'serialNumber.maxLength': CODIGO_INVALIDO,
  'category.enum': 'Selecciona una categoría de la lista.',
  'labId.required': 'Selecciona el laboratorio donde queda el equipo.',
  'labId.number': 'Selecciona un laboratorio válido.',
  'labId.min': 'Selecciona un laboratorio válido.',
  'seat.required': 'Selecciona el puesto del equipo en el laboratorio.',
  'seat.row.number': 'Selecciona un puesto válido.',
  'seat.row.min': 'Selecciona un puesto válido.',
  'seat.column.number': 'Selecciona un puesto válido.',
  'seat.column.min': 'Selecciona un puesto válido.',
  'responsibleId.required': 'Selecciona el responsable del equipo (jefe o técnico de laboratorio).',
  'responsibleId.number': 'Selecciona un responsable válido.',
  'responsibleId.min': 'Selecciona un responsable válido.',
  'entryDate.required': 'Indica la fecha de ingreso del equipo.',
  'entryDate.date': 'Indica una fecha de ingreso válida.',
  'entryDate.beforeOrEqual': 'La fecha de ingreso no puede ser posterior a hoy.',
  'number': 'Selecciona un valor válido para id.',
  'photos.array': 'Selecciona hasta 5 imágenes.',
  'photos.maxLength': 'Selecciona hasta 5 imágenes.',
  'photos.*.string': 'La imagen no es válida o supera el límite.',
  'removeImageIds.array': 'Imágenes a retirar no válidas.',
  'removeImageIds.maxLength': 'Imágenes a retirar no válidas.',
  'removeImageIds.*.number': 'Imagen no válida.',
  'removeImageIds.*.min': 'Imagen no válida.',
})

const puesto = vine.object({
  row: vine.number().withoutDecimals().min(1),
  column: vine.number().withoutDecimals().min(1),
})

/**
 * Alta: el código se genera solo y la ubicación es el laboratorio y puesto elegidos.
 * Un préstamo se registra desde su propio servicio.
 */
export const validarAlta = vine.create({
  name: texto(120),
  category: vine.enum(CATEGORIAS),
  status: vine.enum(['disponible', 'mantenimiento', 'fuera_servicio']),
  labId: vine.number().withoutDecimals().min(1),
  seat: puesto,
  description: texto(2000),
  entryDate: ingreso,
  responsibleId: vine.number().withoutDecimals().min(1),
  // En computadoras y laptops son obligatorios; otros equipos (cables, kits) pueden no tenerlos.
  universityCode: codigo().optional().requiredWhen('category', 'in', CON_CODIGOS),
  serialNumber: codigo().optional().requiredWhen('category', 'in', CON_CODIGOS),
  photos: fotos,
})
validarAlta.messagesProvider = mensajes

export const validarEdicion = vine.create({
  id: vine.number().withoutDecimals().min(1),
  name: texto(120),
  category: texto(60),
  status: vine.enum(['disponible', 'mantenimiento', 'fuera_servicio', 'prestado', 'deshabilitado']),
  location: texto(120),
  description: texto(2000),
  entryDate: ingreso.optional(),
  responsibleId: vine.number().withoutDecimals().min(1).optional(),
  // Si no llegan se conservan; con null se borran.
  universityCode: codigo().nullable().optional(),
  serialNumber: codigo().nullable().optional(),
  photos: fotos,
  removeImageIds: vine.array(vine.number().withoutDecimals().min(1)).maxLength(5).optional(),
})
validarEdicion.messagesProvider = mensajes

export const validarId = vine.create({ id: vine.number().withoutDecimals().min(1) })
validarId.messagesProvider = mensajes
