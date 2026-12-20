# UniEquipos en la nube: arquitectura y presupuesto

Este documento responde cuánto costaría poner UniEquipos en la nube y qué opción conviene, comparando **AWS** con **Azure**. Es un análisis: no se desplegó nada en la nube.

Cubre los temas de la Unidad 2 sobre computación en la nube, modelos de servicio, factores de costo, modelos de pago, CapEx frente a OpEx y estimación de recursos.

- **Fecha de los precios:** 15 de diciembre de 2026, en dólares (USD).
- **Regiones:** AWS `us-east-1` (Norte de Virginia) y Azure `East US`. Son las regiones más baratas de cada proveedor y están en el mismo lugar, así que la comparación es justa.
- **Fuentes:** los archivos de precios de AWS (los que usa la [AWS Pricing Calculator](https://calculator.aws/)) y la [API de precios de Azure](https://prices.azure.com/api/retail/prices) (la que usa la [Azure Pricing Calculator](https://azure.microsoft.com/en-us/pricing/calculator/)).
- **Cálculos:** [`docs/nube/calculo_presupuesto.py`](nube/calculo_presupuesto.py). Si cambia un precio, se corrige ahí y se vuelve a ejecutar.

## 1. Computación en la nube y modelos de servicio

La computación en la nube permite usar servidores, bases de datos, redes y almacenamiento por Internet, pagando por lo que se consume y sin comprar equipos. Para UniEquipos, esto aplica a cada modelo de servicio así:

| Modelo | Qué administra el proveedor | Qué administramos nosotros | Ejemplo en UniEquipos |
|---|---|---|---|
| **IaaS** (infraestructura) | El hardware, la red y la virtualización | El sistema operativo, Docker, las bases y la aplicación | Una máquina virtual con nuestro `compose.yaml` (escenario A) |
| **PaaS / CaaS** (plataforma o contenedores) | Además, el sistema operativo, el escalado y las bases de datos | Solo las imágenes de los servicios y su configuración | AWS Fargate o Azure Container Apps con bases administradas (escenario B) |
| **SaaS** (software) | Todo | Solo el uso | GitHub y GitHub Actions, que ya usamos para el código y el CI |

## 2. Estimación de recursos

### Componentes de la solución

Frontend (Nginx + React), API Gateway (Spring Boot), 8 microservicios, 3 motores de base de datos (MySQL, PostgreSQL, MongoDB) más SQLite, el broker RabbitMQ y el almacenamiento de fotos, que hoy está dentro de las bases.

### Requisitos funcionales (volumen esperado)

| Dato | Supuesto | De dónde sale |
|---|---|---|
| Usuarios | Unos 400 estudiantes, 25 docentes y 2 responsables de laboratorio | Una carrera completa; hoy hay 18 cuentas de prueba |
| Usuarios al mismo tiempo | Unos 60 en las horas de más uso (inicio de semestre) | Supuesto |
| Préstamos | Unos 250 al mes | Unos 10 por día de clases |
| Fotos | 3 por préstamo (inicio, devolución y revisión), de unos 600 KB cada una | Tamaño medido en las pruebas |
| Crecimiento de datos | Unos 0,45 GB al mes y 5,4 GB al año, casi todo en fotos | 250 × 3 × 0,6 MB |
| Tráfico hacia Internet | Unos 30 GB al mes | Pantallas, fotos y archivos de Excel |

### Requisitos no funcionales (atributos de calidad)

| Atributo | Lo que necesita UniEquipos |
|---|---|
| Disponibilidad | Que funcione todos los días, pero una caída corta en la noche no es crítica. Basta con 99,5 % |
| Escalabilidad | La carga es baja y predecible; solo sube al inicio del semestre |
| Rendimiento | Respuestas de la API en menos de 1 segundo para unos 60 usuarios al mismo tiempo |
| Seguridad | HTTPS, sesiones JWT, bases sin acceso público y respaldos |

### Consumo medido

Con `docker stats` se midió el sistema completo en reposo: unos **1,4 GB de RAM** y menos del 5 % de CPU. Lo que más consume es el gateway (Java, unos 300 MB) y MySQL (unos 460 MB). Las bases ocupan menos de 1 GB en disco.

Con esa medición se eligió una máquina de **2 vCPU y 8 GB de RAM** para el escenario A. Deja margen para picos de uso, para construir las imágenes en el servidor y para que la base crezca varios años.

## 3. Escenarios de arquitectura

### Escenario A: IaaS, una máquina virtual

Se instala Docker en una máquina virtual y se ejecuta el mismo `compose.yaml` del proyecto. Es la opción más parecida a lo que ya funciona en desarrollo.

```mermaid
flowchart LR
    U[Navegador] -->|HTTPS| IP[IP pública]
    subgraph VM["Máquina virtual 2 vCPU / 8 GB · Docker Compose"]
        W[web Nginx] --> G[gateway]
        G --> S[8 microservicios]
        S --> DB[(MySQL · PostgreSQL · MongoDB · SQLite)]
        S --> MQ[RabbitMQ]
    end
    IP --> W
    VM --- D[(Disco SSD 64 GB)]
```

| Pieza | AWS | Azure |
|---|---|---|
| Máquina virtual | EC2 `t3.large` (2 vCPU, 8 GB) | VM `Standard_B2ms` (2 vCPU, 8 GB) |
| Disco | EBS gp3 de 64 GB | Standard SSD E6 de 64 GB |
| Red | IPv4 pública fija | IPv4 pública estándar estática |

### Escenario B: contenedores y servicios administrados (PaaS / CaaS)

Cada microservicio corre como un contenedor administrado y las bases las administra el proveedor (respaldos, parches y monitoreo incluidos). Es la arquitectura "de manual" para microservicios, pero tiene más piezas que pagar.

```mermaid
flowchart LR
    U[Navegador] -->|HTTPS| LB[Balanceador / Ingress]
    LB --> W[web] --> G[gateway]
    G --> I[identidad] & C[catalogo] & R[reservas] & P[prestamos] & M[mantenimiento] & RP[reportes] & N[notificaciones]
    I --> MY[(MySQL administrado)]
    RP --> MY
    R --> PG[(PostgreSQL administrado)]
    P --> PG
    C --> MO[(MongoDB compatible)]
    M --> FS[(Disco compartido SQLite)]
    I & C & R & P & M -.eventos.-> MQ[RabbitMQ]
    MQ -.-> RP & N
```

| Pieza | AWS | Azure |
|---|---|---|
| Contenedores (9) | ECS con **Fargate**: gateway 0,5 vCPU / 1 GB; los otros 8, 0,25 vCPU / 0,5 GB | **Container Apps** (consumo) con las mismas medidas |
| Entrada HTTPS | Application Load Balancer | Ingress incluido en Container Apps |
| MySQL (identidad_db y reportes_db) | RDS `db.t4g.micro`, 20 GB | Azure Database for MySQL Flexible `B1ms`, 20 GB |
| PostgreSQL (reservas_db y prestamos_db) | RDS `db.t4g.micro`, 20 GB | Azure Database for PostgreSQL Flexible `B1ms`, 32 GB (el mínimo) |
| MongoDB (catalogo_db) | Amazon DocumentDB `db.t4g.medium` (el más pequeño) | Azure DocumentDB (MongoDB vCore) de 1 vCore, 32 GB |
| RabbitMQ | Amazon MQ `mq.t3.micro` | Contenedor en Container Apps (Azure no tiene RabbitMQ administrado) |
| SQLite de Mantenimiento | EFS de 1 GB | Azure Files de 1 GB |

## 4. Factores que influyen en el costo

| Factor | En UniEquipos |
|---|---|
| **Cómputo** (vCPU, RAM y tiempo encendido) | Es el costo más alto en ambos escenarios. El sistema está encendido 730 horas al mes |
| **Almacenamiento** | Bajo: menos de 10 GB el primer año. El disco mínimo que exige cada servicio pesa más que los datos reales |
| **Transferencia de datos** | Unos 30 GB al mes de salida. Ambas nubes regalan los primeros 100 GB al mes, así que cuesta $0 |
| **Bases de datos administradas** | Se paga por tamaño de instancia y almacenamiento. En AWS, MongoDB (DocumentDB) no tiene una instancia pequeña y es lo más caro |

## 5. Costos mensuales

### Escenario A: una máquina virtual (pago por uso)

| Componente | AWS | Azure |
|---|---:|---:|
| Máquina virtual 2 vCPU / 8 GB (t3.large / B2ms) | $60,74 | $60,74 |
| Disco SSD 64 GB (EBS gp3 / Standard SSD E6) | $5,12 | $4,80 |
| IP pública fija | $3,65 | $3,65 |
| Transferencia de salida (30 GB; los primeros 100 GB son gratis) | $0,00 | $0,00 |
| **Total mensual** | **$69,51** | **$69,19** |

### Escenario B: contenedores y servicios administrados (pago por uso)

| Componente | AWS | Azure | Nota |
|---|---:|---:|---|
| Contenedores (2,5 vCPU / 5 GB en total) | $90,10 | $81,32 | En Azure se supone 20 % del tiempo atendiendo y 80 % en reposo (más barato), y se descuenta la cuota gratis mensual |
| Balanceador de carga e IP pública | $29,57 | $0,00 | En Azure el ingress viene incluido |
| IP públicas de las 9 tareas | $32,85 | $0,00 | AWS cobra cada IPv4 pública; con NAT Gateway saldría parecido |
| MySQL administrado | $13,98 | $14,71 | |
| PostgreSQL administrado | $13,98 | $16,09 | Azure exige 32 GB como mínimo |
| MongoDB compatible | $56,23 | $17,62 | DocumentDB de AWS no tiene una instancia más pequeña |
| RabbitMQ | $19,84 | $17,34 | |
| Disco compartido para SQLite | $0,30 | $0,03 | |
| **Total mensual** | **$256,85** | **$147,11** | |

## 6. Modelos de costo: pago por uso frente a compromiso

| Modelo | Escenario A en AWS | Escenario A en Azure | Escenario B en AWS | Escenario B en Azure |
|---|---:|---:|---:|---:|
| **Pago por uso** (*Pay-As-You-Go*), mensual | $69,51 | $69,19 | $256,85 | $147,11 |
| **Compromiso de 1 año** (*Savings Plan*), mensual | $46,88 | $49,36 | $238,83 | — |
| **Compromiso de 3 años**, mensual | $34,98 | $35,82 | — | — |
| Pago por uso, **anual** | $834,12 | $830,28 | $3.082,20 | $1.765,32 |
| Compromiso de 1 año, **anual** | $562,51 | $592,27 | $2.865,96 | — |

- El compromiso (*Savings Plan* en ambas nubes) se aplica a la máquina virtual o a los contenedores. Es la **reserva de capacidad** de las diapositivas: menos costo a largo plazo para una demanda estable.
- En el escenario A, comprometerse un año ahorra un **33 %** en AWS y un **29 %** en Azure. A 3 años el ahorro pasa del 48 %.
- En AWS, la variante con procesador ARM (`t4g.large`, Graviton) baja la máquina de $60,74 a **$49,06** al mes. Las imágenes del proyecto funcionan en ARM porque se desarrollaron en una Mac con chip Apple.
- **Suscripción** sería contratar un servicio con precio fijo, como GitHub. No aplica a la infraestructura, que se cobra por consumo.

## 7. CapEx frente a OpEx

| | CapEx: servidor propio en la universidad | OpEx: nube (escenario A, compromiso de 1 año) |
|---|---|---|
| Inversión inicial | Servidor de torre (unos $2.000) y UPS (unos $300) | $0 |
| Costo mensual | Energía: 150 W × 730 h ≈ 110 kWh ≈ $11 (a $0,10/kWh) | $46,88 en AWS o $49,36 en Azure |
| Total en 3 años | ≈ **$2.700** (≈ $75 al mes) | ≈ **$1.690** en AWS o **$1.780** en Azure |
| Quién lo mantiene | El personal de la universidad: hardware, repuestos, respaldos, seguridad física | El proveedor mantiene el hardware; el equipo solo administra la máquina virtual |
| Escalabilidad | Hay que comprar otro equipo | Se cambia el tamaño de la máquina en minutos |

*Los precios del servidor, la UPS y la energía son referenciales y hay que cotizarlos. Aun así, aunque el servidor costara la mitad, la nube sigue siendo competitiva por el mantenimiento que se ahorra.*

## 8. Comparación y recomendación

| Criterio | AWS | Azure |
|---|---|---|
| Escenario A (una máquina virtual) | Prácticamente igual: $69,51 al mes. Con compromiso o con ARM sale un poco más barato | Prácticamente igual: $69,19 al mes |
| Escenario B (servicios administrados) | $256,85 al mes. Lo encarecen DocumentDB, el balanceador y las IP públicas | **$147,11 al mes**, un 43 % menos |
| RabbitMQ administrado | Sí (Amazon MQ) | No. Hay que correrlo como contenedor o cambiar a Service Bus, que obliga a cambiar el código |
| Beneficio académico | Créditos para cuentas nuevas (revisar condiciones vigentes) | Azure for Students: $100 de crédito por 12 meses, sin tarjeta |

**Recomendación:**

1. **Empezar con el escenario A** (una máquina virtual con Docker Compose). Cuesta unos **$47–$50 al mes** con compromiso de 1 año (menos de **$600 al año**), es el mismo `compose.yaml` que ya está probado y alcanza de sobra para una carrera: hoy el sistema usa 1,4 GB de los 8 GB.
   - Para la universidad, **Azure** es más práctico por el crédito de estudiante, que cubre unos 2 meses de pago por uso.
   - Si se busca el menor costo a largo plazo, **AWS con `t4g.large`** y Savings Plan es lo más barato.
2. **Pasar al escenario B** solo si el sistema crece a varias facultades o se necesita alta disponibilidad (contenedores repetidos, bases con réplica). En ese caso conviene **Azure**: cuesta casi la mitad, sobre todo porque su MongoDB administrado tiene una instancia pequeña.
3. Mientras se use una sola máquina virtual, hay que activar los **respaldos automáticos** de la base (snapshots del disco) y renovar el certificado HTTPS. Esos costos son pequeños y no se incluyeron en las tablas.

## 9. Cómo reproducir los cálculos en las calculadoras

Las tablas salen de los mismos precios que usan las calculadoras oficiales. Para verlo en ellas y tomar capturas:

**AWS Pricing Calculator** ([calculator.aws](https://calculator.aws/)) → *Create estimate*, región *US East (N. Virginia)*:
1. **Amazon EC2:** Linux, `t3.large`, 730 horas al mes, con *On-Demand* y luego con *Savings Plans 1 year No upfront*. EBS gp3 de 64 GB.
2. **Amazon VPC:** 1 dirección IPv4 pública.
3. Para el escenario B se agregan **AWS Fargate** (Linux x86, 2,5 vCPU y 5 GB, 730 horas), **Elastic Load Balancing** (ALB, 1 LCU), **Amazon RDS for MySQL** y **for PostgreSQL** (`db.t4g.micro`, Single-AZ, 20 GB gp3), **Amazon DocumentDB** (`db.t4g.medium`, 10 GB) y **Amazon MQ** (RabbitMQ, `mq.t3.micro`).

**Azure Pricing Calculator** ([azure.microsoft.com/pricing/calculator](https://azure.microsoft.com/en-us/pricing/calculator/)), región *East US*:
1. **Virtual Machines:** Linux, `B2ms`, 730 horas, con *Pay as you go* y luego con *Savings plan 1 year*. **Managed Disks:** Standard SSD E6. **IP Addresses:** 1 estática estándar.
2. Para el escenario B se agregan **Container Apps** (consumo, 3 vCPU y 6 GiB contando RabbitMQ), **Azure Database for MySQL** y **for PostgreSQL** (Flexible Server, Burstable `B1ms`) y **Azure DocumentDB** (Burstable, 1 vCore).

Las calculadoras de [Google Cloud](https://cloud.google.com/products/calculator) y de [Oracle Cloud](https://www.oracle.com/cloud/cost-estimator.html) se usan igual si se quiere sumar otro proveedor a la comparación.

## 10. Supuestos y límites del análisis

- Los precios son de lista en USD, sin impuestos y sin descuentos institucionales. Cambian con el tiempo; por eso se dejó el script para recalcular.
- Todo está encendido las 730 horas del mes. Si el sistema se apagara de noche, el escenario B en Container Apps bajaría todavía más.
- En Azure Container Apps se supuso que cada contenedor atiende peticiones el 20 % del tiempo. Si estuvieran activos todo el tiempo, los contenedores costarían unos $191 en lugar de $81.
- No se incluyeron dominio, certificado HTTPS (puede ser gratuito con Let's Encrypt), monitoreo avanzado ni respaldos fuera de la región.
- El escenario B no cambia el código. Las bases administradas reciben los mismos usuarios y bases de datos que hoy crean los scripts de `docker/`.
