"""Presupuesto mensual de UniEquipos en AWS y Azure.

Precios en USD, región AWS us-east-1 (N. Virginia) y Azure East US, consultados el 15/12/2026 en:
- AWS Price List (archivos de precios de la AWS Pricing Calculator y de Savings Plans).
- Azure Retail Prices API (https://prices.azure.com/api/retail/prices).

Uso: python3 docs/nube/calculo_presupuesto.py
"""
H = 730            # horas por mes
SEG = H * 3600     # segundos por mes
GB_SALIDA = 30     # GB al mes hacia Internet (dentro de los 100 GB gratis de ambas nubes)

def fila(nombre, aws, azure, nota=""):
    return (nombre, round(aws, 2), round(azure, 2), nota)

# ---------------- Escenario A: IaaS, una VM con Docker Compose ----------------
A = [
    fila("Máquina virtual 2 vCPU / 8 GB (t3.large / B2ms)", 0.0832 * H, 0.0832 * H),
    fila("Disco SSD 64 GB (EBS gp3 / Standard SSD E6)", 64 * 0.08, 4.80),
    fila("IP pública fija", 0.005 * H, 0.005 * H),
    fila(f"Transferencia de salida ({GB_SALIDA} GB)", 0, 0, "100 GB/mes gratis"),
]
A_total = (sum(f[1] for f in A), sum(f[2] for f in A))
vm_1a = (0.0522 * H, 0.0560352 * H)    # EC2 Instance Savings Plan 1 año / Azure Savings Plan 1 año
vm_3a = (0.0359 * H, 0.03748992 * H)
A_1a = (A_total[0] - A[0][1] + vm_1a[0], A_total[1] - A[0][2] + vm_1a[1])
A_3a = (A_total[0] - A[0][1] + vm_3a[0], A_total[1] - A[0][2] + vm_3a[1])

# ---------------- Escenario B: contenedores y servicios administrados ----------------
# 9 contenedores: gateway 0.5 vCPU / 1 GB y 8 de 0.25 vCPU / 0.5 GB (web + 7 servicios)
vcpu, mem = 0.5 + 8 * 0.25, 1 + 8 * 0.5
fargate = vcpu * 0.04048 * H + mem * 0.004445 * H
# Azure Container Apps: 20 % del tiempo atendiendo peticiones y 80 % en reposo; descuenta la cuota gratis mensual
aca = (0.2 * vcpu * SEG * 0.000024 + 0.8 * vcpu * SEG * 0.000003 + mem * SEG * 0.000003) - (180000 * 0.000024 + 360000 * 0.000003)
# RabbitMQ en Azure: no hay servicio administrado, va como un contenedor más (0.5 vCPU / 1 GB)
rabbit_aca = 0.2 * 0.5 * SEG * 0.000024 + 0.8 * 0.5 * SEG * 0.000003 + 1 * SEG * 0.000003
B = [
    fila(f"Contenedores ({vcpu:g} vCPU / {mem:g} GB en total)", fargate, aca, "Fargate / Container Apps"),
    fila("Balanceador de carga (ALB) e IP pública", 0.0225 * H + 1 * 0.008 * H + 2 * 0.005 * H, 0, "En Azure lo incluye Container Apps"),
    fila("IP públicas de las 9 tareas (para descargar imágenes)", 9 * 0.005 * H, 0, "AWS cobra cada IPv4 pública"),
    fila("MySQL administrado (identidad_db y reportes_db)", 0.016 * H + 20 * 0.115, 0.017 * H + 20 * 0.115, "db.t4g.micro / B1ms, 20 GB"),
    fila("PostgreSQL administrado (reservas_db y prestamos_db)", 0.016 * H + 20 * 0.115, 0.017 * H + 32 * 0.115, "db.t4g.micro / B1ms; Azure exige 32 GB"),
    fila("MongoDB compatible (catalogo_db)", 0.07566 * H + 10 * 0.10, 0.0191 * H + 32 * 0.115, "DocumentDB t4g.medium / DocumentDB vCore 1 vCore"),
    fila("RabbitMQ", 0.02704 * H + 1 * 0.10, rabbit_aca, "Amazon MQ mq.t3.micro / contenedor"),
    fila("Disco compartido para SQLite (1 GB)", 1 * 0.30, 1 * 0.0287, "EFS / Azure Files"),
    fila(f"Transferencia de salida ({GB_SALIDA} GB)", 0, 0, "100 GB/mes gratis"),
]
B_total = (sum(f[1] for f in B), sum(f[2] for f in B))
fargate_1a = vcpu * 0.032384 * H + mem * 0.003556 * H
B_1a = (B_total[0] - fargate + fargate_1a, B_total[1])

def tabla(filas, total):
    print("| Componente | AWS | Azure | Nota |\n|---|---:|---:|---|")
    for n, a, z, nota in filas:
        print(f"| {n} | ${a:,.2f} | ${z:,.2f} | {nota} |")
    print(f"| **Total mensual** | **${total[0]:,.2f}** | **${total[1]:,.2f}** | |")

print("ESCENARIO A"); tabla(A, A_total)
print(f"A con compromiso 1 año: AWS ${A_1a[0]:.2f} / Azure ${A_1a[1]:.2f}  | 3 años: AWS ${A_3a[0]:.2f} / Azure ${A_3a[1]:.2f}")
print(f"A anual: pago por uso AWS ${A_total[0]*12:,.2f} / Azure ${A_total[1]*12:,.2f}; 1 año AWS ${A_1a[0]*12:,.2f} / Azure ${A_1a[1]*12:,.2f}")
print("\nESCENARIO B"); tabla(B, B_total)
print(f"B con Savings Plan 1 año en Fargate: AWS ${B_1a[0]:.2f}; anual pago por uso AWS ${B_total[0]*12:,.2f} / Azure ${B_total[1]*12:,.2f}")
print(f"\nDetalle: fargate={fargate:.2f} fargate_1a={fargate_1a:.2f} aca={aca:.2f} rabbit_aca={rabbit_aca:.2f}")
print(f"Variante ARM t4g.large: ${0.0672*H:.2f}/mes; Variante 4 GB t3.medium/B2s: ${0.0416*H:.2f}")
