import { conflicto, invalido } from '#exceptions/errores'
import type { EquipoDoc } from '#models/equipo'
import type { LaboratorioDoc } from '#models/laboratorio'
import type { Accion, ItemMovimiento, Situacion } from '#models/movimiento'
import { nombrePuesto, type Puesto } from '#services/puestos'

export const MAX_EQUIPOS = 50

export interface Opciones {
  lab?: LaboratorioDoc | null
  // Puestos ya ocupados en el laboratorio de destino.
  ocupados?: Puesto[]
  responsable?: { id: number; name: string } | null
}

/** Cambio a guardar en cada equipo y la foto «antes / después» para el acta. */
export interface Plan {
  id: number
  status: string
  set: Record<string, unknown>
  item: ItemMovimiento
}

const situacion = (
  e: Pick<EquipoDoc, 'status' | 'location' | 'labId' | 'seat' | 'responsible'>
): Situacion => ({
  status: e.status,
  location: e.location,
  labId: e.labId ?? null,
  seat: e.seat?.row ? nombrePuesto(e.seat) : null,
  responsible: e.responsible?.id ? { id: e.responsible.id, name: e.responsible.name } : null,
})

const codigos = (lista: EquipoDoc[]) => lista.map((e) => e.code).join(', ')

/** Puestos libres de una cuadrícula, por filas (A1, A2... B1...). */
export function puestosLibres(lab: LaboratorioDoc, ocupados: Puesto[]): Puesto[] {
  const usados = new Set(ocupados.map((p) => `${p.row}-${p.column}`))
  const libres: Puesto[] = []
  for (let row = 1; row <= lab.rows; row++)
    for (let column = 1; column <= lab.columns; column++)
      if (!usados.has(`${row}-${column}`)) libres.push({ row, column })
  return libres
}

/**
 * Valida la acción para todos los equipos antes de tocar ninguno y calcula qué cambia en cada uno.
 * Si un solo equipo no cumple, no se aplica nada.
 */
export function planificar(accion: Accion, equipos: EquipoDoc[], opciones: Opciones = {}): Plan[] {
  if (!equipos.length) throw invalido('Selecciona al menos un equipo.')
  if (equipos.length > MAX_EQUIPOS)
    throw invalido(`Selecciona hasta ${MAX_EQUIPOS} equipos por acta.`)
  const bajas = equipos.filter((e) => e.status === 'deshabilitado')
  if (bajas.length) throw conflicto(`Estos equipos ya están dados de baja: ${codigos(bajas)}.`)

  let cambios: Record<string, unknown>[]
  switch (accion) {
    case 'mantenimiento': {
      const no = equipos.filter((e) => !['disponible', 'fuera_servicio'].includes(e.status))
      if (no.length)
        throw conflicto(
          `Solo se envían a mantenimiento equipos disponibles o fuera de servicio. Revisa: ${codigos(no)}.`
        )
      cambios = equipos.map(() => ({ status: 'mantenimiento' }))
      break
    }
    case 'traslado': {
      const lab = opciones.lab
      if (!lab) throw invalido('Selecciona el laboratorio de destino.')
      const ya = equipos.filter((e) => e.labId === lab.id)
      if (ya.length) throw conflicto(`Estos equipos ya están en ${lab.name}: ${codigos(ya)}.`)
      const libres = puestosLibres(lab, opciones.ocupados ?? [])
      if (libres.length < equipos.length)
        throw conflicto(
          `${lab.name} solo tiene ${libres.length} puesto(s) libre(s) y seleccionaste ${equipos.length} equipo(s).`
        )
      cambios = equipos.map((_, i) => ({ labId: lab.id, seat: libres[i], location: lab.name }))
      break
    }
    case 'responsable': {
      const responsable = opciones.responsable
      if (!responsable) throw invalido('Selecciona el nuevo docente responsable.')
      cambios = equipos.map(() => ({ responsible: responsable }))
      break
    }
    case 'baja': {
      const prestados = equipos.filter((e) => e.status === 'prestado')
      if (prestados.length)
        throw conflicto(`No se puede dar de baja un equipo en préstamo: ${codigos(prestados)}.`)
      cambios = equipos.map(() => ({ status: 'deshabilitado', labId: null, seat: null }))
      break
    }
    default:
      throw invalido('Selecciona una acción válida.')
  }

  return equipos.map((e, i) => {
    const despues = { ...e, ...cambios[i] } as EquipoDoc
    return {
      id: e.id,
      status: e.status,
      set: cambios[i],
      item: {
        id: e.id,
        code: e.code,
        name: e.name,
        category: e.category,
        before: situacion(e),
        after: situacion(despues),
      },
    }
  })
}
