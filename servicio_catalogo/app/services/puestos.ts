import { conflicto, invalido } from '#exceptions/errores'

export const MAX_FILAS = 15
export const MAX_COLUMNAS = 15

export interface Puesto {
  row: number
  column: number
}

/** Nombre del puesto como en un cine: fila A, B, C... y número de columna (A1, B4...). */
export function nombrePuesto({ row, column }: Puesto): string {
  return `${String.fromCharCode(64 + row)}${column}`
}

export function validarPuesto(puesto: Puesto, filas: number, columnas: number) {
  if (puesto.row < 1 || puesto.row > filas || puesto.column < 1 || puesto.column > columnas) {
    throw invalido(
      `El puesto no existe en este laboratorio (tiene ${filas} filas y ${columnas} columnas).`
    )
  }
}

/** Al reducir un laboratorio no puede quedar ningún equipo fuera de la nueva cuadrícula. */
export function validarTamano(ocupados: Puesto[], filas: number, columnas: number) {
  const fuera = ocupados.filter((p) => p.row > filas || p.column > columnas)
  if (fuera.length) {
    throw conflicto(
      `No se puede reducir el laboratorio: hay equipos en ${fuera.map(nombrePuesto).join(', ')}. Muévelos primero.`
    )
  }
}
