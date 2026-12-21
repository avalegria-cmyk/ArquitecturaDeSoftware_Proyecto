"""Genera con ReportLab los PDF firmables: la «Solicitud aprobada de préstamo de equipo» y las
actas de acciones sobre equipos (mantenimiento, traslado, cambio de responsable y baja).

Al final del documento se dibujan los espacios de firma (izquierda: quien elabora,
derecha: jefe de laboratorio). Sus coordenadas se devuelven para crear en el PDF los
campos de firma donde después se estampa cada firma electrónica.
"""
import io
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

from reportlab.graphics import renderPDF
from reportlab.graphics.barcode.qr import QrCodeWidget
from reportlab.graphics.shapes import Drawing
from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER, TA_JUSTIFY
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import cm
from reportlab.platypus import Flowable, Image, KeepTogether, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

from seguridad import ROLES as ROLES_VISIBLES

ECUADOR = ZoneInfo("America/Guayaquil")
LOGO = Path(__file__).resolve().parent.parent / "recursos" / "logo_espe.png"
GRIS_LINEA = colors.HexColor("#8c8c8c")
GRIS_FONDO = colors.HexColor("#ececec")
TEXTO = colors.HexColor("#1f1f1f")

ETAPAS = {
    "enviado": "Solicitud enviada",
    "docente": "Docente responsable",
    "jefe_laboratorio": "Jefe de laboratorio",
    "encargado_laboratorio": "Técnico de laboratorio",
}
RESULTADOS = {"completado": "Aprobado", "rechazado": "Rechazado", "pendiente": "Pendiente"}


@dataclass
class Espacio:
    """Espacio de firma: página (desde 0) y rectángulo en puntos PDF (x1, y1, x2, y2)."""
    nombre: str
    pagina: int
    caja: tuple[float, float, float, float]


ESPACIOS = [
    ("elaborado", "Elaborado por", "Técnico de laboratorio"),
    ("aprobado", "Aprobado por", "Jefe de laboratorio"),
]

_estilo = ParagraphStyle("base", fontName="Helvetica", fontSize=9.5, leading=12.5, textColor=TEXTO)
_celda = ParagraphStyle("celda", parent=_estilo, fontSize=9, leading=11.5)
_celda_b = ParagraphStyle("celda_b", parent=_celda, fontName="Helvetica-Bold")
_seccion = ParagraphStyle("seccion", parent=_estilo, fontName="Helvetica-Bold", fontSize=10, spaceBefore=10, spaceAfter=4)
_titulo = ParagraphStyle("titulo", parent=_estilo, fontName="Helvetica-Bold", fontSize=13, leading=16, alignment=TA_CENTER)
_sub = ParagraphStyle("sub", parent=_estilo, fontSize=9, alignment=TA_CENTER, textColor=colors.HexColor("#444444"))
_parrafo = ParagraphStyle("parrafo", parent=_estilo, alignment=TA_JUSTIFY)


def _fecha(valor: str | None, con_hora: bool = True) -> str:
    if not valor:
        return "—"
    fecha = datetime.fromisoformat(valor.replace("Z", "+00:00")).astimezone(ECUADOR)
    return fecha.strftime("%d/%m/%Y %H:%M" if con_hora else "%d/%m/%Y")


def _hora(valor: str | None) -> str:
    if not valor:
        return "—"
    return datetime.fromisoformat(valor.replace("Z", "+00:00")).astimezone(ECUADOR).strftime("%H:%M")


def _p(texto, estilo=_celda) -> Paragraph:
    return Paragraph(str(texto).replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;"), estilo)


def _tabla(filas, anchos, encabezado=True, etiquetas=False) -> Table:
    tabla = Table(filas, colWidths=anchos, hAlign="LEFT")
    estilo = [
        ("GRID", (0, 0), (-1, -1), 0.6, GRIS_LINEA),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("TOPPADDING", (0, 0), (-1, -1), 4),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
        ("LEFTPADDING", (0, 0), (-1, -1), 6),
    ]
    if encabezado:
        estilo.append(("BACKGROUND", (0, 0), (-1, 0), GRIS_FONDO))
    if etiquetas:
        estilo.append(("BACKGROUND", (0, 0), (0, -1), GRIS_FONDO))
    tabla.setStyle(TableStyle(estilo))
    return tabla


class BloqueFirmas(Flowable):
    """Dos recuadros de firma lado a lado. Al dibujarse guarda su posición real en la página."""

    ALTO_CAJA = 2.6 * cm

    def __init__(self, ancho: float, registro: list[Espacio], etiquetas: list[tuple[str, str, str]] | None = None):
        super().__init__()
        self.ancho = ancho
        self.registro = registro
        self.etiquetas = etiquetas or ESPACIOS
        self.ancho_caja = (ancho - 2 * cm) / 2

    def wrap(self, *_):
        return self.ancho, self.ALTO_CAJA + 1.4 * cm

    def draw(self):
        c = self.canv
        base_x, base_y = c.absolutePosition(0, 0)
        y_caja = 1.4 * cm
        for i, (nombre, accion, rol) in enumerate(self.etiquetas):
            x = i * (self.ancho_caja + 2 * cm)
            # Línea de firma y leyendas debajo del recuadro.
            c.setStrokeColor(GRIS_LINEA)
            c.setDash(2, 2)
            c.rect(x, y_caja, self.ancho_caja, self.ALTO_CAJA, stroke=1, fill=0)
            c.setDash()
            c.setStrokeColor(TEXTO)
            c.line(x, y_caja - 0.15 * cm, x + self.ancho_caja, y_caja - 0.15 * cm)
            c.setFillColor(TEXTO)
            c.setFont("Helvetica-Bold", 9)
            c.drawCentredString(x + self.ancho_caja / 2, y_caja - 0.6 * cm, accion)
            c.setFont("Helvetica", 9)
            c.drawCentredString(x + self.ancho_caja / 2, y_caja - 1.05 * cm, rol)
            self.registro.append(Espacio(nombre, c.getPageNumber() - 1, (
                round(base_x + x + 2, 2), round(base_y + y_caja + 2, 2),
                round(base_x + x + self.ancho_caja - 2, 2), round(base_y + y_caja + self.ALTO_CAJA - 2, 2))))


def _qr(url: str, lado: float) -> Drawing:
    widget = QrCodeWidget(url, barBorder=0)
    x1, y1, x2, y2 = widget.getBounds()
    dibujo = Drawing(lado, lado, transform=[lado / (x2 - x1), 0, 0, lado / (y2 - y1), 0, 0])
    dibujo.add(widget)
    return dibujo


def _armar(folio: str, url_verificacion: str, emitido: datetime, titulo_pdf: str, titulo: str,
           secciones, etiquetas=None) -> tuple[bytes, list[Espacio]]:
    """Estructura común: logo, título, folio, secciones del documento, firmas y pie con QR."""
    salida = io.BytesIO()
    margen = 2 * cm
    doc = SimpleDocTemplate(salida, pagesize=A4, leftMargin=margen, rightMargin=margen, topMargin=1.4 * cm, bottomMargin=2.2 * cm,
                            title=f"{titulo_pdf} {folio}", author="UniEquipos", subject=titulo_pdf)
    ancho = A4[0] - 2 * margen
    espacios: list[Espacio] = []

    def pie(canvas, documento):
        canvas.saveState()
        canvas.setStrokeColor(GRIS_LINEA)
        canvas.line(margen, 1.6 * cm, A4[0] - margen, 1.6 * cm)
        renderPDF.draw(_qr(url_verificacion, 1.1 * cm), canvas, margen, 0.35 * cm)
        canvas.setFont("Helvetica", 7.5)
        canvas.setFillColor(colors.HexColor("#555555"))
        canvas.drawString(margen + 1.3 * cm, 1.1 * cm, f"Folio {folio}  ·  Documento generado por UniEquipos el {emitido.astimezone(ECUADOR):%d/%m/%Y %H:%M}")
        canvas.drawString(margen + 1.3 * cm, 0.7 * cm, f"Verifique la autenticidad en: {url_verificacion}")
        canvas.drawRightString(A4[0] - margen, 0.7 * cm, f"Página {documento.page}")
        canvas.restoreState()

    encabezado = Table([[
        Paragraph(f"<b>Folio:</b> {folio}", _celda),
        Paragraph(f"<b>Fecha de emisión:</b> {emitido.astimezone(ECUADOR):%d/%m/%Y}", _celda),
    ]], colWidths=[ancho / 2, ancho / 2])
    encabezado.setStyle(TableStyle([("ALIGN", (1, 0), (1, 0), "RIGHT"), ("LEFTPADDING", (0, 0), (-1, -1), 0), ("RIGHTPADDING", (0, 0), (-1, -1), 0)]))

    historia = [
        Image(str(LOGO), width=ancho, height=ancho * 214 / 1776),
        Spacer(1, 0.25 * cm),
        Paragraph("Departamento de Ciencias de la Computación · Laboratorios de la Carrera de Tecnologías de la Información", _sub),
        Spacer(1, 0.45 * cm),
        Paragraph(titulo, _titulo),
        Spacer(1, 0.35 * cm),
        encabezado,
        *secciones(ancho),
        Spacer(1, 1.4 * cm),
        KeepTogether([BloqueFirmas(ancho, espacios, etiquetas)]),
    ]
    doc.build(historia, onFirstPage=pie, onLaterPages=pie)
    return salida.getvalue(), espacios


def solicitud_prestamo(reserva: dict, folio: str, url_verificacion: str, emitido: datetime) -> tuple[bytes, list[Espacio]]:
    """Devuelve el PDF sin firmar y la posición de los espacios de firma."""
    equipo = reserva["equipment"]
    # Línea de tiempo de Reservas: [{key, state, actor, at, note}, ...]
    eventos = {e.get("key"): e for e in reserva.get("timeline", [])}
    numero = reserva["id"]

    def secciones(ancho):
        # Cada dato en su propia celda, como pidió el docente. Fecha y hora comparten fila
        # (fecha | hora) para que el acta siga cabiendo en una página con las firmas.
        registrada = reserva.get("createdAt") or eventos.get("enviado", {}).get("at")
        b = lambda texto: _p(texto, _celda_b)
        datos = _tabla([
            [b("Nombres del solicitante"), _p(reserva["requester"]["name"]), "", ""],
            [b("Correo del solicitante"), _p(reserva["requester"].get("email") or "—"), "", ""],
            [b("Docente responsable"), _p(reserva["teacher"]["name"]), "", ""],
            [b("Correo del docente"), _p(reserva["teacher"].get("email") or "—"), "", ""],
            [b("Motivo de uso"), _p(reserva.get("purpose") or "—"), "", ""],
            [b("Fecha de inicio"), _p(_fecha(reserva["startsAt"], con_hora=False)), b("Hora de inicio"), _p(_hora(reserva["startsAt"]))],
            [b("Fecha de fin"), _p(_fecha(reserva["endsAt"], con_hora=False)), b("Hora de fin"), _p(_hora(reserva["endsAt"]))],
            [b("N.º de solicitud"), _p(numero), "", ""],
            [b("Fecha de solicitud"), _p(_fecha(registrada, con_hora=False)), b("Hora de solicitud"), _p(_hora(registrada))],
        ], [4.6 * cm, (ancho - 9.2 * cm) / 2 + 2.3 * cm, 4.6 * cm, (ancho - 9.2 * cm) / 2 - 2.3 * cm], encabezado=False, etiquetas=True)
        datos.setStyle(TableStyle(
            [("SPAN", (1, fila), (3, fila)) for fila in (0, 1, 2, 3, 4, 7)]
            + [("BACKGROUND", (2, fila), (2, fila), GRIS_FONDO) for fila in (5, 6, 8)]
        ))

        equipo_t = _tabla([
            [_p("Código", _celda_b), _p("Equipo", _celda_b), _p("Categoría", _celda_b), _p("Ubicación", _celda_b)],
            [_p(equipo["code"]), _p(equipo["name"]), _p(equipo["category"]), _p(equipo["location"])],
        ], [2.6 * cm, 6.2 * cm, 3.4 * cm, ancho - 12.2 * cm])

        filas = [[_p(t, _celda_b) for t in ("Etapa", "Responsable", "Fecha y hora", "Resultado", "Observación")]]
        for paso, etiqueta in ETAPAS.items():
            evento = eventos.get(paso, {})
            resultado = "Registrada" if paso == "enviado" and evento else RESULTADOS.get(evento.get("state", "pendiente"), "—")
            filas.append([_p(etiqueta), _p(evento.get("actor") or "—"), _p(_fecha(evento.get("at"))), _p(resultado), _p(evento.get("note") or "—")])
        aprobacion = _tabla(filas, [3.8 * cm, 4.2 * cm, 2.9 * cm, 2.2 * cm, ancho - 13.1 * cm])

        return [
            Paragraph("1. Datos de la solicitud", _seccion),
            datos,
            Paragraph("2. Equipo solicitado", _seccion),
            equipo_t,
            Paragraph("3. Proceso de aprobación", _seccion),
            aprobacion,
            Paragraph("4. Constancia", _seccion),
            Paragraph(
                f"Se deja constancia de que la solicitud N.º {numero} fue revisada y aprobada por el docente responsable, el jefe de laboratorio "
                f"y el técnico de laboratorio. El equipo se entrega para el uso indicado en el motivo y durante el periodo autorizado; "
                f"el solicitante se compromete a devolverlo en las mismas condiciones en que lo recibió. Este documento se firma "
                f"electrónicamente y su autenticidad puede comprobarse con el código QR o el folio indicado al pie de página.", _parrafo),
        ]

    return _armar(folio, url_verificacion, emitido, "Solicitud aprobada de préstamo", "SOLICITUD APROBADA DE PRÉSTAMO DE EQUIPO", secciones)


# Actas de acciones sobre equipos: título, nombre del archivo y texto de la constancia.
ACTAS = {
    "mantenimiento": ("ACTA DE ENVÍO A MANTENIMIENTO", "Acta de envío a mantenimiento",
                      "fueron retirados de uso y enviados a mantenimiento para su revisión técnica. Volverán a estar disponibles cuando el "
                      "técnico de laboratorio registre la revisión correspondiente."),
    "traslado": ("ACTA DE TRASLADO DE EQUIPOS", "Acta de traslado de equipos",
                 "fueron trasladados a la ubicación y los puestos indicados en la columna «Queda»."),
    "responsable": ("ACTA DE CAMBIO DE RESPONSABLE", "Acta de cambio de responsable",
                    "quedan bajo la responsabilidad de la persona indicada, quien responde por su custodia y buen uso desde esta fecha."),
    "baja": ("INFORME DE BAJA DE EQUIPOS", "Informe de baja de equipos",
             "fueron dados de baja del inventario de los laboratorios y retirados de sus puestos. Su historial se conserva en el sistema."),
}
ESTADOS = {"disponible": "Disponible", "prestado": "En préstamo", "mantenimiento": "En mantenimiento",
           "fuera_servicio": "Fuera de servicio", "deshabilitado": "Dado de baja"}


def _lugar(situacion: dict) -> str:
    return f"{situacion['location']} · puesto {situacion['seat']}" if situacion.get("seat") else situacion.get("location") or "—"


def _queda(accion: str, despues: dict) -> str:
    if accion == "traslado":
        return _lugar(despues)
    if accion == "responsable":
        return (despues.get("responsible") or {}).get("name") or "—"
    return ESTADOS.get(despues["status"], despues["status"])


def acta(movimiento: dict, folio: str, url_verificacion: str, emitido: datetime, rol_creador: str) -> tuple[bytes, list[Espacio]]:
    """Acta de una acción sobre uno o varios equipos, con la tabla de equipos y dos espacios de firma."""
    accion = movimiento["action"]
    titulo, titulo_pdf, constancia = ACTAS[accion]
    items = movimiento["items"]

    def secciones(ancho):
        filas = [
            [_p("Acción", _celda_b), _p(titulo_pdf)],
            [_p("Motivo", _celda_b), _p(movimiento["reason"])],
            [_p("Realizada por", _celda_b), _p(f"{movimiento['actor']['name']} ({ROLES_VISIBLES.get(movimiento['actor']['role'], movimiento['actor']['role'])})")],
            [_p("Fecha y hora", _celda_b), _p(_fecha(movimiento["at"]))],
            [_p("Cantidad de equipos", _celda_b), _p(str(len(items)))],
        ]
        if movimiento.get("lab"):
            filas.insert(2, [_p("Laboratorio de destino", _celda_b), _p(movimiento["lab"]["name"])])
        if movimiento.get("responsible"):
            filas.insert(2, [_p("Nuevo responsable", _celda_b), _p(movimiento["responsible"]["name"])])
        datos = _tabla(filas, [4.6 * cm, ancho - 4.6 * cm], encabezado=False, etiquetas=True)

        tabla = [[_p(t, _celda_b) for t in ("N.º", "Código", "Equipo", "Ubicación y puesto", "Responsable", "Queda")]]
        for n, item in enumerate(items, start=1):
            antes = item["before"]
            tabla.append([_p(n), _p(item["code"]), _p(item["name"]), _p(_lugar(antes)),
                          _p((antes.get("responsible") or {}).get("name") or "Sin responsable"), _p(_queda(accion, item["after"]))])
        equipos = _tabla(tabla, [1 * cm, 2.2 * cm, 3.8 * cm, 3.6 * cm, 3.4 * cm, ancho - 14 * cm])
        equipos.repeatRows = 1

        return [
            Paragraph("1. Datos del acta", _seccion),
            datos,
            Paragraph("2. Equipos", _seccion),
            equipos,
            Paragraph("3. Constancia", _seccion),
            Paragraph(
                f"Se deja constancia de que los {len(items)} equipo(s) detallados en la sección 2, con su código, ubicación y docente "
                f"responsable, {constancia} Este documento se firma electrónicamente y su autenticidad puede comprobarse con el código QR "
                f"o el folio indicado al pie de página.", _parrafo),
        ]

    # Aprueba siempre el otro rol: si la elaboró el jefe, la aprueba el técnico, y al revés.
    aprobador = "encargado" if rol_creador == "administrador" else "administrador"
    etiquetas = [("elaborado", "Elaborado por", ROLES_VISIBLES.get(rol_creador, rol_creador)),
                 ("aprobado", "Aprobado por", ROLES_VISIBLES.get(aprobador, aprobador))]
    return _armar(folio, url_verificacion, emitido, titulo_pdf, titulo, secciones, etiquetas)
