import type { HttpContext } from '@adonisjs/core/http'
import { Equipo, type EquipoDoc } from '#models/equipo'
import { Laboratorio, type LaboratorioDoc, exigirHabilitado } from '#models/laboratorio'
import { Movimiento, movimientoPublico, type MovimientoDoc } from '#models/movimiento'
import { siguiente } from '#models/contador'
import { conflicto, noEncontrado, prohibido } from '#exceptions/errores'
import { puedeGestionarEquipos } from '#middleware/usuario_middleware'
import { planificar, type Plan } from '#services/acciones'
import { responsableDelEquipo } from '#services/responsables'
import { publicar } from '#services/eventos'
import { validarAccion } from '#validators/accion'

/** Vuelve a dejar los equipos como estaban si la acción no se pudo completar en todos. */
async function deshacer(aplicados: { plan: Plan; antes: EquipoDoc }[]) {
  for (const { antes } of aplicados.reverse()) {
    await Equipo.updateOne(
      { id: antes.id },
      {
        $set: {
          status: antes.status,
          location: antes.location,
          labId: antes.labId ?? null,
          seat: antes.seat ?? null,
          responsible: antes.responsible ?? null,
        },
      }
    )
  }
}

export default class AccionesController {
  /**
   * POST /api/v1/equipment/actions: aplica una acción a varios equipos a la vez y registra el
   * movimiento (base del acta). Valida todos antes de cambiar ninguno.
   */
  async store({ request, response, usuario }: HttpContext) {
    if (!puedeGestionarEquipos(usuario))
      throw prohibido(
        'Solo el jefe y el técnico de laboratorio pueden aplicar acciones a los equipos.'
      )
    const datos = await request.validateUsing(validarAccion)
    const equipos = await Equipo.find({ id: { $in: datos.equipmentIds } })
      .sort({ code: 1 })
      .lean<EquipoDoc[]>()
    if (equipos.length !== datos.equipmentIds.length)
      throw noEncontrado('Uno de los equipos no existe.')

    let lab: LaboratorioDoc | null = null
    let ocupados: { row: number; column: number }[] = []
    if (datos.action === 'traslado' && datos.labId) {
      lab = await Laboratorio.findOne({ id: datos.labId }).lean<LaboratorioDoc>()
      if (!lab) throw noEncontrado('El laboratorio de destino no existe.')
      exigirHabilitado(lab)
      ocupados = (await Equipo.find({ labId: lab.id }, { seat: 1 }).lean<EquipoDoc[]>()).map(
        (e) => e.seat!
      )
    }
    const responsable =
      datos.action === 'responsable' && datos.responsibleId
        ? await responsableDelEquipo(datos.responsibleId)
        : null
    const planes = planificar(datos.action, equipos, { lab, ocupados, responsable })

    // Sin transacciones en MongoDB standalone: se aplica uno por uno y, si algo falla, se compensa.
    const aplicados: { plan: Plan; antes: EquipoDoc }[] = []
    try {
      for (const plan of planes) {
        const cambio = await Equipo.updateOne(
          { id: plan.id, status: plan.status as EquipoDoc['status'] },
          { $set: plan.set }
        )
        if (cambio.matchedCount === 0)
          throw conflicto(
            `${plan.item.code} cambió mientras preparabas el acta. Actualiza y vuelve a intentarlo.`
          )
        aplicados.push({ plan, antes: equipos.find((e) => e.id === plan.id)! })
      }
    } catch (error) {
      await deshacer(aplicados)
      if ((error as { code?: number }).code === 11000)
        throw conflicto(
          'Otro equipo ocupó un puesto del laboratorio de destino. Vuelve a intentarlo.'
        )
      throw error
    }

    const movimiento = await Movimiento.create({
      id: await siguiente('movement'),
      action: datos.action,
      reason: datos.reason,
      actor: { id: usuario.id, name: usuario.name, role: usuario.role },
      lab: lab ? { id: lab.id, name: lab.name } : null,
      responsible: responsable,
      items: planes.map((p) => p.item),
      equipmentIds: planes.map((p) => p.id),
    })
    publicar(`equipment.batch:${movimiento.id}:${datos.action}`, usuario.id)
    return response
      .status(201)
      .send({ movement: movimientoPublico(movimiento.toObject() as MovimientoDoc) })
  }

  /** GET /api/v1/equipment/:id/movements: acciones registradas sobre un equipo (trazabilidad). */
  async history({ params, usuario }: HttpContext) {
    if (!puedeGestionarEquipos(usuario))
      throw prohibido(
        'Solo el jefe y el técnico de laboratorio consultan el historial de los equipos.'
      )
    const movimientos = await Movimiento.find({ equipmentIds: Number(params.id) })
      .sort({ id: -1 })
      .lean<MovimientoDoc[]>()
    return { movements: movimientos.map(movimientoPublico) }
  }

  /** GET /internal/movements/:id (Documentos arma el acta con esto). */
  async interno({ params }: HttpContext) {
    const movimiento = await Movimiento.findOne({ id: Number(params.id) }).lean<MovimientoDoc>()
    if (!movimiento) throw noEncontrado('El movimiento no existe.')
    return { movement: movimientoPublico(movimiento) }
  }

  /**
   * GET /internal/movements?actorId=3: últimos movimientos de quien los hizo (actas pendientes, Documentos).
   * GET /internal/movements?equipmentId=5: todos los movimientos de un equipo (historial, Reportes).
   */
  async recientes({ request }: HttpContext) {
    const actor = Number(request.input('actorId'))
    const equipo = Number(request.input('equipmentId'))
    const filtro: Record<string, number> = {}
    if (Number.isInteger(actor) && actor > 0) filtro['actor.id'] = actor
    if (Number.isInteger(equipo) && equipo > 0) filtro.equipmentIds = equipo
    const movimientos = await Movimiento.find(filtro)
      .sort({ id: -1 })
      .limit(filtro.equipmentIds ? 500 : 50)
      .lean<MovimientoDoc[]>()
    return { movements: movimientos.map(movimientoPublico) }
  }
}
