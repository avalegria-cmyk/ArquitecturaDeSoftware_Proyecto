import router from '@adonisjs/core/services/router'
import { middleware } from '#start/kernel'

const EquiposController = () => import('#controllers/equipos_controller')
const InternoController = () => import('#controllers/interno_controller')

router.get('/health', () => ({ status: 'ok', service: 'catalogo' }))

// API v1: llega desde el navegador a través del API Gateway. Rutas por recurso (sin verbos).
router
  .group(() => {
    router.get('/equipment', [EquiposController, 'index'])
    router.post('/equipment', [EquiposController, 'store'])
    router.get('/equipment/:id', [EquiposController, 'show'])
    router.put('/equipment/:id', [EquiposController, 'update'])
    // Baja lógica: el equipo queda "deshabilitado" y su historial se conserva.
    router.delete('/equipment/:id', [EquiposController, 'disable'])
    router.get('/equipment-images/:id', [EquiposController, 'image'])
  })
  .prefix('/api/v1')
  .where('id', /^[1-9][0-9]*$/)
  .use([middleware.interno(), middleware.usuario()])

// Rutas internas: las usan Reservas, Préstamos, Mantenimiento y Reportes.
router
  .group(() => {
    router.get('/', [InternoController, 'index'])
    router.get('/:id', [InternoController, 'show'])
    router.post('/:id/loaned', [InternoController, 'loaned'])
    router.post('/:id/release', [InternoController, 'release'])
    router.post('/:id/returned', [InternoController, 'returned'])
    router.post('/:id/available', [InternoController, 'available'])
  })
  .prefix('/internal/equipment')
  .where('id', /^[1-9][0-9]*$/)
  .use(middleware.interno())
