import { useEffect, useRef, useState } from "react";
import { FileKey2, LoaderCircle, Trash2, Upload } from "lucide-react";
import { ConfirmDialog } from "../../components/ConfirmDialog.jsx";

const fecha = (iso) => (iso ? new Date(iso).toLocaleDateString("es-EC") : "—");

/** Perfil → Firma electrónica: se carga el .p12 una sola vez; la contraseña no se guarda. */
export function SignatureCard({ api }) {
  const [signature, setSignature] = useState(undefined);
  const [file, setFile] = useState(null);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [confirming, setConfirming] = useState(false);
  const input = useRef(null);

  useEffect(() => {
    let active = true;
    api
      .mySignature()
      .then((r) => active && setSignature(r.signature))
      .catch((e) => active && setError(e.message));
    return () => {
      active = false;
    };
  }, [api]);

  async function submit(event) {
    event.preventDefault();
    if (busy || !file) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await api.uploadSignature(file, password);
      setSignature(result.signature);
      setNotice(result.message);
      setFile(null);
      if (input.current) input.current.value = "";
    } catch (e) {
      setError(e.message);
    } finally {
      setPassword("");
      setBusy(false);
    }
  }

  async function remove() {
    const result = await api.deleteSignature();
    setSignature(null);
    setError("");
    setNotice(result.message);
  }

  return (
    <section className="password-card signature-card">
      <h2>
        <FileKey2 size={22} /> Firma electrónica
      </h2>
      {error && (
        <div className="error" role="alert">
          {error}
        </div>
      )}
      {notice && (
        <div className="notice" role="status">
          {notice}
        </div>
      )}
      {signature === undefined && !error && (
        <p className="form-hint">Consultando tu firma…</p>
      )}
      {signature && (
        <dl className="signature-data">
          <dt>Titular</dt>
          <dd>{signature.holder}</dd>
          {signature.idNumber && (
            <>
              <dt>Cédula</dt>
              <dd>{signature.idNumber}</dd>
            </>
          )}
          <dt>Emitida por</dt>
          <dd>{signature.issuer}</dd>
          <dt>Vigencia</dt>
          <dd>
            {fecha(signature.validFrom)} al {fecha(signature.validUntil)}
            {signature.expired && (
              <strong className="signature-expired"> · caducada</strong>
            )}
          </dd>
          <dt>Cargada</dt>
          <dd>{fecha(signature.uploadedAt)}</dd>
        </dl>
      )}
      {signature !== undefined && (
        <form onSubmit={submit}>
          <fieldset className="form-fields" disabled={busy}>
            <label>
              {signature
                ? "Reemplazar archivo .p12"
                : "Archivo de firma (.p12)"}
              <input
                ref={input}
                type="file"
                accept=".p12,.pfx,application/x-pkcs12"
                onChange={(e) => setFile(e.target.files?.[0] || null)}
                required
              />
            </label>
            <label>
              Contraseña de la firma
              <input
                type="password"
                autoComplete="off"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                maxLength={200}
              />
            </label>
            <p className="form-hint">
              La contraseña solo se usa para comprobar que el archivo abre. No
              se guarda: te la pediremos cada vez que firmes un documento.
            </p>
            <div className="signature-actions">
              <button
                className="primary"
                type="submit"
                disabled={busy || !file}
              >
                {busy ? (
                  <LoaderCircle className="spin" size={18} />
                ) : (
                  <Upload size={18} />
                )}
                {signature ? "Reemplazar firma" : "Cargar firma"}
              </button>
              {signature && (
                <button
                  type="button"
                  className="secondary"
                  onClick={() => setConfirming(true)}
                  disabled={busy}
                >
                  <Trash2 size={18} /> Eliminar
                </button>
              )}
            </div>
          </fieldset>
        </form>
      )}
      {confirming && (
        <ConfirmDialog
          title="Eliminar la firma electrónica"
          message="No podrás firmar documentos hasta que cargues otro archivo .p12. Los documentos ya firmados no cambian."
          confirmLabel="Eliminar firma"
          danger
          onConfirm={remove}
          onClose={() => setConfirming(false)}
        />
      )}
    </section>
  );
}
