import { useEffect } from "react";
import { BellRing, X } from "lucide-react";

/** Aviso flotante cuando llega una solicitud de reserva para aprobar. */
export function ApprovalAlert({ arrivals, onOpen, onClose }) {
  useEffect(() => {
    const timer = setTimeout(onClose, 12000);
    return () => clearTimeout(timer);
  }, [arrivals, onClose]);
  const [first] = arrivals;
  return (
    <div className="approval-alert" role="status" aria-live="polite">
      <BellRing size={22} className="approval-alert-icon" />
      <div>
        <strong>
          {arrivals.length === 1
            ? "Nueva solicitud por aprobar"
            : `${arrivals.length} solicitudes nuevas por aprobar`}
        </strong>
        <p>
          {arrivals.length === 1
            ? `${first.reference} · ${first.requester?.name ?? ""} · ${first.equipment?.name ?? ""}`
            : arrivals.map((r) => r.reference).join(", ")}
        </p>
        <button type="button" className="text-button" onClick={onOpen}>
          Ver solicitudes
        </button>
      </div>
      <button
        type="button"
        className="icon-button"
        aria-label="Cerrar aviso"
        onClick={onClose}
      >
        <X size={18} />
      </button>
    </div>
  );
}
