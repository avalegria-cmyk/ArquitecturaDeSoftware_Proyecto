# Guía de pruebas · UniEquipos Microservicios

Esta guía es para la persona con el rol de **tester**. Su trabajo es comprobar que lo que llega a `develop` funciona, pasarlo a `test`, registrar lo que encuentre y, si todo está bien, aprobar el paso a `main`.

## 1. Preparar el entorno

Requisitos: Git, Docker Desktop, Node.js 24 y Postman.

```sh
git clone https://github.com/avalegria-cmyk/ArquitecturaDeSoftware_Proyecto.git
cd ArquitecturaDeSoftware_Proyecto
git checkout test
# No puede llamarse test/... porque ya existe la rama test
git checkout -b test-integracion
```

Para traer lo último de `develop` a tu rama de pruebas:

```sh
git merge origin/develop
```

Levanta el sistema y carga los datos del monolito:

```sh
node docker/setup-env.mjs
docker compose up --build -d
docker compose --profile migracion run --rm migracion
```

> **En Windows:** el repositorio fuerza saltos de línea LF en los scripts de las bases (`.gitattributes`). Si clonaste antes de esa corrección y `postgres` o `mysql` no arrancan, actualiza los archivos y borra los volúmenes a medio crear:
>
> ```powershell
> git pull
> Remove-Item docker\postgres\01-bases.sh, docker\mysql\01-bases.sh
> git checkout -- docker
> docker compose --profile migracion down -v
> docker compose up --build -d
> ```

La primera construcción tarda varios minutos. Para comprobar que todo arrancó, abre [localhost:3000/api/v1/health](http://localhost:3000/api/v1/health): los 7 servicios deben decir `ok`.

## 2. Pruebas automáticas con Postman

1. Genera las firmas electrónicas de prueba (una sola vez). Desde la carpeta `PROGRAMAu2`:

   ```bash
   docker compose run --rm -v "$PWD:/repo" -w /repo documentos python servicio_documentos/herramientas/generar_p12_prueba.py firmas_prueba
   ```

   Crea `firmas_prueba/tecnico.p12`, `jefe.p12` y `docente.p12`. La contraseña de las tres es `Prueba2026!`. Son de una CA de pruebas y no sirven fuera del proyecto; la carpeta no se sube a Git.
2. En Postman, importa `docs/postman/UniEquipos-Microservicios.postman_collection.json`. En **Settings → General → Working directory** elige la carpeta `PROGRAMAu2` para que Postman encuentre los `.p12`.
3. Abre la colección y elige **Run collection**. Ejecuta todas las carpetas en orden (0 a 9).
4. Resultado esperado: 148 peticiones y 219 verificaciones en verde.

También puedes probar cada ruta desde **Swagger UI** en [localhost:8088/docs](http://localhost:8088/docs/): elige el servicio arriba a la derecha, inicia sesión con `POST /api/v1/auth/session` (*Try it out → Execute*) y luego prueba las demás rutas. Comprueba también que una ruta sin versión, como `/api/equipment`, responda **410**.

La colección recorre el ciclo completo: crea un equipo, lo reserva un estudiante, lo aprueban el docente, el jefe y el técnico, el técnico genera la solicitud aprobada en PDF y la firman él y el jefe con su `.p12`, se presta y se devuelve con foto, se revisa en mantenimiento y aparece en el reporte. Al final deshabilita el equipo de prueba. Se puede ejecutar varias veces.

Si haces peticiones a mano a `http://localhost:3000`, todo `POST`, `PUT`, `PATCH` y `DELETE` necesita la cabecera `X-Requested-With: UniEquipos`, y `Content-Type: application/json` cuando lleva cuerpo. Postman guarda la cookie de sesión solo después del login.

### GraphQL

Inicia sesión en la aplicación como administrador o encargado y abre [localhost:8088/api/v1/graphql](http://localhost:8088/api/v1/graphql). Se abre GraphiQL con una consulta de ejemplo: pulsa ▶ y comprueba que en una sola respuesta llegan el equipo, sus préstamos, la reserva y las revisiones. Prueba también:

- Quitar `revisiones` de la consulta: la respuesta ya no las trae (solo llega lo que se pide).
- `mutation { actualizarEquipo(id: 3, datos: { ubicacion: "Laboratorio 2" }) { codigo ubicacion } }` y luego volver a poner la ubicación original.
- Con una cuenta de estudiante, la misma consulta debe devolver el error *"Solo administrador y encargado…"*.

## 3. Pruebas manuales en la aplicación

Abre [localhost:8088](http://localhost:8088). Las cuentas están en el README.

| # | Rol | Qué probar | Resultado esperado |
|---|---|---|---|
| 1 | Estudiante | Iniciar sesión y abrir **Reservas** | Ve solo sus reservas |
| 2 | Estudiante | Reservar un equipo en un horario futuro | Queda "en revisión", pendiente del docente |
| 3 | Estudiante | Reservar el mismo equipo en un horario que se cruza | Mensaje de equipo no disponible |
| 4 | Docente | **Aprobaciones** → aprobar la reserva | Pasa a la fase del jefe de laboratorio |
| 5 | Jefe de laboratorio | Aprobar | Pasa a la fase del técnico |
| 6 | Técnico de laboratorio | Aprobar | Reserva aceptada |
| 7 | Estudiante | **Préstamos** → iniciar uso con foto (en el horario reservado) | Equipo "En préstamo" en el catálogo |
| 8 | Estudiante | Devolver con foto | Equipo "En mantenimiento" |
| 9 | Técnico de laboratorio | **Mantenimiento** → revisión con foto y comentario | Equipo "Disponible" |
| 10 | Técnico de laboratorio | **Reportes** → exportar Excel | Archivo con 4 hojas |
| 11 | Jefe de laboratorio | **Catálogo** → crear, editar y deshabilitar un equipo | Cambios visibles sin recargar en otra pestaña (SSE) |
| 12 | Cualquiera | **Mi perfil** → cambiar contraseña | Cierra la sesión y entra con la nueva clave |
| 13 | Técnico | **Mi perfil** → **Firma electrónica** → cargar `tecnico.p12` con una contraseña equivocada | Mensaje "La contraseña no coincide…" y no se guarda |
| 14 | Técnico | Cargar `tecnico.p12` con `Prueba2026!` | Muestra titular, cédula y vigencia |
| 15 | Técnico | **Documentos** → **Generar** en la reserva aceptada | Se abre el PDF con folio `SAP-AAAA-NNNNN`, tabla de aprobaciones y QR |
| 16 | Técnico | **Seleccionar espacio** → clic en el recuadro izquierdo → contraseña | Aparece la firma con QR y "Firmado electrónicamente por" |
| 17 | Jefe de laboratorio | Cargar `jefe.p12`, abrir el documento y firmar el recuadro derecho | Estado "Firmado" |
| 18 | Cualquiera | Escanear el QR o pulsar **Verificar** | Página pública con las dos firmas "Íntegra" |
| 19 | Jefe o técnico | Escribir 5 veces una contraseña equivocada al firmar | La sexta vez responde que espere 10 minutos |
| 20 | Técnico | **Catálogo** → nuevo equipo eligiendo categoría, laboratorio, puesto libre, fecha de ingreso y responsable (jefe o técnico) | **Reportes** → *Horas de uso y vida útil* muestra sus horas desde esa fecha; el detalle del equipo muestra su responsable |
| 21 | Técnico | **Laboratorios** → **Nuevo laboratorio** (por ejemplo 4 filas y 6 columnas) | Aparece su tarjeta con 0 de 24 puestos ocupados |
| 22 | Técnico | Entrar al laboratorio y hacer clic en un puesto libre → elegir un equipo | El equipo aparece en ese puesto con su código, nombre y responsable; su ubicación pasa a ser el laboratorio |
| 23 | Técnico | Hacer clic en varios equipos | Quedan marcados y abajo aparece la barra con la cantidad y sus códigos |
| 24 | Técnico | Reducir el laboratorio a menos filas de las que están ocupadas | Mensaje que pide mover primero los equipos |
| 25 | Estudiante o docente | Abrir **Laboratorios** | Ve las tarjetas y la cuadrícula, pero no puede modificar nada |
| 26 | Técnico | Seleccionar dos equipos → **Trasladar** → elegir otro laboratorio y escribir el motivo | Los equipos pasan a los primeros puestos libres del destino y aparece el aviso del acta ATR-… generada |
| 27 | Técnico | **Documentos** → abrir el acta | El PDF lista cada equipo con su ubicación y puesto, su responsable y dónde queda; tiene dos espacios de firma |
| 28 | Técnico y jefe | Firmar el acta: primero el técnico (izquierda), después el jefe (derecha) | El acta queda «Firmada» y la verificación por QR o folio la muestra íntegra |
| 29 | Técnico | Seleccionar equipos → **Enviar a mantenimiento** | Quedan en amarillo en la cuadrícula y aparecen en **Mantenimiento**; se genera el acta AMT-… |
| 30 | Técnico | Seleccionar equipos → **Cambiar responsable** | Todos muestran el nuevo responsable (solo se puede elegir al jefe o a un técnico) y se genera el acta ACR-… |
| 31 | Técnico | Seleccionar equipos → **Dar de baja** | Salen del laboratorio, quedan dados de baja y se genera el informe IBJ-… |
| 32 | Técnico | Intentar una acción con un equipo en préstamo (baja) o ya en mantenimiento | Mensaje con el código del equipo que no cumple; no se cambia ninguno |
| 33 | Estudiante o docente | **Catálogo** → abrir un equipo → **Reportar daño** (gravedad, descripción y foto opcional) | Mensaje de reporte enviado; abajo en el catálogo aparece en «Mis reportes de daño» como Pendiente |
| 34 | Técnico | **Mantenimiento** → *Reportes de daño* → **A mantenimiento** | El equipo pasa a mantenimiento, se genera su acta AMT-… y el reporte queda «En mantenimiento» |
| 35 | Técnico | Registrar la revisión de ese equipo | El reporte pasa solo a «Resuelto» y el estudiante lo ve así |
| 36 | Técnico | Otro reporte → **Descartar** con un motivo | Queda «Descartado» con la observación, visible también para quien reportó |
| 37 | Técnico o jefe | **Catálogo** → abrir un equipo → **Ver historial** | Línea de tiempo con ingreso, préstamos y devoluciones, revisiones, reportes de daño y acciones, cada una con quién la hizo y el folio de su documento |
| 38 | Técnico | Firmar un documento eligiendo **No mostrar firma** | El recuadro queda vacío, el panel *Firmas* dice «sin sello visible» y **Verificar** muestra la firma íntegra |
| 39 | Jefe | Firmar el mismo documento con **Mostrar firma** | Su recuadro muestra el sello con QR, nombre y fecha; el documento queda «Firmado» |
| 40 | Técnico o jefe | En **Inicio**, *Estadísticas de uso*: cambiar entre *Todos los equipos*, *Un laboratorio* y *Equipos elegidos* | Se actualizan las horas de uso, préstamos, revisiones, reportes de daño, vida útil y el gráfico de préstamos de los últimos 6 meses |
| 41 | Técnico o jefe | Crear un equipo con fecha de ingreso de hace más de 5 años y abrir **Inicio** | Aparece el *Aviso de vida útil* con el equipo marcado |
| 42 | Técnico o jefe | En el aviso, **Generar informe de baja** con un motivo | El equipo queda dado de baja, se genera el informe IBJ y el aviso ya no lo muestra |
| 43 | Técnico | En **Agregar equipo**, abrir *Categoría*, *Responsable* y *Ubicación (laboratorio)* | Las tres son listas para elegir; *Responsable* muestra solo al jefe y a los técnicos; al elegir el laboratorio, *Puesto* muestra solo los puestos libres |
| 44 | Técnico | Registrar otro equipo en un puesto que ya está ocupado | Mensaje «El puesto … ya está ocupado. Elige otro.» |
| 45 | Técnico | **Modificar** un equipo que está en un laboratorio | La ubicación aparece bloqueada con su laboratorio y puesto; para moverlo se usa **Trasladar** en Laboratorios |
| 46 | Técnico o jefe | En **Laboratorios**, abrir uno → **Modificar** → elegir una foto → **Guardar cambios** | La foto aparece en el laboratorio y en su tarjeta |
| 47 | Técnico o jefe | Modificar el mismo laboratorio sin elegir foto; luego volver a entrar y usar **Quitar foto** | La primera vez conserva la foto; después la tarjeta vuelve a mostrar el ícono |
| 48 | Docente o estudiante | Abrir **Laboratorios** | Ve las fotos, pero no los botones para crear o modificar |
| 49 | Técnico o jefe | En **Agregar equipo**, elegir la categoría *Computadoras* o *Laptops* y dejar vacío *Código de la universidad* o *Número de serie* | No deja guardar: en computadoras y laptops los dos códigos son obligatorios (en otras categorías son opcionales) |
| 50 | Técnico o jefe | Registrar otra computadora con un número de serie ya usado | Mensaje «El número de serie … ya está registrado en ESC-…» |
| 51 | Cualquiera | En **Catálogo**, buscar por el número de serie o por el código de la universidad y abrir el equipo | Aparece ese equipo y su ficha muestra los dos códigos |
| 52 | Técnico o jefe | En **Laboratorios**, abrir uno que tenga equipos | El botón **Deshabilitar** está bloqueado: primero hay que dejarlo vacío |
| 53 | Técnico o jefe | Abrir un laboratorio vacío → **Deshabilitar** y confirmar | Su tarjeta dice «Deshabilitado» y ya no aparece al agregar un equipo ni al trasladar |
| 54 | Técnico o jefe | Abrir ese laboratorio → **Habilitar** | Vuelve a aparecer en las listas y acepta equipos |
| 55 | Jefe | Seleccionar equipos → **Trasladar**, abrir el acta ATR-… y firmar a la izquierda | El espacio derecho dice «Aprobado por: Técnico de laboratorio» y el jefe no puede firmarlo |
| 56 | Técnico | Firmar a la derecha el acta del caso 55 | El acta queda «Firmada»: la elaboró el jefe y la aprobó el técnico |

## 4. Pruebas de resiliencia

Sirven para mostrar las características de los microservicios que vimos en las diapositivas.

| Prueba | Comando | Qué debe pasar |
|---|---|---|
| Un servicio cae | `docker compose stop reportes` | Reportes responde 503 con mensaje claro y el resto del sistema sigue funcionando |
| Catálogo cae | `docker compose stop catalogo` | Mis reservas se siguen mostrando con la copia local del equipo |
| Estado general | abrir `/api/v1/health` con un servicio detenido | `status: degradado` y ese servicio como `caido` |
| Recuperación | `docker compose start reportes catalogo` | Todo vuelve a funcionar sin reiniciar nada más. Las pantallas pueden tardar hasta 15 s: es el Circuit Breaker, que espera ese tiempo antes de volver a probar el servicio |
| Logs con correlación | `docker compose logs gateway` | Cada petición tiene método, ruta, código, tiempo y `correlacion=` |
| Mensajes en cola (RabbitMQ) | `docker compose stop reportes`, iniciar sesión varias veces y abrir [localhost:15672](http://localhost:15672) → **Queues** | La cola `reportes.auditoria` acumula los mensajes; al hacer `docker compose start reportes` se vacía y la bitácora queda completa |
| Broker caído | `docker compose stop rabbitmq` y usar la aplicación | Todo sigue funcionando; los avisos en tiempo real se pausan y vuelven con `docker compose start rabbitmq` |
| Despliegue independiente | cambiar un servicio y `docker compose up --build -d reportes` | Solo se reconstruye ese servicio |

## 5. Registrar resultados y aprobar

1. Si algo falla, crea un **Issue** en GitHub con estos datos: servicio, pasos para reproducirlo, resultado esperado y resultado obtenido (con captura o respuesta de Postman).
2. Si todo pasa, sube tus evidencias (capturas o el reporte de Postman exportado) a tu rama:

   ```sh
   git add .
   git commit -m "Pruebas de integración de los microservicios"
   git push -u origin test-integracion
   ```

3. En GitHub, abre un **Pull Request** de `test-integracion` hacia `test`. Revisa los cambios, comenta y aprueba (**Review changes → Approve**) antes del merge.
4. Cuando `test` esté aprobado, abre el Pull Request de `test` hacia `main`.

GitHub Actions ejecuta en cada push las pruebas de los 9 componentes (frontend, gateway y 7 servicios). Revisa en la pestaña **Actions** que estén en verde antes de aprobar.
