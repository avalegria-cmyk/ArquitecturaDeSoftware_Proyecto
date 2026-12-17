import { useState } from "react";
import { LoaderCircle, TriangleAlert, Wrench, X } from "lucide-react";
import { Modal } from "../../components/Modal.jsx";
import { formatCampusDate } from "../../../application/reservations.js";

export const damageStatus = {
  pendiente: "Pendiente",
  en_mantenimiento: "En mantenimiento",
  descartado: "Descartado",
  resuelto: "Resuelto",
};
const severityLabel = { leve: "Leve", moderado: "Moderado", grave: "Grave" };

function DiscardDialog({ report, onClose, onConfirm }) {
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await onConfirm(note.trim());
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  }
  return (
    <Modal
      title="Descartar reporte"
      subtitle={`${report.equipment.code} · reportado por ${report.reporter.name}`}
      onClose={onClose}
      busy={busy}
    >
      <form onSubmit={submit}>
        <fieldset className="form-fields" disabled={busy}>
          <label>
            Motivo
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Ej.: se revisó y el equipo funciona correctamente"
              minLength={5}
              maxLength={500}
              rows={3}
              required
            />
          </label>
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
          <button className="primary" disabled={busy}>
            {busy && <LoaderCircle size={17} className="spin" />}
            Descartar
          </button>
        </footer>
      </form>
    </Modal>
  );
}

/**
 * Reportes de daño para el técnico y el jefe. «Enviar a mantenimiento» usa la acción en lote,
 * así queda su acta (AMT) y el reporte enlazado a ella.
 */
export function DamageReports({ api, reports, onChanged, onNotice }) {
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState("");
  const [discarding, setDiscarding] = useState(null);
  const pending = reports.filter((r) => r.status === "pendiente");
  const others = reports.filter((r) => r.status !== "pendiente").slice(0, 20);

  async function toMaintenance(report) {
    setBusy(report.id);
    setError("");
    try {
      let movement = null;
      let folio = null;
      // Si el equipo ya está en mantenimiento (por otro reporte o una devolución), solo se enlaza.
      try {
        movement = (
          await api.equipmentAction({
            action: "mantenimiento",
            equipmentIds: [report.equipment.id],
            reason:
              `Reporte de daño #${report.id} (${severityLabel[report.severity].toLowerCase()}): ${report.description}`.slice(
                0,
                500,
              ),
          })
        ).movement;
      } catch (e) {
        if (!/mantenimiento/i.test(e.message)) throw e;
      }
      if (movement) {
        try {
          folio = (await api.createActa(movement.id)).document.folio;
        } catch {
          // El acta queda pendiente en Documentos («Acciones sin acta»).
        }
      }
      await api.attendDamage(report.id, {
        status: "en_mantenimiento",
        ...(movement ? { movementId: movement.id } : {}),
      });
      onNotice(
        !movement
          ? `${report.equipment.code} ya estaba en mantenimiento; el reporte quedó enlazado.`
          : folio
            ? `${report.equipment.code} pasó a mantenimiento. Acta ${folio} lista para firmar en Documentos.`
            : `${report.equipment.code} pasó a mantenimiento. Genera su acta en Documentos.`,
      );
      onChanged();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className="reservation-history damage-reports">
      <div className="history-heading">
        <div>
          <h2>Reportes de daño</h2>
          <p>Enviados por docentes y estudiantes desde el catálogo.</p>
        </div>
        <span className="role-pill">{pending.length} pendientes</span>
      </div>
      {error && (
        <div className="error" role="alert">
          {error}
        </div>
      )}
      {!reports.length ? (
        <div className="reservation-empty">
          <TriangleAlert size={36} />
          <h3>No hay reportes de daño</h3>
        </div>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Equipo</th>
                <th>Gravedad</th>
                <th>Daño</th>
                <th>Reportado por</th>
                <th>Estado</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {[...pending, ...others].map((r) => (
                <tr key={r.id}>
                  <td>
                    <strong>{r.equipment.code}</strong>
                    <br />
                    <small>
                      {r.equipment.name} · {r.equipment.location}
                    </small>
                  </td>
                  <td>
                    <span className={`severity severity-${r.severity}`}>
                      {severityLabel[r.severity]}
                    </span>
                  </td>
                  <td>
                    {r.description}
                    {r.photoUrl && (
                      <>
                        {" "}
                        <a href={r.photoUrl} target="_blank" rel="noreferrer">
                          Ver foto
                        </a>
                      </>
                    )}
                    {r.resolutionNote && (
                      <small className="damage-note">
                        Observación: {r.resolutionNote}
                      </small>
                    )}
                  </td>
                  <td>
                    {r.reporter.name}
                    <br />
                    <small>{formatCampusDate(r.createdAt)}</small>
                  </td>
                  <td>
                    <span className={`status-pill damage-${r.status}`}>
                      {damageStatus[r.status]}
                    </span>
                  </td>
                  <td>
                    {r.status === "pendiente" && (
                      <div className="damage-actions">
                        <button
                          className="primary"
                          onClick={() => toMaintenance(r)}
                          disabled={busy !== null}
                        >
                          {busy === r.id ? (
                            <LoaderCircle size={16} className="spin" />
                          ) : (
                            <Wrench size={16} />
                          )}
                          A mantenimiento
                        </button>
                        <button
                          className="secondary"
                          onClick={() => setDiscarding(r)}
                          disabled={busy !== null}
                        >
                          <X size={16} /> Descartar
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {discarding && (
        <DiscardDialog
          report={discarding}
          onClose={() => setDiscarding(null)}
          onConfirm={async (note) => {
            await api.attendDamage(discarding.id, {
              status: "descartado",
              note,
            });
            setDiscarding(null);
            onNotice(`Reporte de ${discarding.equipment.code} descartado.`);
            onChanged();
          }}
        />
      )}
    </section>
  );
}

/** Lo que ve un docente o estudiante: sus reportes y en qué quedaron. */
export function MyDamageReports({ reports }) {
  if (!reports.length) return null;
  return (
    <section className="reservation-history damage-reports">
      <div className="history-heading">
        <div>
          <h2>Mis reportes de daño</h2>
        </div>
      </div>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Equipo</th>
              <th>Daño</th>
              <th>Fecha</th>
              <th>Estado</th>
            </tr>
          </thead>
          <tbody>
            {reports.map((r) => (
              <tr key={r.id}>
                <td>
                  <strong>{r.equipment.code}</strong> · {r.equipment.name}
                </td>
                <td>
                  {r.description}
                  {r.resolutionNote && (
                    <small className="damage-note">
                      Observación: {r.resolutionNote}
                    </small>
                  )}
                </td>
                <td>{formatCampusDate(r.createdAt)}</td>
                <td>
                  <span className={`status-pill damage-${r.status}`}>
                    {damageStatus[r.status]}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
