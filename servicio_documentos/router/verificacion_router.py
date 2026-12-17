"""Página pública de verificación a la que lleva el código QR del documento."""
import asyncio
import re
from datetime import timezone
from html import escape
from zoneinfo import ZoneInfo

from fastapi import APIRouter
from fastapi.responses import HTMLResponse, JSONResponse

from config.database import SessionLocal
from models.documento import Documento
from services import firmar

router = APIRouter(prefix="/api/v1/verification", tags=["Verificación"])
ECUADOR = ZoneInfo("America/Guayaquil")
FOLIO = re.compile(r"^[A-Z]{3}-\d{4}-\d{5}$")


def _fecha(valor) -> str:
    if valor is None:
        return "Pendiente"
    return (valor if valor.tzinfo else valor.replace(tzinfo=timezone.utc)).astimezone(ECUADOR).strftime("%d/%m/%Y %H:%M")


def _pagina(titulo: str, cuerpo: str, estado: int = 200) -> HTMLResponse:
    return HTMLResponse(f"""<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>{escape(titulo)} · UniEquipos</title><style>
body{{font-family:-apple-system,"Segoe UI",Helvetica,Arial,sans-serif;margin:0;background:#f4f4f4;color:#1f1f1f}}
main{{max-width:760px;margin:32px auto;background:#fff;border:1px solid #d6d6d6;padding:28px 32px}}
h1{{font-size:20px;margin:0 0 4px}} p.sub{{margin:0 0 20px;color:#555}} table{{width:100%;border-collapse:collapse;margin:12px 0 20px;font-size:14px}}
th,td{{border:1px solid #c9c9c9;padding:7px 9px;text-align:left;vertical-align:top}} th{{background:#ececec;width:32%}}
.ok{{color:#1b6e2e;font-weight:600}} .pend{{color:#8a5a00;font-weight:600}} .mal{{color:#a11;font-weight:600}} code{{word-break:break-all;font-size:12px}}
h2{{font-size:16px;margin:18px 0 6px}} footer{{font-size:12px;color:#666;margin-top:18px}}</style></head>
<body><main>{cuerpo}<footer>Universidad de las Fuerzas Armadas ESPE · Sede Santo Domingo · UniEquipos</footer></main></body></html>""", estado)


@router.get("/{folio}")
async def verificar(folio: str, format: str | None = None):
    folio = folio.upper()
    documento = None
    if FOLIO.match(folio):
        with SessionLocal() as db:
            documento = db.query(Documento).filter_by(folio=folio).first()
    if documento is None:
        if format == "json":
            return JSONResponse({"message": "No existe un documento con ese folio."}, 404)
        return _pagina("Documento no encontrado", f"<h1>Documento no encontrado</h1><p class='sub'>No existe un documento con el folio {escape(folio)}.</p>", 404)

    integridad = {r["field"]: r["intact"] for r in await asyncio.to_thread(firmar.revisar, documento.pdf)}
    if format == "json":
        return JSONResponse({"folio": documento.folio, "title": documento.titulo, "status": documento.estado, "sha256": documento.sha256,
                "signatures": [{"space": e.nombre, "signedBy": e.firmante_nombre, "certificateHolder": e.titular_certificado,
                                "intact": integridad.get(e.nombre)} for e in documento.espacios]})
    estado = "<span class='ok'>Firmado por todos los responsables</span>" if documento.estado == "firmado" else "<span class='pend'>Pendiente de firmas</span>"
    filas = "".join(
        f"<tr><td>{escape(e.etiqueta)}</td><td>{escape(e.firmante_nombre or '—')}<br><small>{escape(e.titular_certificado or '')}{' · firma sin sello visible' if e.visible is False else ''}</small></td>"
        f"<td>{_fecha(e.firmado)}</td><td>{'<span class=ok>Íntegra</span>' if integridad.get(e.nombre) else ('<span class=mal>Alterada</span>' if e.firmado else '<span class=pend>Sin firmar</span>')}</td></tr>"
        for e in documento.espacios)
    referencia = "Solicitud de préstamo" if documento.tipo == "solicitud_prestamo" else "Acción registrada"
    cuerpo = f"""<h1>Verificación de documento</h1><p class="sub">Resultado de la consulta del folio {escape(documento.folio)}</p>
<table><tr><th>Documento</th><td>{escape(documento.titulo)}</td></tr><tr><th>Folio</th><td>{escape(documento.folio)}</td></tr>
<tr><th>{referencia}</th><td>N.º {documento.referencia_id}</td></tr><tr><th>Fecha de emisión</th><td>{_fecha(documento.creado)}</td></tr>
<tr><th>Estado</th><td>{estado}</td></tr><tr><th>Huella SHA-256 de la versión vigente</th><td><code>{documento.sha256}</code></td></tr></table>
<h2>Firmas electrónicas</h2><table><tr><th style="width:auto">Espacio</th><th style="width:auto">Firmante</th><th style="width:auto">Fecha</th><th style="width:auto">Integridad</th></tr>{filas}</table>
<p class="sub">Si el archivo que tiene en sus manos produce una huella SHA-256 distinta, no corresponde a la versión registrada en UniEquipos.</p>"""
    return _pagina(f"Folio {documento.folio}", cuerpo)
