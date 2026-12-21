import type { HttpContext } from '@adonisjs/core/http'
import { Equipo, publico, type EquipoDoc, type Estado } from '#models/equipo'
import { Imagen } from '#models/imagen'
import { siguiente } from '#models/contador'
import { conflicto, invalido, noEncontrado, prohibido } from '#exceptions/errores'
import { puedeGestionarEquipos, type Usuario } from '#middleware/usuario_middleware'
import { CATEGORIAS, siguienteCodigo } from '#services/codigo_equipo'
import { codigoDuplicado, validarCodigos } from '#services/codigos_unicos'
import { decodificar, prepararFoto } from '#services/foto'
import { estadoDeshabilitado, siguienteEstado } from '#services/estado_equipo'
import { publicar } from '#services/eventos'
import { responsableDelEquipo, responsables } from '#services/responsables'
import { nombrePuesto, validarPuesto } from '#services/puestos'
import { Laboratorio, exigirHabilitado, type LaboratorioDoc } from '#models/laboratorio'
import { validarAlta, validarEdicion, validarId } from '#validators/equipo'

const imagenUrl = (id: number) => ({ id, url: `/api/v1/equipment-images/${id}` })

function autorizar(usuario: Usuario, mensaje: string) {
  if (!puedeGestionarEquipos(usuario)) throw prohibido(mensaje)
}

function fotos(base64: string[] | undefined) {
  return (base64 ?? []).map((foto) =>
    prepararFoto(decodificar(foto, 'La imagen no es válida o supera el límite.'))
  )
}

async function guardarFotos(equipmentId: number, lista: { bytes: Buffer }[]) {
  for (const foto of lista) {
    await Imagen.create({ id: await siguiente('image'), equipmentId, content: foto.bytes })
  }
}

export default class EquiposController {
  /** GET /api/v1/equipment: catálogo completo con las URL de sus imágenes. */
  async index() {
    const [equipos, imagenes] = await Promise.all([
      Equipo.find().sort({ code: 1 }).lean<EquipoDoc[]>(),
      Imagen.find({}, { id: 1, equipmentId: 1 })
        .sort({ id: 1 })
        .lean<{ id: number; equipmentId: number }[]>(),
    ])
    const porEquipo = new Map<number, ReturnType<typeof imagenUrl>[]>()
    for (const imagen of imagenes) {
      porEquipo.set(imagen.equipmentId, [
        ...(porEquipo.get(imagen.equipmentId) ?? []),
        imagenUrl(imagen.id),
      ])
    }
    return { equipment: equipos.map((e) => ({ ...publico(e), images: porEquipo.get(e.id) ?? [] })) }
  }

  /** GET /api/v1/equipment/:id */
  async show({ params }: HttpContext) {
    const equipo = await Equipo.findOne({ id: Number(params.id) }).lean<EquipoDoc>()
    if (!equipo) throw noEncontrado('El equipo no existe.')
    const imagenes = await Imagen.find({ equipmentId: equipo.id }, { id: 1 })
      .sort({ id: 1 })
      .lean<{ id: number }[]>()
    return { equipment: { ...publico(equipo), images: imagenes.map((i) => imagenUrl(i.id)) } }
  }

  /** POST /api/v1/equipment: alta de una unidad con hasta 5 imágenes. */
  async store({ request, response, usuario }: HttpContext) {
    autorizar(usuario, 'Solo el administrador y el encargado pueden agregar equipos.')
    const datos = await request.validateUsing(validarAlta)
    const preparadas = fotos(datos.photos)
    const laboratorio = await Laboratorio.findOne({ id: datos.labId }).lean<LaboratorioDoc>()
    if (!laboratorio) throw invalido('Selecciona un laboratorio válido.')
    exigirHabilitado(laboratorio)
    validarPuesto(datos.seat, laboratorio.rows, laboratorio.columns)
    const puesto = { row: datos.seat.row, column: datos.seat.column }
    if (await Equipo.exists({ labId: laboratorio.id, seat: puesto }))
      throw conflicto(`El puesto ${nombrePuesto(puesto)} ya está ocupado. Elige otro.`)
    await validarCodigos(datos)
    const responsable = await responsableDelEquipo(datos.responsibleId)
    let equipo
    try {
      equipo = await Equipo.create({
        id: await siguiente('equipment'),
        code: await siguienteCodigo(datos.category),
        universityCode: datos.universityCode ?? null,
        serialNumber: datos.serialNumber ?? null,
        name: datos.name,
        category: datos.category,
        status: datos.status,
        location: laboratorio.name,
        labId: laboratorio.id,
        seat: puesto,
        description: datos.description,
        entryDate: datos.entryDate,
        responsible: responsable,
      })
    } catch (error) {
      const duplicado = codigoDuplicado(error)
      if (duplicado) throw duplicado
      // Dos registros al mismo tiempo en el mismo puesto: lo frena el índice único.
      if ((error as { code?: number }).code === 11000)
        throw conflicto(`El puesto ${nombrePuesto(puesto)} ya está ocupado. Elige otro.`)
      throw error
    }
    try {
      await guardarFotos(equipo.id, preparadas)
    } catch (error) {
      // Compensación: sin transacción en MongoDB standalone, se deshace el alta.
      await Imagen.deleteMany({ equipmentId: equipo.id })
      await Equipo.deleteOne({ id: equipo.id })
      throw error
    }
    publicar(`equipment.created:${equipo.id}`, usuario.id)
    return response
      .status(201)
      .send({ equipment: { ...publico(equipo.toObject() as EquipoDoc), images: [] } })
  }

  /** PUT /api/v1/equipment/:id: datos, estado e imágenes. */
  async update({ request, params, usuario }: HttpContext) {
    autorizar(usuario, 'Solo administrador y encargado pueden modificar o deshabilitar equipos.')
    const datos = await validarEdicion.validate({ ...request.body(), id: Number(params.id) })
    const preparadas = fotos(datos.photos)
    const actual = await Equipo.findOne({ id: datos.id }).lean<EquipoDoc>()
    if (!actual) throw noEncontrado('El equipo no existe.')
    const estado = siguienteEstado(actual.status, datos.status as Estado)
    const quitar = datos.removeImageIds ?? []
    const restantes = await Imagen.countDocuments({ equipmentId: actual.id, id: { $nin: quitar } })
    if (restantes + preparadas.length > 5) {
      throw invalido(
        'Puedes guardar hasta 5 imágenes por equipo. Retira alguna imagen antes de agregar más.'
      )
    }
    const mismaCategoria =
      actual.category.trim().toLocaleLowerCase('es') ===
      datos.category.trim().toLocaleLowerCase('es')
    if (!mismaCategoria && !(CATEGORIAS as readonly string[]).includes(datos.category))
      throw invalido('Selecciona una categoría de la lista.')
    const code = mismaCategoria ? actual.code : await siguienteCodigo(datos.category)
    const responsable = datos.responsibleId ? await responsableDelEquipo(datos.responsibleId) : null
    const cambioResponsable = responsable && responsable.id !== actual.responsible?.id
    await validarCodigos(datos, actual.id)
    // Control de concurrencia optimista: solo se guarda si nadie cambió el estado entretanto.
    const cambio = await Equipo.updateOne(
      { id: actual.id, status: actual.status },
      {
        $set: {
          code,
          name: datos.name,
          category: datos.category,
          status: estado,
          // Si la unidad está en un laboratorio, su ubicación es la del laboratorio.
          location: actual.labId ? actual.location : datos.location,
          description: datos.description,
          ...(datos.universityCode !== undefined ? { universityCode: datos.universityCode } : {}),
          ...(datos.serialNumber !== undefined ? { serialNumber: datos.serialNumber } : {}),
          ...(datos.entryDate ? { entryDate: datos.entryDate } : {}),
          ...(responsable ? { responsible: responsable } : {}),
        },
      }
    ).catch((error) => {
      throw codigoDuplicado(error) ?? error
    })
    if (cambio.matchedCount === 0)
      throw conflicto(
        'La unidad cambió mientras la editabas. Actualiza el catálogo y vuelve a intentarlo.'
      )
    if (quitar.length) await Imagen.deleteMany({ equipmentId: actual.id, id: { $in: quitar } })
    await guardarFotos(actual.id, preparadas)
    publicar(`equipment.updated:${actual.id}`, usuario.id)
    if (cambioResponsable)
      publicar(`equipment.responsible:${actual.id}:${responsable.id}`, usuario.id)
    return { message: 'Equipo modificado.' }
  }

  /** DELETE /api/v1/equipment/:id: baja lógica; el historial se conserva. */
  async disable({ params, usuario }: HttpContext) {
    autorizar(usuario, 'Solo administrador y encargado pueden modificar o deshabilitar equipos.')
    const { id } = await validarId.validate({ id: Number(params.id) })
    const actual = await Equipo.findOne({ id }).lean<EquipoDoc>()
    if (!actual) throw noEncontrado('El equipo no existe.')
    const estado = estadoDeshabilitado(actual.status)
    if (estado !== actual.status) {
      const cambio = await Equipo.updateOne(
        { id, status: actual.status },
        { $set: { status: estado } }
      )
      if (cambio.matchedCount === 0)
        throw conflicto(
          'La unidad cambió mientras la editabas. Actualiza el catálogo y vuelve a intentarlo.'
        )
      publicar(`equipment.disabled:${id}`, usuario.id)
    }
    return { message: 'Equipo deshabilitado. Su historial se conserva.' }
  }

  /** GET /api/v1/equipment/responsibles: jefes y técnicos que pueden quedar a cargo de un equipo. */
  async responsibles({ usuario }: HttpContext) {
    autorizar(usuario, 'Solo el jefe y el técnico de laboratorio pueden asignar responsables.')
    return { responsibles: await responsables() }
  }

  /** GET /api/v1/equipment/categories: categorías que se pueden elegir al registrar un equipo. */
  async categories() {
    return { categories: CATEGORIAS }
  }

  /** GET /api/v1/equipment-images/:id */
  async image({ params, response }: HttpContext) {
    const imagen = await Imagen.findOne({ id: Number(params.id) }).lean<{
      content: { buffer: Uint8Array } | Buffer
    }>()
    if (!imagen) throw noEncontrado('La imagen no existe.')
    const contenido = Buffer.isBuffer(imagen.content)
      ? imagen.content
      : Buffer.from(imagen.content.buffer)
    response.header('Content-Type', 'image/jpeg')
    response.header('Cache-Control', 'private, no-store')
    response.header('X-Content-Type-Options', 'nosniff')
    return response.send(contenido)
  }
}
