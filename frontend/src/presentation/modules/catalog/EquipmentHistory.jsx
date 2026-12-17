import { useEffect, useState } from "react";
import {
  ArrowRightLeft,
  CirclePlus,
  ClipboardCheck,
  FileCheck2,
  FileClock,
  Handshake,
  LoaderCircle,
  PackageCheck,
  Trash2,
  TriangleAlert,
  UserRoundCog,
  Wrench,
} from "lucide-react";
import { Modal } from "../../components/Modal.jsx";
import { formatCampusDate } from "../../../application/reservations.js";

const icons = {
  ingreso: CirclePlus,
  mantenimiento: Wrench,
  traslado: ArrowRightLeft,
  responsable: UserRoundCog,
  baja: Trash2,
  prestamo: Handshake,
  devolucion: PackageCheck,
  revision: ClipboardCheck,
  dano: TriangleAlert,
};

const when = (at) =>
  at.length === 10
    ? new Date(at + "T12:00:00").toLocaleDateString("es-EC")
    : formatCampusDate(at);

/** Trazabilidad de un equipo: todo lo que le pasó, con sus documentos firmados. */
export function EquipmentHistory({ api, item, onClose }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    api
      .equipmentHistory(item.id)
      .then((r) => active && setData(r))
      .catch((e) => active && setError(e.message));
    return () => {
      active = false;
    };
  }, [api, item.id]);

  return (
    <Modal
      title={`Historial de ${item.code}`}
      subtitle={`${item.name} · ${item.location} · Responsable: ${item.responsible?.name || "sin asignar"}`}
      onClose={onClose}
      wide
    >
      {error && (
        <div className="error" role="alert">
          {error}
        </div>
      )}
      {!data && !error && (
        <p className="form-hint">
          <LoaderCircle size={16} className="spin" /> Reuniendo el historial…
        </p>
      )}
      {data && (
        <>
          <div className="history-summary">
            <span>
              <b>{data.summary.loans}</b> préstamos
            </span>
            <span>
              <b>{data.summary.reviews}</b> revisiones
            </span>
            <span>
              <b>{data.summary.damageReports}</b> reportes de daño
              {data.summary.pendingDamageReports > 0 &&
                ` (${data.summary.pendingDamageReports} pendiente)`}
            </span>
            <span>
              <b>{data.summary.actions}</b> acciones
            </span>
            <span>
              <b>{data.summary.documents}</b> documentos
            </span>
          </div>
          <ol className="history-timeline">
            {data.events.map((e, i) => {
              const Icon = icons[e.kind] ?? CirclePlus;
              const DocIcon =
                e.document?.status === "firmado" ? FileCheck2 : FileClock;
              return (
                <li key={i} className={`history-event history-${e.kind}`}>
                  <span className="history-icon">
                    <Icon size={16} />
                  </span>
                  <div>
                    <div className="history-head">
                      <strong>{e.title}</strong>
                      <time>{when(e.at)}</time>
                    </div>
                    {e.actor && (
                      <span className="history-actor">{e.actor}</span>
                    )}
                    <p>{e.detail}</p>
                    <div className="history-links">
                      {e.status && (
                        <span className="status-pill">{e.status}</span>
                      )}
                      {e.document && (
                        <a
                          href={e.document.verificationUrl}
                          target="_blank"
                          rel="noreferrer"
                        >
                          <DocIcon size={15} /> {e.document.folio} ·{" "}
                          {e.document.status === "firmado"
                            ? "firmado"
                            : "pendiente de firma"}
                        </a>
                      )}
                      {e.photoUrl && (
                        <a href={e.photoUrl} target="_blank" rel="noreferrer">
                          Ver foto
                        </a>
                      )}
                    </div>
                  </div>
                </li>
              );
            })}
          </ol>
        </>
      )}
    </Modal>
  );
}
