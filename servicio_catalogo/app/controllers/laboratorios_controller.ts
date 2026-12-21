import type { HttpContext } from '@adonisjs/core/http'
import { Equipo, publico, type EquipoDoc } from '#models/equipo'
import {
  Laboratorio,
  claveLaboratorio,
  exigirHabilitado,
  laboratorioPublico,
  type LaboratorioDoc,
} from '#models/laboratorio'
import { FotoLaboratorio } from '#models/foto_laboratorio'
import { siguiente } from '#models/contador'
import { conflicto, noEncontrado, prohibido } from '#exceptions/errores'
import { puedeGestionarEquipos, type Usuario } from '#middleware/usuario_middleware'
import {
  nombrePuesto,
  validarPuesto as dentroDelLaboratorio,
  validarTamano,
} from '#services/puestos'
import { decodificar, prepararFoto } from '#services/foto'
import { publicar } from '#services/eventos'
import {
  validarEstadoLaboratorio,
  validarLaboratorio,
  validarPuesto,
} from '#validators/laboratorio'

function autorizar(usuario: Usuario) {
  if (!puedeGestionarEquipos(usuario))
    throw prohibido('Solo el jefe y el técnico de laboratorio pueden organizar los laboratorios.')
}

async function buscar(id: number) {
  const laboratorio = await Laboratorio.findOne({ id }).lean<LaboratorioDoc>()
  if (!laboratorio) throw noEncontrado('El laboratorio no existe.')
  return laboratorio
}

function leerFoto(base64: string | undefined) {
  if (!base64) return null
  return prepararFoto(decodificar(base64, 'La foto del laboratorio no es válida.')).bytes
}

async function guardarFoto(labId: number, content: Buffer) {
  const id = await siguiente('labImage')
  await FotoLaboratorio.create({ id, labId, content })
  return id
}

const esDuplicado = (error: unknown) => (error as { code?: number }).code === 11000

/** Cuántos equipos hay en cada estado (para las tarjetas). */
function resumen(equipos: Pick<EquipoDoc, 'status'>[]) {
  const porEstado: Record<string, number> = {}
  for (const e of equipos) porEstado[e.status] = (porEstado[e.status] ?? 0) + 1
  return { total: equipos.length, byStatus: porEstado }
}

export default class LaboratoriosController {
  /** GET /api/v1/labs: tarjetas con el resumen de cada laboratorio. */
  async index() {
    const [laboratorios, equipos] = await Promise.all([
      Laboratorio.find().sort({ name: 1 }).lean<LaboratorioDoc[]>(),
      Equipo.find({ labId: { $ne: null } }, { labId: 1, status: 1 }).lean<EquipoDoc[]>(),
    ])
    return {
      labs: laboratorios.map((l) => {
        const propios = equipos.filter((e) => e.labId === l.id)
        return { ...laboratorioPublico(l), seats: l.rows * l.columns, equipment: resumen(propios) }
      }),
    }
  }

  /** GET /api/v1/labs/:id: la cuadrícula con el equipo de cada puesto y los equipos sin puesto. */
  async show({ params }: HttpContext) {
    const laboratorio = await buscar(Number(params.id))
    const [ubicados, sinPuesto] = await Promise.all([
      Equipo.find({ labId: laboratorio.id })
        .sort({ 'seat.row': 1, 'seat.column': 1 })
        .lean<EquipoDoc[]>(),
      Equipo.find({ labId: null, status: { $ne: 'deshabilitado' } })
        .sort({ code: 1 })
        .lean<EquipoDoc[]>(),
    ])
    return {
      lab: { ...laboratorioPublico(laboratorio), seats: laboratorio.rows * laboratorio.columns },
      equipment: ubicados.map((e) => ({ ...publico(e), seatName: nombrePuesto(e.seat!) })),
      unassigned: sinPuesto.map(publico),
    }
  }

  /** POST /api/v1/labs */
  async store({ request, response, usuario }: HttpContext) {
    autorizar(usuario)
    const datos = await request.validateUsing(validarLaboratorio)
    const foto = leerFoto(datos.photo)
    const id = await siguiente('lab')
    const photoId = foto ? await guardarFoto(id, foto) : null
    try {
      const laboratorio = await Laboratorio.create({
        id,
        name: datos.name,
        key: claveLaboratorio(datos.name),
        building: datos.building ?? '',
        description: datos.description ?? '',
        rows: datos.rows,
        columns: datos.columns,
        photoId,
      })
      publicar(`lab.created:${laboratorio.id}`, usuario.id)
      return response.status(201).send({ lab: laboratorioPublico(laboratorio.toObject()) })
    } catch (error) {
      // Sin transacción en MongoDB standalone: si no se creó, su foto tampoco queda.
      if (photoId) await FotoLaboratorio.deleteOne({ id: photoId })
      if (esDuplicado(error)) throw conflicto('Ya existe un laboratorio con ese nombre.')
      throw error
    }
  }

  /** PUT /api/v1/labs/:id: datos y tamaño (sin dejar equipos fuera de la cuadrícula). */
  async update({ params, request, usuario }: HttpContext) {
    autorizar(usuario)
    const actual = await buscar(Number(params.id))
    const datos = await request.validateUsing(validarLaboratorio)
    const ocupados = await Equipo.find({ labId: actual.id }, { seat: 1 }).lean<EquipoDoc[]>()
    validarTamano(
      ocupados.map((e) => e.seat!),
      datos.rows,
      datos.columns
    )
    const foto = leerFoto(datos.photo)
    const nueva = foto ? await guardarFoto(actual.id, foto) : null
    const photoId = nueva ?? (datos.removePhoto ? null : (actual.photoId ?? null))
    try {
      await Laboratorio.updateOne(
        { id: actual.id },
        {
          $set: {
            name: datos.name,
            key: claveLaboratorio(datos.name),
            building: datos.building ?? '',
            description: datos.description ?? '',
            rows: datos.rows,
            columns: datos.columns,
            photoId,
          },
        }
      )
    } catch (error) {
      if (nueva) await FotoLaboratorio.deleteOne({ id: nueva })
      if (esDuplicado(error)) throw conflicto('Ya existe un laboratorio con ese nombre.')
      throw error
    }
    // Solo se conserva la foto vigente.
    await FotoLaboratorio.deleteMany({ labId: actual.id, id: { $ne: photoId } })
    // La ubicación de sus equipos sigue al nombre del laboratorio.
    if (datos.name !== actual.name) {
      await Equipo.updateMany({ labId: actual.id }, { $set: { location: datos.name } })
    }
    publicar(`lab.updated:${actual.id}`, usuario.id)
    return { message: 'Laboratorio actualizado.' }
  }

  /** PATCH /api/v1/labs/:id: habilita el laboratorio o lo deshabilita (solo si está vacío). */
  async setActive({ params, request, usuario }: HttpContext) {
    autorizar(usuario)
    const laboratorio = await buscar(Number(params.id))
    const { active } = await request.validateUsing(validarEstadoLaboratorio)
    const conEquipos = () => Equipo.exists({ labId: laboratorio.id })
    const ocupado = () =>
      conflicto('El laboratorio todavía tiene equipos. Muévelos antes de deshabilitarlo.')
    if (!active && (await conEquipos())) throw ocupado()
    await Laboratorio.updateOne({ id: laboratorio.id }, { $set: { active } })
    // Si alguien colocó un equipo justo mientras se deshabilitaba, se deshace el cambio.
    if (!active && (await conEquipos())) {
      await Laboratorio.updateOne({ id: laboratorio.id }, { $set: { active: true } })
      throw ocupado()
    }
    if ((laboratorio.active !== false) !== active)
      publicar(`lab.${active ? 'enabled' : 'disabled'}:${laboratorio.id}`, usuario.id)
    return { message: active ? 'Laboratorio habilitado.' : 'Laboratorio deshabilitado.' }
  }

  /** DELETE /api/v1/labs/:id: solo si ya no tiene equipos. */
  async destroy({ params, usuario }: HttpContext) {
    autorizar(usuario)
    const laboratorio = await buscar(Number(params.id))
    if (await Equipo.exists({ labId: laboratorio.id })) {
      throw conflicto('El laboratorio todavía tiene equipos. Muévelos antes de eliminarlo.')
    }
    await Laboratorio.deleteOne({ id: laboratorio.id })
    await FotoLaboratorio.deleteMany({ labId: laboratorio.id })
    publicar(`lab.deleted:${laboratorio.id}`, usuario.id)
    return { message: 'Laboratorio eliminado.' }
  }

  /** GET /api/v1/labs/:id/photo: la foto vigente del laboratorio. */
  async photo({ params, response }: HttpContext) {
    const laboratorio = await buscar(Number(params.id))
    const foto = laboratorio.photoId
      ? await FotoLaboratorio.findOne({ id: laboratorio.photoId }).lean<{
          content: { buffer: Uint8Array } | Buffer
        }>()
      : null
    if (!foto) throw noEncontrado('El laboratorio no tiene foto.')
    const contenido = Buffer.isBuffer(foto.content)
      ? foto.content
      : Buffer.from(foto.content.buffer)
    response.header('Content-Type', 'image/jpeg')
    response.header('Cache-Control', 'private, no-store')
    response.header('X-Content-Type-Options', 'nosniff')
    return response.send(contenido)
  }

  /** PUT /api/v1/labs/:id/seats: coloca un equipo en un puesto libre (o lo cambia de puesto). */
  async place({ params, request, usuario }: HttpContext) {
    autorizar(usuario)
    const laboratorio = await buscar(Number(params.id))
    exigirHabilitado(laboratorio)
    const datos = await request.validateUsing(validarPuesto)
    dentroDelLaboratorio(datos, laboratorio.rows, laboratorio.columns)
    const equipo = await Equipo.findOne({ id: datos.equipmentId }).lean<EquipoDoc>()
    if (!equipo) throw noEncontrado('El equipo no existe.')
    if (equipo.status === 'deshabilitado') {
      throw conflicto('Un equipo dado de baja no se puede colocar en un laboratorio.')
    }
    const puesto = { row: datos.row, column: datos.column }
    try {
      await Equipo.updateOne(
        { id: equipo.id },
        { $set: { labId: laboratorio.id, seat: puesto, location: laboratorio.name } }
      )
    } catch (error) {
      if (esDuplicado(error)) throw conflicto(`El puesto ${nombrePuesto(puesto)} ya está ocupado.`)
      throw error
    }
    publicar(`equipment.placed:${equipo.id}:${laboratorio.id}`, usuario.id)
    return { message: `${equipo.code} quedó en el puesto ${nombrePuesto(puesto)}.` }
  }

  /** DELETE /api/v1/labs/:id/seats/:equipmentId: libera el puesto (el equipo queda sin laboratorio). */
  async unplace({ params, usuario }: HttpContext) {
    autorizar(usuario)
    const laboratorio = await buscar(Number(params.id))
    const cambio = await Equipo.updateOne(
      { id: Number(params.equipmentId), labId: laboratorio.id },
      { $set: { labId: null, seat: null } }
    )
    if (cambio.matchedCount === 0) throw noEncontrado('Ese equipo no está en este laboratorio.')
    publicar(`equipment.unplaced:${params.equipmentId}:${laboratorio.id}`, usuario.id)
    return { message: 'Puesto liberado.' }
  }
}
