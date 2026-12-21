"""Firma PAdES con pyHanko, con la misma apariencia que FirmaEC (QR + «Firmado electrónicamente por»).

Cada firma se agrega de forma incremental: las firmas anteriores siguen siendo válidas.
"""
import io
import logging
import textwrap

from pyhanko.pdf_utils.font.basic import SimpleFontEngineFactory
from pyhanko.pdf_utils.incremental_writer import IncrementalPdfFileWriter
from pyhanko.pdf_utils.reader import PdfFileReader
from pyhanko.pdf_utils.text import TextBoxStyle
from pyhanko.sign import fields, signers
from pyhanko.sign.validation import validate_pdf_signature
from pyhanko.stamp import QRStampStyle, TextStampStyle
from pyhanko_certvalidator import ValidationContext

from services.certificados import FirmaInvalida
from services.pdf import Espacio

ESTILO = QRStampStyle(
    stamp_text="Firmado electrónicamente por:\n%(firmante)s\nFecha: %(ts)s",
    timestamp_format="%d/%m/%Y %H:%M",
    border_width=0,
    background=None,
    text_box_style=TextBoxStyle(font=SimpleFontEngineFactory("Helvetica", 0.5), font_size=8, leading=10),
)
# Firma oculta: el PDF queda firmado (PAdES) y verificable, pero el recuadro no muestra el sello.
SIN_SELLO = TextStampStyle(stamp_text=" ", border_width=0, background=None)
# Los .p12 de prueba no tienen una cadena reconocida: se omiten esos avisos en los logs.
logging.getLogger("pyhanko.sign.validation").setLevel(logging.CRITICAL)


# Caracteres que caben en una línea del sello; un nombre más largo pasa a la línea siguiente.
ANCHO_NOMBRE = 28


def nombre_en_lineas(nombre: str) -> str:
    """Parte el nombre del titular por palabras para que no se corte en el recuadro."""
    return "\n".join(textwrap.wrap(nombre, ANCHO_NOMBRE)) or nombre


def con_campos(pdf: bytes, espacios: list[Espacio]) -> bytes:
    """Crea en el PDF los campos de firma vacíos, uno por espacio."""
    escritor = IncrementalPdfFileWriter(io.BytesIO(pdf))
    for espacio in espacios:
        fields.append_signature_field(escritor, fields.SigFieldSpec(sig_field_name=espacio.nombre, on_page=espacio.pagina, box=espacio.caja))
    salida = io.BytesIO()
    escritor.write(salida)
    return salida.getvalue()


def firmar(pdf: bytes, campo: str, p12: bytes, contrasena: str, url: str, motivo: str, ubicacion: str = "Santo Domingo, Ecuador",
           visible: bool = True) -> bytes:
    try:
        firmante = signers.SimpleSigner.load_pkcs12_data(p12, other_certs=None, passphrase=contrasena.encode("utf-8"))
    except Exception:
        firmante = None
    if firmante is None:
        raise FirmaInvalida("La contraseña no coincide con la firma electrónica.")
    metadatos = signers.PdfSignatureMetadata(field_name=campo, reason=motivo, location=ubicacion)
    firmador = signers.PdfSigner(metadatos, signer=firmante, stamp_style=ESTILO if visible else SIN_SELLO)
    nombre = firmante.signing_cert.subject.native.get("common_name") or firmante.signing_cert.subject.human_friendly
    parametros = {"url": url, "firmante": nombre_en_lineas(nombre)} if visible else None
    salida = firmador.sign_pdf(IncrementalPdfFileWriter(io.BytesIO(pdf)), appearance_text_params=parametros)
    return salida.getvalue()


def revisar(pdf: bytes) -> list[dict]:
    """Integridad de cada firma incrustada (sin consultar autoridades de certificación)."""
    lector = PdfFileReader(io.BytesIO(pdf))
    resultado = []
    for firma in lector.embedded_signatures:
        estado = validate_pdf_signature(firma, ValidationContext(trust_roots=[], allow_fetching=False))
        resultado.append({"field": firma.field_name, "signer": estado.signing_cert.subject.human_friendly, "intact": bool(estado.intact and estado.valid)})
    return resultado
