"""Firma electrónica del usuario (.p12): validación y guardado cifrado.

La contraseña del .p12 solo se usa en memoria para abrir el archivo; nunca se guarda,
no se escribe en logs ni viaja en eventos. En la base se guarda únicamente el archivo,
cifrado otra vez con AES-GCM y una clave del servidor (DOCUMENTOS_CLAVE).
"""
import hashlib
import os
from dataclasses import dataclass
from datetime import datetime, timezone

from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.serialization import pkcs12
from cryptography.x509.oid import NameOID

TAMANO_MAXIMO = 64 * 1024  # un .p12 normal pesa entre 3 y 10 KB


class FirmaInvalida(Exception):
    """El archivo no es un .p12 válido, la contraseña no coincide o el certificado no sirve."""


@dataclass
class DatosCertificado:
    titular: str
    cedula: str | None
    emisor: str
    serie: str
    valido_desde: datetime
    valido_hasta: datetime


def _nombre(nombre, oid) -> str | None:
    valores = nombre.get_attributes_for_oid(oid)
    return valores[0].value if valores else None


def abrir(contenido: bytes, contrasena: str):
    """Abre el .p12 en memoria. Devuelve (clave, certificado, cadena) o lanza FirmaInvalida."""
    if not contenido or len(contenido) > TAMANO_MAXIMO:
        raise FirmaInvalida("El archivo de firma no es válido.")
    try:
        clave, certificado, cadena = pkcs12.load_key_and_certificates(contenido, contrasena.encode("utf-8"))
    except ValueError:
        # cryptography no distingue contraseña incorrecta de archivo dañado.
        raise FirmaInvalida("La contraseña no coincide con la firma electrónica.")
    if clave is None or certificado is None:
        raise FirmaInvalida("El archivo no contiene una firma electrónica utilizable.")
    return clave, certificado, cadena or []


def datos(certificado) -> DatosCertificado:
    sujeto = certificado.subject
    titular = _nombre(sujeto, NameOID.COMMON_NAME) or sujeto.rfc4514_string()
    return DatosCertificado(
        titular=titular,
        cedula=_nombre(sujeto, NameOID.SERIAL_NUMBER),
        emisor=_nombre(certificado.issuer, NameOID.COMMON_NAME) or certificado.issuer.rfc4514_string(),
        serie=format(certificado.serial_number, "X"),
        valido_desde=certificado.not_valid_before_utc,
        valido_hasta=certificado.not_valid_after_utc,
    )


def validar(contenido: bytes, contrasena: str, ahora: datetime | None = None) -> DatosCertificado:
    _, certificado, _ = abrir(contenido, contrasena)
    info = datos(certificado)
    ahora = ahora or datetime.now(timezone.utc)
    if info.valido_hasta < ahora:
        raise FirmaInvalida(f"La firma electrónica caducó el {info.valido_hasta:%d/%m/%Y}.")
    if info.valido_desde > ahora:
        raise FirmaInvalida("La firma electrónica todavía no está vigente.")
    return info


def _clave_servidor() -> bytes:
    secreto = os.getenv("DOCUMENTOS_CLAVE", "")
    if len(secreto) < 16:
        raise RuntimeError("Falta DOCUMENTOS_CLAVE (mínimo 16 caracteres) para cifrar las firmas.")
    return hashlib.sha256(secreto.encode("utf-8")).digest()


def cifrar(contenido: bytes, usuario_id: int) -> bytes:
    nonce = os.urandom(12)
    # El id del usuario va como dato asociado: un archivo cifrado no sirve si se copia a otro usuario.
    return nonce + AESGCM(_clave_servidor()).encrypt(nonce, contenido, str(usuario_id).encode())


def descifrar(guardado: bytes, usuario_id: int) -> bytes:
    return AESGCM(_clave_servidor()).decrypt(guardado[:12], guardado[12:], str(usuario_id).encode())
