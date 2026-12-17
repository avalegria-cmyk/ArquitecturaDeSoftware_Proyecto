import vine, { SimpleMessagesProvider } from '@vinejs/vine'
import { ACCIONES } from '#models/movimiento'
import { MAX_EQUIPOS } from '#services/acciones'

export const validarAccion = vine.create({
  action: vine.enum(ACCIONES),
  equipmentIds: vine
    .array(vine.number().withoutDecimals().min(1))
    .minLength(1)
    .maxLength(MAX_EQUIPOS)
    .distinct(),
  reason: vine.string().trim().minLength(5).maxLength(500),
  labId: vine.number().withoutDecimals().min(1).optional(),
  responsibleId: vine.number().withoutDecimals().min(1).optional(),
})
validarAccion.messagesProvider = new SimpleMessagesProvider({
  'action.enum': 'Selecciona una acción válida.',
  'action.required': 'Selecciona una acción válida.',
  'equipmentIds.required': 'Selecciona al menos un equipo.',
  'equipmentIds.minLength': 'Selecciona al menos un equipo.',
  'equipmentIds.maxLength': `Selecciona hasta ${MAX_EQUIPOS} equipos por acta.`,
  'equipmentIds.distinct': 'Hay equipos repetidos en la selección.',
  'equipmentIds.*.number': 'Selección de equipos no válida.',
  'equipmentIds.*.min': 'Selección de equipos no válida.',
  'reason.required': 'Escribe el motivo (mínimo 5 caracteres).',
  'reason.minLength': 'Escribe el motivo (mínimo 5 caracteres).',
  'reason.maxLength': 'El motivo admite hasta 500 caracteres.',
  'labId.number': 'Selecciona el laboratorio de destino.',
  'responsibleId.number': 'Selecciona el nuevo docente responsable.',
})
