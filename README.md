# UniEquipos · Microservicios

Sistema universitario de inventario, reservas, aprobaciones, préstamos, mantenimiento y reportes. Proyecto del Grupo 3 para Arquitectura de Software (Unidad 2).

El proyecto empezó como un **monolito** (PHP 8.4 con Clean Architecture y una sola base MySQL de 11 tablas). En esta versión se descompuso en **8 microservicios**, cada uno con su propio lenguaje y su propia base de datos, detrás de un **API Gateway**.

## Problemática

La universidad presta a estudiantes y docentes computadoras, laptops, proyectores, cámaras y equipos de laboratorio. Antes de UniEquipos los préstamos se anotaban en registros manuales o se pedían por mensajes, y nadie sabía con certeza qué equipo estaba disponible, quién lo tenía, hasta cuándo ni en qué estado debía volver. Eso causaba problemas concretos:

- Se prestaban equipos que debían estar en reparación.
- Dos personas reservaban el mismo equipo en horarios que se cruzaban.
- No quedaba historial de daños, devoluciones ni mantenimientos.
- La ubicación de cada computadora era un texto libre y las actas se firmaban en papel.

Afecta a los estudiantes, que necesitan el equipo para sus prácticas; a los docentes, que responden por el uso que les dan sus estudiantes; y al jefe y al técnico de laboratorio, que responden por el inventario.

**Qué aporta UniEquipos.** Reservas con horario aprobadas por el docente, el jefe y el técnico de laboratorio; rechazo automático de horarios que se cruzan; foto obligatoria al entregar y al devolver; revisión de mantenimiento antes de que un equipo vuelva a prestarse; laboratorios organizados por puestos con códigos ESPE y de serie únicos; actas en PDF con firma electrónica PAdES y verificación por QR; horas de uso y vida útil por equipo; y avisos en tiempo real.

**Por qué microservicios.** La primera versión era un monolito: cualquier cambio obligaba a desplegar todo, un reporte pesado volvía lento el inicio de sesión y, si la API o la base fallaban, se caía el sistema completo. Separarlo por dominio permite desplegar y escalar cada servicio por su cuenta, aislar los fallos y elegir para cada uno el lenguaje y la base que mejor le sirven.

## Arquitectura

```text
Navegador ─► web :8088 (Nginx + React) ─► API Gateway :3000 (Spring Boot)
                                              │  autenticación, enrutamiento, límite de intentos,
                                              │  circuit breaker, reintentos y logs con correlación
   ┌──────────────┬──────────────┬────────────┼─────────────┬───────────────┬──────────────┬──────────────┐
   ▼              ▼              ▼            ▼             ▼               ▼              ▼              ▼
Identidad     Catálogo       Reservas     Préstamos    Mantenimiento     Reportes    Notificaciones   Documentos
PHP 8.4       AdonisJS       NestJS       Rust         Bun + Fastify     FastAPI     Go               FastAPI + pyHanko
:3001         :3002          :3003        :3004        :3005             :3006       :3007 (SSE)      :3008
MySQL         MongoDB        PostgreSQL   PostgreSQL   SQLite            MySQL       sin base         PostgreSQL
identidad_db  catalogo_db    reservas_db  prestamos_db mantenimiento.db  reportes_db                  documentos_db
   │              │              │            │             │               ▲              ▲
   └──────────────┴──── publican eventos ─────┴─────────────┘               │ consumen     │
                              ▼                                             │              │
                    RabbitMQ :5672 (exchange topic "uniequipos.eventos") ───┴──────────────┘
```

| Servicio | Tecnología | Responsabilidad | Tablas / colecciones |
|---|---|---|---|
| `api-gateway` | Java 21, Spring Cloud Gateway, Resilience4j | Punto único de entrada | — |
| `servicio_identidad` | PHP 8.4 (Clean Architecture del monolito) | Login con JWT en cookie, sesiones, contraseñas, usuarios | `users`, `auth_sessions` |
| `servicio_catalogo` | AdonisJS 7 + Mongoose | Equipos (código de inventario, código de la universidad, número de serie, categoría de una lista fija, estado, fecha de ingreso, laboratorio y puesto, y responsable: jefe o técnico de laboratorio), imágenes, laboratorios con su foto y su cuadrícula tipo butacas, y acciones en lote | `equipment`, `equipment_images`, `labs`, `lab_images`, `movements`, `counters` |
| `servicio_reservas` | NestJS 12 + pg | Solicitudes con horario y aprobación en 3 fases | `reservations`, `reservation_events` |
| `servicio_prestamos` | Rust (Axum + SQLx) | Inicio y devolución con foto de evidencia | `loans`, `loan_photos` |
| `servicio_mantenimiento` | Bun + Fastify + `bun:sqlite` | Revisión de equipos devueltos y reportes de daño | `maintenance_reviews`, `damage_reports` |
| `servicio_reportes` | Python FastAPI + Uvicorn + SQLAlchemy | Historial, Excel, bitácora central, horas de uso y vida útil (5 años) | `audit_logs`, `lifespan_alerts` |
| `servicio_notificaciones` | Go (net/http) | Avisos en tiempo real por SSE | — |
| `servicio_documentos` | Python FastAPI + pyHanko + ReportLab | Solicitud aprobada de préstamo y actas de equipos en PDF, firma electrónica `.p12` (PAdES) y verificación pública por QR | `documents`, `document_signatures`, `user_signatures` |

**Roles.** Estudiante, docente, jefe de laboratorio (código interno `administrador`) y técnico de laboratorio (código interno `encargado`). Se conservaron los códigos para no migrar datos; solo cambiaron los nombres que se muestran.

**Firma electrónica.** Cada usuario carga su `.p12` en **Mi perfil**. El archivo se guarda cifrado (AES-GCM con `DOCUMENTOS_CLAVE`) y la contraseña nunca se guarda: se pide en cada firma y, si no abre el `.p12`, no se firma (5 intentos fallidos bloquean 10 minutos). El documento tiene dos espacios al final: a la izquierda firma el técnico que lo elaboró y a la derecha el jefe de laboratorio, en ese orden.

**Laboratorios.** Cada laboratorio es una cuadrícula de filas (A, B, C…) y columnas, como las butacas de un cine. Cada equipo ocupa un puesto y su ubicación pasa a ser el laboratorio. El técnico y el jefe colocan equipos y seleccionan uno o varios; los demás roles solo consultan. Cada laboratorio puede tener una foto, que se sube al crearlo o modificarlo y aparece en su tarjeta. Un laboratorio vacío se puede deshabilitar: se conserva, pero no recibe equipos hasta que se habilite otra vez.

**Acciones en lote y actas.** Con los equipos seleccionados se puede enviar a mantenimiento, trasladar a otro laboratorio, cambiar el responsable (jefe o técnico de laboratorio) o dar de baja. Catálogo valida todos los equipos antes de cambiar alguno y guarda el movimiento con el antes y el después de cada uno (colección `movements`). Con ese movimiento, Documentos genera el acta en PDF (folios AMT, ATR, ACR e IBJ) con la tabla de equipos, su ubicación y su responsable. La firma con su `.p12` quien hizo la acción y la aprueba siempre el otro rol: si la hizo el jefe, el técnico, y si la hizo el técnico, el jefe. Nadie puede aprobar lo que él mismo elaboró. Las acciones que se quedaron sin acta aparecen en **Documentos** para generarla después.

**Inicio con estadísticas y aviso de vida útil.** El técnico y el jefe ven en Inicio las estadísticas de todos los equipos, de un laboratorio o de los equipos que elijan: horas de uso, préstamos y sus horas, revisiones, reportes de daño, vida útil y los préstamos de los últimos 6 meses (`GET /api/v1/reports/stats`). Cuando un equipo cumple sus 5 años de vida útil (o pasa del 90 %), aparece un aviso con los pasos a seguir y el botón **Generar informe de baja**, que da de baja los equipos elegidos y crea el acta IBJ para firmar.

**Firma visible u oculta.** Al firmar, cada persona elige **Mostrar firma** (sello con QR, nombre y fecha en su recuadro) o **No mostrar firma**. En los dos casos el PDF queda firmado (PAdES) y se verifica igual por el QR o el folio.

**Reportes de daño.** Cualquier usuario reporta un equipo dañado desde el catálogo (gravedad, descripción y foto opcional). Mantenimiento lo guarda en `damage_reports`. El técnico lo envía a mantenimiento (acción en lote con su acta) o lo descarta con un motivo; al registrar la revisión del equipo, el reporte queda resuelto.

**Trazabilidad.** `GET /api/v1/reports/equipment/{id}/history` (Reportes) une en una línea de tiempo el ingreso al inventario y las acciones (Catálogo), los préstamos (Préstamos y Reservas), las revisiones y los reportes de daño (Mantenimiento), con el folio y el estado de firma de cada documento (Documentos).

**Horas de uso.** Desde la fecha de ingreso, cada día de lunes a viernes suma la jornada de 07:00 a 16:00 (9 h, feriados incluidos). Los préstamos suman solo las horas fuera de esa jornada. El tope es la vida útil de 5 años; una revisión diaria avisa al llegar al 90 % y al 100 %.

### Decisiones de diseño

- **Descomposición por dominio de negocio (DDD).** Cada servicio es un *bounded context* con su lógica, sus datos y su API (descomposición vertical). No se dividió por capas técnicas.
- **Database per Service.** Ningún servicio lee la base de otro. Hay un servidor por motor (MySQL, PostgreSQL y MongoDB), pero cada servicio tiene su propia base y un usuario que solo puede entrar a ella. Las claves foráneas entre módulos pasaron a ser IDs que se validan por REST, y cada servicio guarda una copia de los datos que muestra (por ejemplo, el nombre del docente en la reserva).
- **Comunicación síncrona (REST con JSON)** cuando se necesita la respuesta en el momento, como en la práctica (`servicio_factura` → cliente/producto): Reservas pregunta a Catálogo si el equipo está disponible, Préstamos consulta la reserva, Reportes arma el historial. Las URL de los otros servicios van en variables de entorno.
- **Comunicación asíncrona (RabbitMQ)** cuando solo se avisa algo. Identidad, Catálogo, Reservas, Préstamos y Mantenimiento publican cada acción como evento en el exchange `uniequipos.eventos` (tipo *topic*) sin esperar respuesta. Hay dos colas durables:
  - `reportes.auditoria` (clave `#`): Reportes guarda cada evento en la bitácora.
  - `notificaciones.cambios` (claves `equipment.#`, `reservation.#`, `loan.#`, `maintenance.#`): Notificaciones avisa a los navegadores por SSE.

  Si un consumidor está apagado, los mensajes esperan en su cola y se procesan cuando vuelve. Si el broker se cae, la operación del usuario no falla: el evento queda registrado en el log del servicio y la conexión se recupera sola.
- **Seguridad centralizada en el gateway.** El gateway valida la cookie con Identidad y envía el usuario a cada servicio en las cabeceras `X-User-*`, firmadas con `X-Internal-Token`. Las rutas `/internal/**` no se exponen al navegador.
- **Resiliencia.** Circuit Breaker y Retry en el gateway (Resilience4j), Circuit Breaker propio en Reservas → Catálogo/Identidad, timeouts en todas las llamadas y degradación controlada (si Catálogo no responde, Reservas muestra la copia local del equipo).
- **Saga con compensación.** Al iniciar un préstamo, primero se guarda en `prestamos_db`, después Catálogo marca la unidad como prestada y, si algo falla, se compensa (`/release`). Mantenimiento hace lo mismo al habilitar una unidad.
- **Consistencia eventual.** Préstamos informa a Reservas cuando inicia o termina un préstamo (con reintentos), y la bitácora y los avisos llegan por RabbitMQ unos milisegundos después de cada acción.
- **Composición de APIs.** Reportes arma el historial pidiendo datos a Catálogo, Préstamos, Reservas y Mantenimiento (reemplaza los JOIN del monolito). `GET /api/v1/health` en el gateway agrega el estado de todos los servicios.

### API v1: diseño RESTful y OpenAPI

La API está **orientada a recursos**: las rutas usan sustantivos y la acción la indica el método HTTP (GET consulta, POST crea, PUT reemplaza, PATCH modifica una parte, DELETE elimina o da de baja). Todas llevan la versión en la ruta (`/api/v1`). Las rutas antiguas sin versión responden **410 Gone**, así se puede publicar una `v2` sin romper a quien use la `v1`.

| Recurso | Ruta v1 | Servicio |
|---|---|---|
| Sesión | `POST` / `DELETE /api/v1/auth/session` | Identidad |
| Usuarios | `GET /api/v1/users`, `GET /api/v1/users/me`, `PUT /api/v1/users/me/password`, `POST /api/v1/users/{id}/password-resets` | Identidad |
| Docentes | `GET /api/v1/teachers` | Identidad |
| Equipos | `GET`/`POST /api/v1/equipment`, `GET`/`PUT`/`DELETE /api/v1/equipment/{id}`, `GET /api/v1/equipment-images/{id}` | Catálogo |
| Reservas | `GET`/`POST /api/v1/reservations`, `POST /api/v1/reservations/{id}/decisions`, `GET /api/v1/approvals`, `GET /api/v1/availability` | Reservas |
| Préstamos | `GET`/`POST /api/v1/loans`, `PATCH /api/v1/loans/{id}`, `GET /api/v1/loans/{id}/photos/{fase}` | Préstamos |
| Mantenimiento | `GET /api/v1/maintenance`, `GET`/`POST /api/v1/maintenance/reviews`, `GET /api/v1/maintenance/reviews/{id}/photo` | Mantenimiento |
| Reportes | `GET /api/v1/reports`, `GET /api/v1/reports/excel`, `POST /api/v1/graphql` | Reportes |
| Tiempo real | `GET /api/v1/events` (SSE) | Notificaciones |

Códigos de respuesta: `200` correcto, `201` recurso creado, `401` sin sesión, `403` sin permiso, `404` recurso inexistente, `409` conflicto de estado (por ejemplo, un horario ocupado), `410` versión retirada, `422` datos no válidos, `429` demasiados intentos y `503` servicio no disponible. Todos los errores tienen la forma `{ "message": "..." }`.

**API-First con OpenAPI.** Cada servicio tiene su contrato `openapi.yaml` (OpenAPI 3.1) junto a su código: es el acuerdo entre frontend, backend y pruebas. **Swagger UI** ([localhost:8088/docs](http://localhost:8088/docs/)) muestra los 9 contratos y permite probar cada ruta con la sesión de la aplicación. La colección de Postman se genera con `docs/postman/generar_coleccion.py`.

### GraphQL

Además de REST, el servicio de Reportes ofrece una API **GraphQL** en un solo endpoint, `/api/v1/graphql`, hecha con Strawberry. El cliente pide exactamente los campos que necesita:

```graphql
query {
  equipo(id: 1) {
    codigo
    totalPrestamos
    prestamos { estado reserva { referencia solicitante docente } }
    revisiones { fecha revisor comentarios }
  }
}
```

- **Schema:** tipos `Equipo`, `Prestamo`, `Reserva`, `Revision`, `EventoBitacora` y el input `EquipoInput`.
- **Queries:** `equipos(estado)`, `equipo(id)`, `prestamos(soloActivos)`, `bitacora(limite, servicio)`.
- **Mutations:** `actualizarEquipo(id, datos)` (cambia solo los campos enviados) y `deshabilitarEquipo(id)`.
- **Resolvers:** cada campo consulta al microservicio dueño del dato **solo si se pidió**. Si la consulta no pide `revisiones`, no se llama a Mantenimiento (evita el *over-fetching*), y en una sola petición se obtienen el equipo, sus préstamos, la reserva y las revisiones (evita el *under-fetching*). Las mutations llaman a la API REST de Catálogo, que aplica sus reglas.
- **GraphiQL:** abre [localhost:8088/api/v1/graphql](http://localhost:8088/api/v1/graphql) con la sesión iniciada (administrador o encargado) para escribir y probar consultas.

### Nube y presupuesto

El análisis de cómo desplegar UniEquipos en **AWS** y en **Azure** está en [docs/NUBE_PRESUPUESTO.md](docs/NUBE_PRESUPUESTO.md): modelos IaaS, PaaS y SaaS, estimación de recursos (medida con `docker stats`), dos escenarios de arquitectura, costo mensual y anual con pago por uso y con compromiso de 1 y 3 años, y CapEx frente a OpEx. En resumen: con una máquina virtual cuesta unos **$69 al mes** en cualquiera de las dos nubes (unos **$47–$49** con compromiso de 1 año); con servicios administrados, **$257** en AWS y **$147** en Azure.

### Migración con el patrón Strangler

La migración se hizo por fases. En cada fase el gateway dejaba de enviar un módulo al monolito y lo enviaba al servicio nuevo, y el monolito siguió funcionando hasta quedar vacío:

1. API Gateway delante del monolito
2. Notificaciones (Go)
3. Identidad (PHP)
4. Catálogo (AdonisJS + MongoDB)
5. Reservas (NestJS + PostgreSQL)
6. Préstamos (Rust + PostgreSQL)
7. Mantenimiento (Bun + SQLite)
8. Reportes (FastAPI + MySQL)
9. Retiro del monolito

Cada fase está en su rama `feature/...` y en su merge a `develop`. Los datos del monolito se copian con la herramienta `migracion/`.

## Ejecutar

Requisitos: Docker Desktop y Node.js 24. Desde la raíz del proyecto:

```sh
node docker/setup-env.mjs
docker compose up --build -d
docker compose --profile migracion run --rm migracion
```

1. `setup-env.mjs` crea `.env` con claves aleatorias. Si `.env` ya existe, solo agrega las variables que falten.
2. `up` construye y arranca los 7 servicios, el gateway, el frontend, las 3 bases y RabbitMQ. La primera vez tarda varios minutos porque compila Java, Rust y las imágenes de Node, Bun, Python, Go y PHP.
3. `migracion` levanta la base del monolito con `migracion/legado/*.sql` y copia sus datos a la base de cada servicio. Solo copia si la base destino está vacía, así que se puede repetir sin duplicar datos.

| Dirección | Para qué |
|---|---|
| [localhost:8088](http://localhost:8088) | Aplicación |
| [localhost:3000](http://localhost:3000) | API Gateway (Postman) |
| [localhost:3000/api/v1/health](http://localhost:3000/api/v1/health) | Estado de todos los microservicios |
| [localhost:8088/docs](http://localhost:8088/docs/) | Swagger UI: documentación y pruebas de la API v1 |
| [localhost:8088/api/v1/graphql](http://localhost:8088/api/v1/graphql) | GraphiQL: consultas GraphQL (con sesión de administrador o encargado) |
| [localhost:8089](http://localhost:8089) | phpMyAdmin (MySQL de Identidad y Reportes) |
| [localhost:15672](http://localhost:15672) | Panel de RabbitMQ (usuario `uniequipos`, clave `RABBITMQ_PASSWORD` del `.env`) |

Para detenerlo conservando los datos: `docker compose down`. Con `docker compose down -v` se borran las bases.

## Cuentas de desarrollo

Después de la migración están las cuentas del monolito:

- `administrador@demo.uniequipos.test` y `encargado@demo.uniequipos.test`, con contraseña `DemoEquipos2026!`.
- El docente Kevin entra con `kevin.chuquitarco@demo.uniequipos.test` y `Inicio2026!`.
- Cada estudiante usa su correo `@espe.edu.ec` y, como contraseña inicial, su usuario. Ejemplo: `aperez.demo@espe.edu.ec` / `aperez.demo`.

## Ramas y flujo de trabajo

| Rama | Entorno | Uso |
|---|---|---|
| `main` | Producción | Solo versiones probadas |
| `test` | Pruebas | La tester prueba lo integrado antes de pasarlo a `main` |
| `develop` | Desarrollo | Donde se integran los servicios terminados |
| `feature/...` | — | Una rama por microservicio |

El flujo es `feature/...` → `develop` → Pull Request a `test` (revisión y pruebas) → Pull Request a `main`. GitHub Actions prueba cada servicio por separado en cada push. La guía para probar está en [docs/GUIA_PRUEBAS.md](docs/GUIA_PRUEBAS.md) y la colección de Postman en [docs/postman](docs/postman).

## Estructura

```text
PROGRAMAu2/
├── api-gateway/               Spring Cloud Gateway
├── servicio_identidad/        PHP 8.4
├── servicio_catalogo/         AdonisJS + MongoDB
├── servicio_reservas/         NestJS + PostgreSQL
├── servicio_prestamos/        Rust + PostgreSQL
├── servicio_mantenimiento/    Bun + Fastify + SQLite
├── servicio_reportes/         Python FastAPI + MySQL
├── servicio_notificaciones/   Go
├── servicio_documentos/       Python FastAPI + pyHanko + PostgreSQL
├── frontend/                  React 19 + Vite
├── migracion/                 Copia de datos del monolito (legado/ = esquema y datos exportados)
├── docker/                    Nginx del frontend e inicialización de MySQL, PostgreSQL y MongoDB
├── docs/                      Guía de pruebas, Postman y contrato OpenAPI
└── compose.yaml
```
