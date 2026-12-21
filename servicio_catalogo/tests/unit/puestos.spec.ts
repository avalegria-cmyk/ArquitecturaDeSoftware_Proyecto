import { test } from '@japa/runner'
import { nombrePuesto, validarPuesto, validarTamano } from '#services/puestos'
import { claveLaboratorio } from '#models/laboratorio'

test.group('Puestos de laboratorio (vista tipo butacas)', () => {
  test('el puesto se nombra con la letra de la fila y el número de columna', ({ assert }) => {
    assert.equal(nombrePuesto({ row: 1, column: 1 }), 'A1')
    assert.equal(nombrePuesto({ row: 3, column: 12 }), 'C12')
  })

  test('no se acepta un puesto fuera de la cuadrícula', ({ assert }) => {
    assert.doesNotThrow(() => validarPuesto({ row: 4, column: 6 }, 4, 6))
    assert.throws(() => validarPuesto({ row: 5, column: 1 }, 4, 6), /no existe/)
    assert.throws(() => validarPuesto({ row: 1, column: 7 }, 4, 6), /no existe/)
    assert.throws(() => validarPuesto({ row: 0, column: 1 }, 4, 6), /no existe/)
  })

  test('no se puede reducir un laboratorio si deja equipos fuera', ({ assert }) => {
    const ocupados = [
      { row: 1, column: 1 },
      { row: 3, column: 5 },
    ]
    assert.doesNotThrow(() => validarTamano(ocupados, 3, 5))
    assert.throws(() => validarTamano(ocupados, 2, 5), /C5/)
  })

  test('dos laboratorios no pueden tener el mismo nombre aunque cambien mayúsculas o espacios', ({
    assert,
  }) => {
    assert.equal(claveLaboratorio('  Laboratorio   6 '), claveLaboratorio('laboratorio 6'))
  })
})
