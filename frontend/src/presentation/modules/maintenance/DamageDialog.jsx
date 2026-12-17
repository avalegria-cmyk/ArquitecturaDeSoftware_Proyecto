import { useState } from "react";
import { Camera, LoaderCircle } from "lucide-react";
import { Modal } from "../../components/Modal.jsx";
import { preparePhoto, photoSize } from "../../../infrastructure/photo.js";

export const severities = {
  leve: "Leve: funciona, pero con un detalle",
  moderado: "Moderado: falla a ratos o le falta una pieza",
  grave: "Grave: no funciona o es peligroso usarlo",
};

/** Reporte de daño: lo puede enviar cualquier usuario (docente, estudiante o personal). */
export function DamageDialog({ api, item, onClose, onSent }) {
  const [severity, setSeverity] = useState("moderado");
  const [description, setDescription] = useState("");
  const [photo, setPhoto] = useState(null);
  const [processing, setProcessing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function choosePhoto(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setError("");
    setProcessing(true);
    try {
      setPhoto(await preparePhoto(file));
    } catch (e) {
      setError(e.message);
    } finally {
      setProcessing(false);
    }
  }

  async function submit(event) {
    event.preventDefault();
    if (busy || processing) return;
    setBusy(true);
    setError("");
    try {
      const { report } = await api.reportDamage({
        equipmentId: item.id,
        severity,
        description: description.trim(),
        ...(photo ? { photo: photo.base64 } : {}),
      });
      onSent(report);
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  }

  return (
    <Modal
      title="Reportar daño"
      subtitle={`${item.code} · ${item.name} · ${item.location}`}
      onClose={onClose}
      busy={busy}
    >
      <form onSubmit={submit}>
        <fieldset className="form-fields" disabled={busy}>
          <label>
            Gravedad
            <select
              value={severity}
              onChange={(e) => setSeverity(e.target.value)}
            >
              {Object.entries(severities).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label>
            ¿Qué le pasa al equipo?
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Ej.: la pantalla parpadea al encender y luego se apaga"
              minLength={10}
              maxLength={1000}
              rows={4}
              required
            />
          </label>
          <label className="damage-photo">
            Foto del daño (opcional)
            <span className="secondary">
              {processing ? (
                <LoaderCircle size={16} className="spin" />
              ) : (
                <Camera size={16} />
              )}
              {photo ? "Cambiar foto" : "Tomar o seleccionar foto"}
            </span>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              capture="environment"
              onChange={choosePhoto}
              hidden
            />
            {photo && <small>Foto lista ({photoSize(photo.size)})</small>}
          </label>
          <p className="form-hint">
            El técnico de laboratorio recibe el reporte y decide si el equipo
            pasa a mantenimiento.
          </p>
        </fieldset>
        {error && (
          <div className="error" role="alert">
            {error}
          </div>
        )}
        <footer className="dialog-actions">
          <button
            type="button"
            className="secondary"
            onClick={onClose}
            disabled={busy}
          >
            Cancelar
          </button>
          <button className="primary" disabled={busy || processing}>
            {busy && <LoaderCircle size={17} className="spin" />}
            Enviar reporte
          </button>
        </footer>
      </form>
    </Modal>
  );
}
