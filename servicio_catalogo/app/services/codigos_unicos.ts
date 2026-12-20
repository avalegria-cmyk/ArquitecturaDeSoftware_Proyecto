import { conflicto } from '#exceptions/errores'
import { Equipo, type EquipoDoc } from '#models/equipo'

const NOMBRES = {
  universityCode: 'El código de la universidad',
  serialNumber: 'El número de serie',
} as const
type Campo = keyof typeof NOMBRES
export type Codigos = { [campo in Campo]?: string | null }

const repetido = (campo: Campo, valor: string, equipo?: string) =>
  conflicto(`${NOMBRES[campo]} ${valor} ya está registrado${equipo ? ` en ${equipo}` : ''}.`)

/** Rechaza un código que ya tiene otro equipo y dice cuál es. */
export async function validarCodigos(codigos: Codigos, excepto = 0) {
  for (const campo of Object.keys(NOMBRES) as Campo[]) {
    const valor = codigos[campo]
    if (!valor) continue
    const otro = await Equipo.findOne(
      { [campo]: valor, id: { $ne: excepto } },
      { code: 1 }
    ).lean<EquipoDoc>()
    if (otro) throw repetido(campo, valor, otro.code)
  }
}

/** Dos registros a la vez con el mismo código: lo frena el índice único de MongoDB. */
export function codigoDuplicado(error: unknown) {
  const { code, keyPattern, keyValue } = error as {
    code?: number
    keyPattern?: Record<string, number>
    keyValue?: Record<string, string>
  }
  if (code !== 11000) return null
  const campo = (Object.keys(NOMBRES) as Campo[]).find((c) => keyPattern?.[c])
  return campo ? repetido(campo, keyValue?.[campo] ?? '') : null
}
