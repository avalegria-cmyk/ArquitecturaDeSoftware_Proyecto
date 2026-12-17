import env from '#start/env'
import { Exception } from '@adonisjs/core/exceptions'
import { invalido } from '#exceptions/errores'

export interface Docente {
  id: number
  name: string
}

const noDisponible = () =>
  new Exception('No se pudo consultar la lista de docentes. Intenta nuevamente.', {
    status: 503,
    code: 'E_NO_DISPONIBLE',
  })

/** Docentes activos según Identidad (el catálogo no guarda usuarios, solo el id y el nombre). */
export async function docentes(): Promise<Docente[]> {
  let respuesta: Response
  try {
    respuesta = await fetch(
      `${env.get('IDENTIDAD_URL') ?? 'http://identidad:3001'}/internal/teachers`,
      {
        headers: { 'X-Internal-Token': env.get('INTERNAL_TOKEN').release() },
        signal: AbortSignal.timeout(4000),
      }
    )
  } catch {
    throw noDisponible()
  }
  if (!respuesta.ok) throw noDisponible()
  const datos = (await respuesta.json()) as { teachers: { id: number | string; name: string }[] }
  return datos.teachers.map((t) => ({ id: Number(t.id), name: t.name }))
}

/** Comprueba que el id sea de un docente activo y devuelve { id, name } para guardarlo en el equipo. */
export async function docenteResponsable(id: number): Promise<Docente> {
  const docente = (await docentes()).find((d) => d.id === id)
  if (!docente) throw invalido('Selecciona un docente responsable válido.')
  return docente
}
