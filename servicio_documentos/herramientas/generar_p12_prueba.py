"""Genera firmas electrónicas .p12 de PRUEBA para los usuarios demo.

Uso:  python herramientas/generar_p12_prueba.py carpeta_salida
Crea una autoridad de certificación ficticia («CA de pruebas UniEquipos») y un .p12 por usuario.
FirmaEC y Adobe las marcarán como «no confiables» porque no las emite una entidad acreditada;
sirven solo para probar el flujo. La prueba con una firma real la hace cada usuario.
"""
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

from cryptography import x509
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.asymmetric import rsa
from cryptography.hazmat.primitives.serialization import BestAvailableEncryption, pkcs12
from cryptography.x509.oid import ExtendedKeyUsageOID, NameOID

CONTRASENA_PRUEBA = "Prueba2026!"
USUARIOS = {
    "tecnico": ("TÉCNICO DEMO UNIEQUIPOS", "1700000001"),
    "jefe": ("JEFE DE LABORATORIO DEMO UNIEQUIPOS", "1700000002"),
    "docente": ("DOCENTE DEMO UNIEQUIPOS", "1700000003"),
}


def _nombre(cn: str, cedula: str | None = None) -> x509.Name:
    partes = [x509.NameAttribute(NameOID.COUNTRY_NAME, "EC"), x509.NameAttribute(NameOID.ORGANIZATION_NAME, "UniEquipos (pruebas)"),
              x509.NameAttribute(NameOID.COMMON_NAME, cn)]
    if cedula:
        partes.append(x509.NameAttribute(NameOID.SERIAL_NUMBER, cedula))
    return x509.Name(partes)


def autoridad():
    clave = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    ahora = datetime.now(timezone.utc)
    nombre = _nombre("CA de pruebas UniEquipos")
    cert = (x509.CertificateBuilder().subject_name(nombre).issuer_name(nombre).public_key(clave.public_key())
            .serial_number(x509.random_serial_number()).not_valid_before(ahora - timedelta(days=1)).not_valid_after(ahora + timedelta(days=3650))
            .add_extension(x509.BasicConstraints(ca=True, path_length=0), critical=True)
            .add_extension(x509.KeyUsage(digital_signature=False, content_commitment=False, key_encipherment=False, data_encipherment=False,
                                         key_agreement=False, key_cert_sign=True, crl_sign=True, encipher_only=False, decipher_only=False), critical=True)
            .sign(clave, hashes.SHA256()))
    return clave, cert


def p12(cn: str, cedula: str, ca_clave, ca_cert, contrasena: str = CONTRASENA_PRUEBA, dias: int = 730, desde: datetime | None = None) -> bytes:
    clave = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    inicio = desde or datetime.now(timezone.utc) - timedelta(days=1)
    cert = (x509.CertificateBuilder().subject_name(_nombre(cn, cedula)).issuer_name(ca_cert.subject).public_key(clave.public_key())
            .serial_number(x509.random_serial_number()).not_valid_before(inicio).not_valid_after(inicio + timedelta(days=dias))
            .add_extension(x509.BasicConstraints(ca=False, path_length=None), critical=True)
            .add_extension(x509.KeyUsage(digital_signature=True, content_commitment=True, key_encipherment=False, data_encipherment=False,
                                         key_agreement=False, key_cert_sign=False, crl_sign=False, encipher_only=False, decipher_only=False), critical=True)
            .add_extension(x509.ExtendedKeyUsage([ExtendedKeyUsageOID.EMAIL_PROTECTION]), critical=False)
            .sign(ca_clave, hashes.SHA256()))
    return pkcs12.serialize_key_and_certificates(cn.encode(), clave, cert, [ca_cert], BestAvailableEncryption(contrasena.encode()))


if __name__ == "__main__":
    salida = Path(sys.argv[1] if len(sys.argv) > 1 else "firmas_prueba")
    salida.mkdir(parents=True, exist_ok=True)
    ca_clave, ca_cert = autoridad()
    for archivo, (cn, cedula) in USUARIOS.items():
        (salida / f"{archivo}.p12").write_bytes(p12(cn, cedula, ca_clave, ca_cert))
    print(f"Firmas de prueba en {salida.resolve()} (contraseña: {CONTRASENA_PRUEBA})")
