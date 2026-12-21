import { useEffect, useState } from "react";
import { FileSignature, LoaderCircle } from "lucide-react";
import { Modal } from "../../components/Modal.jsx";

/** Acciones en lote: cada una cambia los equipos y genera su acta para firmar. */
export const actions = {
  mantenimiento: {
    label: "Enviar a mantenimiento",
    title: "Enviar a mantenimiento",
    hint: "Los equipos quedan en mantenimiento y aparecen en el módulo Mantenimiento para su revisión.",
    reason: "Ej.: revisión preventiva del semestre",
  },
  traslado: {
    label: "Trasladar",
    title: "Trasladar a otro laboratorio",
    hint: "Los equipos ocupan los primeros puestos libres del laboratorio de destino.",
    reason: "Ej.: reorganización del bloque B",
  },
  responsable: {
    label: "Cambiar responsable",
    title: "Cambiar responsable",
    hint: "El jefe o técnico de laboratorio elegido queda a cargo de todos los equipos seleccionados.",
    reason: "Ej.: cambio de técnico del laboratorio",
  },
  baja: {
    label: "Dar de baja",
    title: "Dar de baja",
    hint: "Los equipos salen del laboratorio y del inventario activo. Su historial se conserva.",
    reason: "Ej.: equipo obsoleto, cumplió su vida útil",
  },
};

export function ActionDialog({ api, action, lab, equipment, onClose, onDone }) {
  const info = actions[action];
  const [reason, setReason] = useState("");
  const [labId, setLabId] = useState("");
  const [responsibleId, setResponsibleId] = useState("");
  const [labs, setLabs] = useState([]);
  const [responsibles, setResponsibles] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    const load =
      action === "traslado"
        ? api.labs().then((r) => active && setLabs(r.labs))
        : action === "responsable"
          ? api
              .equipmentResponsibles()
              .then((r) => active && setResponsibles(r.responsibles))
          : null;
    load?.catch((e) => active && setError(e.message));
    return () => {
      active = false;
    };
  }, [api, action]);

  const destinations = labs.filter(
    (l) => l.id !== lab?.id && l.active !== false,
  );

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    let movement;
    try {
      movement = (
        await api.equipmentAction({
          action,
          equipmentIds: equipment.map((e) => e.id),
          reason: reason.trim(),
          ...(action === "traslado" ? { labId: Number(labId) } : {}),
          ...(action === "responsable"
            ? { responsibleId: Number(responsibleId) }
            : {}),
        })
      ).movement;
    } catch (e) {
      setError(e.message);
      setBusy(false);
      return;
    }
    // La acción ya quedó aplicada: si el acta falla, queda pendiente en Documentos.
    try {
      const { document } = await api.createActa(movement.id);
      onDone({ movement, document });
    } catch (e) {
      onDone({ movement, document: null, actaError: e.message });
    }
  }

  return (
    <Modal
      title={info.title}
      subtitle={info.hint}
      onClose={onClose}
      busy={busy}
    >
      <form onSubmit={submit}>
        <fieldset className="form-fields" disabled={busy}>
          <div className="action-equipment">
            <strong>{equipment.length} equipo(s)</strong>
            <ul>
              {equipment.map((e) => (
                <li key={e.id}>
                  <b>{e.code}</b> · {e.name} ·{" "}
                  {e.seatName ? `puesto ${e.seatName}` : e.location} ·{" "}
                  {e.responsible?.name || "Sin responsable"}
                </li>
              ))}
            </ul>
          </div>
          {action === "traslado" && (
            <label>
              Laboratorio de destino
              <select
                value={labId}
                onChange={(e) => setLabId(e.target.value)}
                required
              >
                <option value="">Selecciona el laboratorio</option>
                {destinations.map((l) => (
                  <option
                    key={l.id}
                    value={l.id}
                    disabled={l.seats - l.equipment.total < equipment.length}
                  >
                    {l.name} · {l.seats - l.equipment.total} puesto(s) libre(s)
                  </option>
                ))}
              </select>
              {labs.length > 0 && !destinations.length && (
                <small>Crea otro laboratorio para poder trasladar.</small>
              )}
            </label>
          )}
          {action === "responsable" && (
            <label>
              Nuevo responsable
              <select
                value={responsibleId}
                onChange={(e) => setResponsibleId(e.target.value)}
                required
              >
                <option value="">Selecciona al jefe o técnico</option>
                {responsibles.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name} ·{" "}
                    {r.role === "administrador"
                      ? "Jefe de laboratorio"
                      : "Técnico de laboratorio"}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label>
            Motivo
            <textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder={info.reason}
              minLength={5}
              maxLength={500}
              rows={3}
              required
            />
          </label>
          <p className="form-hint">
            Se generará el acta con estos equipos, su ubicación y su docente
            responsable. Tú la firmas y el jefe de laboratorio la aprueba en
            Documentos.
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
          <button
            className={action === "baja" ? "danger" : "primary"}
            disabled={busy}
          >
            {busy ? (
              <LoaderCircle size={17} className="spin" />
            ) : (
              <FileSignature size={17} />
            )}
            {info.label} y generar acta
          </button>
        </footer>
      </form>
    </Modal>
  );
}
