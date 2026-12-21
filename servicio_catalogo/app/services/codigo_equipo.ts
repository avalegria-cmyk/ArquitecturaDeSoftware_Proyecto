import { Equipo } from '#models/equipo'
import { siguiente } from '#models/contador'

/** Categorías que se pueden elegir al registrar un equipo (cada una con su prefijo de código). */
export const CATEGORIAS = [
  'Computadoras',
  'Laptops',
  'Cámaras',
  'Proyectores',
  'IoT y electrónica',
  'Audiovisuales',
  'Equipos de laboratorio',
  'Otros',
] as const

export function prefijo(categoria: string): string {
  switch (categoria.trim().toLocaleLowerCase('es')) {
    case 'computadoras':
      return 'ESC' // Computadoras de escritorio
    case 'laptops':
      return 'LAP'
    case 'cámaras':
    case 'camaras':
      return 'CAM'
    case 'proyectores':
      return 'PRO'
    case 'iot y electrónica':
    case 'iot y electronica':
      return 'IOT'
    case 'laboratorio':
    case 'equipos de laboratorio':
      return 'LAB'
    case 'audiovisuales':
      return 'AV'
    default:
      return 'EQ'
  }
}

/** Genera el siguiente código libre de la categoría, por ejemplo CAM-003. */
export async function siguienteCodigo(categoria: string): Promise<string> {
  const base = prefijo(categoria)
  for (;;) {
    const codigo = `${base}-${String(await siguiente(`code:${base}`)).padStart(3, '0')}`
    if (!(await Equipo.exists({ code: codigo }))) return codigo
  }
}
