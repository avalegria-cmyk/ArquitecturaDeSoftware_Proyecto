"""Firma electrónica del usuario en su perfil: cargar, consultar y eliminar el .p12."""
import asyncio

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile

from config.database import SessionLocal
from models.documento import FirmaUsuario
from seguridad import Usuario, usuario_actual
from services import certificados, documentos
from services.mensajeria import publicar

router = APIRouter(prefix="/api/v1/signatures", tags=["Firma electrónica"])


@router.get("/me")
def consultar(usuario: Usuario = Depends(usuario_actual)):
    with SessionLocal() as db:
        return {"signature": documentos.firma_publica(db.get(FirmaUsuario, usuario.id))}


@router.put("/me")
async def cargar(file: UploadFile = File(...), password: str = Form(...), usuario: Usuario = Depends(usuario_actual)):
    nombre = (file.filename or "").lower()
    if not (nombre.endswith(".p12") or nombre.endswith(".pfx")):
        raise HTTPException(422, "Selecciona un archivo de firma electrónica .p12 o .pfx.")
    contenido = await file.read(certificados.TAMANO_MAXIMO + 1)
    if not password:
        raise HTTPException(422, "Ingresa la contraseña de tu firma para validarla.")
    try:
        # La contraseña solo se usa aquí, en memoria, para comprobar que el archivo abre.
        firma = await asyncio.to_thread(documentos.guardar_firma, usuario, contenido, password)
    except certificados.FirmaInvalida as error:
        raise HTTPException(422, str(error))
    await publicar(f"signature.uploaded:{usuario.id}", usuario.id)
    return {"signature": documentos.firma_publica(firma), "message": "Firma electrónica cargada. La contraseña no se guarda."}


@router.delete("/me")
async def eliminar(usuario: Usuario = Depends(usuario_actual)):
    with SessionLocal() as db:
        firma = db.get(FirmaUsuario, usuario.id)
        if firma is None:
            raise HTTPException(404, "No tienes una firma electrónica cargada.")
        db.delete(firma)
        db.commit()
    await publicar(f"signature.deleted:{usuario.id}", usuario.id)
    return {"message": "Firma electrónica eliminada."}
