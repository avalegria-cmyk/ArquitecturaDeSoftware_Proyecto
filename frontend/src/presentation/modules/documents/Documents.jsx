import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FilePlus2,
  LoaderCircle,
  MousePointerClick,
  PenLine,
} from "lucide-react";
import { useRealtimeRevision } from "../../components/RealtimeContext.jsx";
import { Modal } from "../../components/Modal.jsx";
import { formatCampusDate } from "../../../application/reservations.js";
import { PdfViewer } from "./PdfViewer.jsx";

const estado = { pendiente: "Pendiente de firma", firmado: "Firmado" };

function SignDialog({ space, onClose, onSign }) {
  const [password, setPassword] = useState("");
  const [visible, setVisible] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const field = useRef(null);
  // El diálogo nativo enfoca el primer botón (la X); se pasa el foco a la contraseña.
  useEffect(() => {
    const id = setTimeout(() => field.current?.focus(), 0);
    return () => clearTimeout(id);
  }, []);
  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await onSign(password, visible);
    } catch (e) {
      setError(e.message);
      setPassword("");
      setBusy(false);
      setTimeout(() => field.current?.focus(), 0);
    }
  }
  return (
    <Modal
      title="Firmar documento"
      subtitle={space.label}
      onClose={onClose}
      busy={busy}
    >
      <form onSubmit={submit} className="sign-form">
        {error && (
          <div className="error" role="alert">
            {error}
          </div>
        )}
        <label>
          Contraseña de tu firma electrónica
          <input
            type="password"
            ref={field}
            autoComplete="off"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            maxLength={200}
            disabled={busy}
          />
        </label>
        <p className="form-hint">
          Se usa solo para firmar este documento y no se guarda.
        </p>
        <div className="sign-visibility">
          <span>Sello de la firma en el documento</span>
          <div role="group" aria-label="Sello de la firma">
            <button
              type="button"
              className={visible ? "is-active" : ""}
              aria-pressed={visible}
              onClick={() => setVisible(true)}
              disabled={busy}
            >
              <Eye size={16} /> Mostrar firma
            </button>
            <button
              type="button"
              className={!visible ? "is-active" : ""}
              aria-pressed={!visible}
              onClick={() => setVisible(false)}
              disabled={busy}
            >
              <EyeOff size={16} /> No mostrar firma
            </button>
          </div>
          <small>
            {visible
              ? "En el recuadro aparecerá el sello con el código QR, tu nombre y la fecha."
              : "El documento queda firmado y verificable, pero el recuadro no muestra el sello."}
          </small>
        </div>
        <div className="dialog-actions">
          <button
            type="button"
            className="secondary"
            onClick={onClose}
            disabled={busy}
          >
            Cancelar
          </button>
          <button className="primary" type="submit" disabled={busy}>
            {busy ? (
              <LoaderCircle className="spin" size={18} />
            ) : (
              <PenLine size={18} />
            )}
            {busy ? "Firmando…" : "Firmar"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function DocumentView({ api, document: initial, onBack, onChanged }) {
  const [doc, setDoc] = useState(initial);
  const [pdf, setPdf] = useState(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [selecting, setSelecting] = useState(false);
  const [space, setSpace] = useState(null);

  useEffect(() => {
    let active = true;
    setPdf(null);
    api
      .documentPdf(doc.id)
      .then((data) => active && setPdf(data))
      .catch((e) => active && setError(e.message));
    return () => {
      active = false;
    };
  }, [api, doc.id, doc.sha256]);

  async function sign(password, visible) {
    const result = await api.signDocument(
      doc.id,
      space.name,
      password,
      visible,
    );
    setDoc(result.document);
    setSpace(null);
    setSelecting(false);
    setNotice(result.message);
    onChanged(result.document);
  }

  function download() {
    const url = URL.createObjectURL(
      new Blob([pdf], { type: "application/pdf" }),
    );
    const link = window.document.createElement("a");
    link.href = url;
    link.download = `${doc.folio}.pdf`;
    window.document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }

  return (
    <>
      <div className="page-heading">
        <div>
          <button className="text-button" onClick={onBack}>
            <ArrowLeft size={18} /> Volver a documentos
          </button>
          <h1>{doc.folio}</h1>
          <p>{doc.title}</p>
        </div>
        <div className="document-actions">
          {doc.canSign && (
            <button
              className={selecting ? "secondary" : "primary"}
              onClick={() => setSelecting(!selecting)}
              aria-pressed={selecting}
            >
              <MousePointerClick size={18} />
              {selecting ? "Cancelar selección" : "Seleccionar espacio"}
            </button>
          )}
          <button className="secondary" onClick={download} disabled={!pdf}>
            <Download size={18} /> Descargar
          </button>
          <a
            className="secondary"
            href={doc.verificationUrl}
            target="_blank"
            rel="noreferrer"
          >
            <ExternalLink size={18} /> Verificar
          </a>
        </div>
      </div>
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
      {selecting && (
        <div className="notice">
          Baja hasta el final del documento y haz clic en el espacio marcado que
          te corresponde.
        </div>
      )}
      <div className="document-layout">
        <PdfViewer
          data={pdf}
          spaces={doc.spaces}
          selecting={selecting}
          onSelect={setSpace}
        />
        <aside className="document-side">
          <h2>Firmas</h2>
          <ol>
            {doc.spaces.map((s) => (
              <li key={s.name} className={s.signedAt ? "signed" : ""}>
                <strong>{s.label}</strong>
                {s.signedAt ? (
                  <small>
                    {s.certificateHolder} ·{" "}
                    {new Date(s.signedAt).toLocaleString("es-EC")}
                    {s.visible === false && " · sin sello visible"}
                  </small>
                ) : (
                  <small>Sin firmar</small>
                )}
              </li>
            ))}
          </ol>
          <p className="form-hint">
            SHA-256: <code>{doc.sha256.slice(0, 16)}…</code>
          </p>
        </aside>
      </div>
      {space && (
        <SignDialog
          space={space}
          onClose={() => setSpace(null)}
          onSign={sign}
        />
      )}
    </>
  );
}

const actionNames = {
  mantenimiento: "Envío a mantenimiento",
  traslado: "Traslado",
  responsable: "Cambio de responsable",
  baja: "Baja",
};

/** Documentos: el técnico genera la solicitud aprobada y ambos firman en su espacio. */
export function Documents({ api, user }) {
  const revision = useRealtimeRevision();
  const [documents, setDocuments] = useState(null);
  const [requests, setRequests] = useState([]);
  const [movements, setMovements] = useState([]);
  const [open, setOpen] = useState(null);
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState("");
  const technician = user.role === "encargado";

  useEffect(() => {
    let active = true;
    Promise.all([
      api.documents(),
      technician ? api.documentRequests() : { requests: [] },
      api.documentMovements(),
    ])
      .then(([d, r, m]) => {
        if (!active) return;
        setDocuments(d.documents);
        setRequests(r.requests);
        setMovements(m.movements);
        setError("");
      })
      .catch((e) => active && setError(e.message));
    return () => {
      active = false;
    };
  }, [api, technician, revision]);

  async function generate(reservationId) {
    setBusy(reservationId);
    setError("");
    try {
      const result = await api.createDocument(reservationId);
      setDocuments((list) => [result.document, ...(list || [])]);
      setRequests((list) => list.filter((r) => r.id !== reservationId));
      setOpen(result.document);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(null);
    }
  }

  async function generateActa(movementId) {
    setBusy(`m${movementId}`);
    setError("");
    try {
      const result = await api.createActa(movementId);
      setDocuments((list) => [result.document, ...(list || [])]);
      setMovements((list) => list.filter((m) => m.id !== movementId));
      setOpen(result.document);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(null);
    }
  }

  if (open)
    return (
      <DocumentView
        api={api}
        document={open}
        onBack={() => setOpen(null)}
        onChanged={(doc) =>
          setDocuments((list) => list.map((d) => (d.id === doc.id ? doc : d)))
        }
      />
    );

  return (
    <>
      <div className="page-heading">
        <div>
          <h1>Documentos</h1>
          <p>
            Solicitudes aprobadas de préstamo y actas de equipos con firma
            electrónica.
          </p>
        </div>
      </div>
      {error && (
        <div className="error" role="alert">
          {error}
        </div>
      )}
      {technician && requests.length > 0 && (
        <section className="document-requests">
          <h2>Solicitudes aceptadas sin documento</h2>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Solicitud</th>
                  <th>Solicitante</th>
                  <th>Equipo</th>
                  <th>Uso</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {requests.map((r) => (
                  <tr key={r.id}>
                    <td>#{r.id}</td>
                    <td>{r.requester}</td>
                    <td>{r.equipment}</td>
                    <td>{formatCampusDate(r.startsAt)}</td>
                    <td>
                      <button
                        className="primary"
                        onClick={() => generate(r.id)}
                        disabled={busy !== null}
                      >
                        {busy === r.id ? (
                          <LoaderCircle className="spin" size={18} />
                        ) : (
                          <FilePlus2 size={18} />
                        )}
                        Generar
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
      {movements.length > 0 && (
        <section className="document-requests">
          <h2>Acciones sin acta</h2>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Acción</th>
                  <th>Equipos</th>
                  <th>Motivo</th>
                  <th>Fecha</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {movements.map((m) => (
                  <tr key={m.id}>
                    <td>{actionNames[m.action]}</td>
                    <td>{m.equipment}</td>
                    <td>{m.reason}</td>
                    <td>{formatCampusDate(m.at)}</td>
                    <td>
                      <button
                        className="primary"
                        onClick={() => generateActa(m.id)}
                        disabled={busy !== null}
                      >
                        {busy === `m${m.id}` ? (
                          <LoaderCircle className="spin" size={18} />
                        ) : (
                          <FilePlus2 size={18} />
                        )}
                        Generar acta
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
      {documents === null && !error && (
        <p className="form-hint">Cargando documentos…</p>
      )}
      {documents && documents.length === 0 && (
        <div className="empty">
          <h2>Todavía no hay documentos</h2>
          <p>
            {technician
              ? "Cuando una solicitud quede aceptada podrás generar su documento aquí."
              : "El técnico de laboratorio genera los documentos de las solicitudes aceptadas."}
          </p>
        </div>
      )}
      {documents && documents.length > 0 && (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Folio</th>
                <th>Documento</th>
                <th>Elaborado por</th>
                <th>Fecha</th>
                <th>Estado</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {documents.map((d) => (
                <tr key={d.id}>
                  <td>
                    <strong>{d.folio}</strong>
                  </td>
                  <td>
                    {d.reservationId
                      ? `Solicitud de préstamo #${d.reservationId}`
                      : d.title}
                  </td>
                  <td>{d.createdBy.name}</td>
                  <td>{new Date(d.createdAt).toLocaleDateString("es-EC")}</td>
                  <td>
                    <span className={`status-pill document-${d.status}`}>
                      {estado[d.status]}
                    </span>
                    {d.canSign && (
                      <span className="sign-flag">Te toca firmar</span>
                    )}
                  </td>
                  <td>
                    <button className="secondary" onClick={() => setOpen(d)}>
                      Abrir
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
