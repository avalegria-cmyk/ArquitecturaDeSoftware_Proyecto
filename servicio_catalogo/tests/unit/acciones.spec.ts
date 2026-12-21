import { test } from '@japa/runner'
import type { EquipoDoc } from '#models/equipo'
import type { LaboratorioDoc } from '#models/laboratorio'
import { planificar, puestosLibres } from '#services/acciones'

const equipo = (id: number, status = 'disponible', extra: Partial<EquipoDoc> = {}) =>
  ({
    id,
    code: `LAP-00${id}`,
    name: 'Laptop',
    category: 'Laptops',
    status,
    location: 'Laboratorio 1',
    labId: 1,
    seat: { row: 1, column: id },
    responsible: { id: 9, name: 'Kevin' },
    ...extra,
  }) as EquipoDoc

const lab6 = { id: 6, name: 'Laboratorio 6', rows: 2, columns: 2 } as LaboratorioDoc

test.group('Acciones en lote', () => {
  test('mantenimiento guarda el antes y el después para el acta', ({ assert }) => {
    const [plan] = planificar('mantenimiento', [equipo(1)])
    assert.deepEqual(plan.set, { status: 'mantenimiento' })
    assert.equal(plan.item.before.status, 'disponible')
    assert.equal(plan.item.after.status, 'mantenimiento')
    assert.equal(plan.item.before.seat, 'A1')
  })

  test('si un equipo no cumple no se aplica a ninguno', ({ assert }) => {
    assert.throws(() => planificar('mantenimiento', [equipo(1), equipo(2, 'prestado')]), /LAP-002/)
    assert.throws(() => planificar('baja', [equipo(1), equipo(2, 'prestado')]), /préstamo/)
    assert.throws(() => planificar('responsable', [equipo(1, 'deshabilitado')]), /dados de baja/)
  })

  test('traslado reparte los equipos en los puestos libres del destino', ({ assert }) => {
    assert.deepEqual(puestosLibres(lab6, [{ row: 1, column: 1 }]), [
      { row: 1, column: 2 },
      { row: 2, column: 1 },
      { row: 2, column: 2 },
    ])
    const planes = planificar('traslado', [equipo(1), equipo(2)], {
      lab: lab6,
      ocupados: [{ row: 1, column: 1 }],
    })
    assert.deepEqual(
      planes.map((p) => p.item.after.seat),
      ['A2', 'B1']
    )
    assert.equal(planes[0].item.after.location, 'Laboratorio 6')
  })

  test('traslado sin puestos suficientes o al mismo laboratorio se rechaza', ({ assert }) => {
    const tres = [equipo(1), equipo(2), equipo(3)]
    assert.throws(
      () =>
        planificar('traslado', tres, {
          lab: lab6,
          ocupados: [
            { row: 1, column: 1 },
            { row: 1, column: 2 },
          ],
        }),
      /2 puesto/
    )
    assert.throws(
      () => planificar('traslado', [equipo(1, 'disponible', { labId: 6 })], { lab: lab6 }),
      /ya están en/
    )
  })

  test('baja saca el equipo del laboratorio', ({ assert }) => {
    const [plan] = planificar('baja', [equipo(1, 'mantenimiento')])
    assert.deepEqual(plan.set, { status: 'deshabilitado', labId: null, seat: null })
    assert.isNull(plan.item.after.seat)
  })
})
