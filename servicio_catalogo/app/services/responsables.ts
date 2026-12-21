import env from '#start/env'
import { Exception } from '@adonisjs/core/exceptions'
import { invalido } from '#exceptions/errores'

/** Persona a cargo de un equipo: el jefe o el técnico de laboratorio. */
export interface Responsable {
  id: number
  name: string
  role: 'administrador' | 'encargado'
}

const noDisponible = () =>
  new Exception('No se pudo consultar la lista de responsables. Intenta nuevamente.', {
    status: 503,
    code: 'E_NO_DISPONIBLE',
  })

/** Jefes y técnicos de laboratorio activos según Identidad (el catálogo guarda solo id y nombre). */
export async function responsables(): Promise<Responsable[]> {
  let respuesta: Response
  try {
    respuesta = await fetch(
      `${env.get('IDENTIDAD_URL') ?? 'http://identidad:3001'}/internal/staff`,
      {
        headers: { 'X-Internal-Token': env.get('INTERNAL_TOKEN').release() },
        signal: AbortSignal.timeout(4000),
      }
    )
  } catch {
    throw noDisponible()
  }
  if (!respuesta.ok) throw noDisponible()
  const datos = (await respuesta.json()) as {
    staff: { id: number | string; name: string; role: Responsable['role'] }[]
  }
  return datos.staff.map((p) => ({ id: Number(p.id), name: p.name, role: p.role }))
}

/** Comprueba que el id sea de un jefe o técnico activo y devuelve { id, name } para guardarlo. */
export async function responsableDelEquipo(id: number): Promise<{ id: number; name: string }> {
  const persona = (await responsables()).find((p) => p.id === id)
  if (!persona) throw invalido('Selecciona como responsable al jefe o a un técnico de laboratorio.')
  return { id: persona.id, name: persona.name }
}
