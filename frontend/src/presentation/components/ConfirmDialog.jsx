import { useState } from "react";
import { LoaderCircle } from "lucide-react";
import { Modal } from "./Modal.jsx";

/** Pide confirmación antes de una acción. Si falla, muestra el error y deja reintentar o cancelar. */
export function ConfirmDialog({
  title,
  message,
  confirmLabel,
  danger = false,
  onConfirm,
  onClose,
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function confirm() {
    setBusy(true);
    setError("");
    try {
      await onConfirm();
      onClose();
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  }
  return (
    <Modal title={title} onClose={onClose} busy={busy} narrow>
      <p className="confirm-message">{message}</p>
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
          autoFocus
        >
          Cancelar
        </button>
        <button
          type="button"
          className={danger ? "danger" : "primary"}
          onClick={confirm}
          disabled={busy}
        >
          {busy && <LoaderCircle size={17} className="spin" />}
          {confirmLabel}
        </button>
      </footer>
    </Modal>
  );
}
