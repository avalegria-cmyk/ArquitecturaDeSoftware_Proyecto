import { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  ArrowRightLeft,
  Building2,
  ImageOff,
  LoaderCircle,
  Monitor,
  Pencil,
  Power,
  Plus,
  Trash2,
  UserRoundCog,
  Wrench,
  X,
} from "lucide-react";
import { canManage } from "../../../domain/roles.js";
import { useRealtimeRevision } from "../../components/RealtimeContext.jsx";
import { ConfirmDialog } from "../../components/ConfirmDialog.jsx";
import { Modal } from "../../components/Modal.jsx";
import { preparePhoto } from "../../../infrastructure/photo.js";
import { ActionDialog, actions } from "./ActionDialog.jsx";

const actionIcons = {
  mantenimiento: Wrench,
  traslado: ArrowRightLeft,
  responsable: UserRoundCog,
  baja: Trash2,
};

export const statusLabels = {
  disponible: "Disponible",
  prestado: "En préstamo",
  mantenimiento: "En mantenimiento",
  fuera_servicio: "Fuera de servicio",
  deshabilitado: "Dado de baja",
};
const seatName = (row, column) => `${String.fromCharCode(64 + row)}${column}`;

function LabForm({ api, lab, onClose, onSaved }) {
  const [form, setForm] = useState({
    name: lab?.name ?? "",
    building: lab?.building ?? "",
    rows: lab?.rows ?? 4,
    columns: lab?.columns ?? 6,
    description: lab?.description ?? "",
  });
  const [photo, setPhoto] = useState(null);
  const [removePhoto, setRemovePhoto] = useState(false);
  const [processing, setProcessing] = useState(false);
  const preview = photo?.preview ?? (removePhoto ? null : lab?.photo);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const update = (e) => setForm({ ...form, [e.target.name]: e.target.value });
  async function choosePhoto(event) {
    const [file] = event.target.files;
    event.target.value = "";
    if (!file) return;
    setProcessing(true);
    setError("");
    try {
      // Para una tarjeta basta con 1600 px; así la lista carga rápido.
      setPhoto(await preparePhoto(file, 1600));
      setRemovePhoto(false);
    } catch (e) {
      setError(e.message);
    } finally {
      setProcessing(false);
    }
  }
  function clearPhoto() {
    setPhoto(null);
    setRemovePhoto(Boolean(lab?.photo));
  }
  async function submit(event) {
    event.preventDefault();
    if (busy || processing) return;
    setBusy(true);
    setError("");
    const data = {
      ...form,
      name: form.name.trim(),
      building: form.building.trim(),
      description: form.description.trim(),
      rows: Number(form.rows),
      columns: Number(form.columns),
      ...(photo ? { photo: photo.base64 } : {}),
      ...(removePhoto ? { removePhoto: true } : {}),
    };
    try {
      if (lab) await api.updateLab({ id: lab.id, ...data });
      else await api.createLab(data);
      onSaved();
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  }
  return (
    <Modal
      title={lab ? "Modificar laboratorio" : "Nuevo laboratorio"}
      subtitle="La cuadrícula de filas y columnas son los puestos donde van los equipos."
      onClose={onClose}
      busy={busy || processing}
    >
      <form onSubmit={submit}>
        <fieldset className="form-fields" disabled={busy || processing}>
          <div className="form-grid">
            <label className="full-width">
              Nombre
              <input
                name="name"
                value={form.name}
                onChange={update}
                placeholder="Laboratorio 6"
                maxLength={80}
                required
              />
            </label>
            <label className="full-width">
              Ubicación
              <input
                name="building"
                value={form.building}
                onChange={update}
                placeholder="Bloque B, segundo piso"
                maxLength={120}
              />
            </label>
            <label>
              Filas (A, B, C…)
              <input
                type="number"
                name="rows"
                min={1}
                max={15}
                value={form.rows}
                onChange={update}
                required
              />
            </label>
            <label>
              Columnas (1, 2, 3…)
              <input
                type="number"
                name="columns"
                min={1}
                max={15}
                value={form.columns}
                onChange={update}
                required
              />
            </label>
            <label className="full-width">
              Descripción
              <textarea
                name="description"
                value={form.description}
                onChange={update}
                maxLength={500}
                rows={3}
              />
            </label>
            <div className="full-width lab-photo-field">
              {preview ? (
                <img src={preview} alt="Foto del laboratorio" />
              ) : (
                <span className="lab-photo-empty">
                  <Building2 size={28} /> Sin foto
                </span>
              )}
              <label>
                {preview ? "Cambiar la foto" : "Foto del laboratorio"}
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={choosePhoto}
                />
                <small className="form-hint">
                  {processing
                    ? "Preparando la foto…"
                    : "Opcional. JPG, PNG o WebP; se comprime antes de subir."}
                </small>
              </label>
              {preview && (
                <button
                  type="button"
                  className="text-button"
                  onClick={clearPhoto}
                >
                  <ImageOff size={16} /> Quitar foto
                </button>
              )}
            </div>
          </div>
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
            {busy ? (
              <LoaderCircle size={17} className="spin" />
            ) : (
              <Plus size={17} />
            )}
            {lab ? "Guardar cambios" : "Crear laboratorio"}
          </button>
        </footer>
      </form>
    </Modal>
  );
}

function PlaceDialog({ api, lab, seat, unassigned, onClose, onSaved }) {
  const [equipmentId, setEquipmentId] = useState(
    unassigned[0] ? String(unassigned[0].id) : "",
  );
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const options = unassigned.filter((e) =>
    `${e.code} ${e.name} ${e.category}`
      .toLocaleLowerCase("es")
      .includes(search.trim().toLocaleLowerCase("es")),
  );
  async function submit(event) {
    event.preventDefault();
    if (busy || !equipmentId) return;
    setBusy(true);
    setError("");
    try {
      await api.placeEquipment(lab.id, {
        equipmentId: Number(equipmentId),
        ...seat,
      });
      onSaved();
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  }
  return (
    <Modal
      title={`Puesto ${seatName(seat.row, seat.column)}`}
      subtitle={`Elige el equipo que va en este puesto de ${lab.name}.`}
      onClose={onClose}
      busy={busy}
    >
      <form onSubmit={submit}>
        <fieldset className="form-fields" disabled={busy}>
          <label>
            Buscar
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Código, nombre o categoría"
            />
          </label>
          <label>
            Equipo sin puesto
            <select
              value={equipmentId}
              onChange={(e) => setEquipmentId(e.target.value)}
              required
              size={Math.min(Math.max(options.length, 2), 8)}
            >
              {options.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.code} · {e.name}
                  {e.responsible ? ` · ${e.responsible.name}` : ""}
                </option>
              ))}
            </select>
            {!unassigned.length && (
              <small>Todos los equipos ya tienen un puesto.</small>
            )}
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
          <button className="primary" disabled={busy || !equipmentId}>
            {busy ? (
              <LoaderCircle size={17} className="spin" />
            ) : (
              <Plus size={17} />
            )}
            Colocar equipo
          </button>
        </footer>
      </form>
    </Modal>
  );
}

function LabDetail({ api, labId, user, onBack, onDeleted, onNavigate }) {
  const revision = useRealtimeRevision();
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [acta, setActa] = useState(null);
  const [action, setAction] = useState(null);
  const [selected, setSelected] = useState([]);
  const [placing, setPlacing] = useState(null);
  const [confirming, setConfirming] = useState(null);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(0);
  const manager = canManage(user.role);

  useEffect(() => {
    let active = true;
    api
      .lab(labId)
      .then((r) => {
        if (!active) return;
        setData(r);
        setError("");
        // Si un equipo seleccionado salió del laboratorio, deja de estar seleccionado.
        const ids = new Set(r.equipment.map((e) => e.id));
        setSelected((list) => list.filter((id) => ids.has(id)));
      })
      .catch((e) => active && setError(e.message));
    return () => {
      active = false;
    };
  }, [api, labId, revision, reload]);

  const bySeat = useMemo(() => {
    const map = new Map();
    for (const e of data?.equipment || [])
      map.set(`${e.seat.row}-${e.seat.column}`, e);
    return map;
  }, [data]);

  if (error && !data)
    return (
      <div className="error" role="alert">
        {error}
      </div>
    );
  if (!data) return <p className="form-hint">Cargando laboratorio…</p>;
  const { lab, equipment, unassigned } = data;
  const chosen = equipment.filter((e) => selected.includes(e.id));
  const toggle = (id) =>
    setSelected((list) =>
      list.includes(id) ? list.filter((x) => x !== id) : [...list, id],
    );

  async function removeSelected() {
    try {
      for (const e of chosen) await api.unplaceEquipment(lab.id, e.id);
      setNotice(`${chosen.length} equipo(s) quedaron sin puesto.`);
      setSelected([]);
    } finally {
      // Si falla a la mitad, se ve cuáles ya salieron del laboratorio.
      setReload((n) => n + 1);
    }
  }

  async function setActive(active) {
    const { message } = await api.setLabActive(lab.id, active);
    // Al deshabilitarlo ya queda el aviso fijo del laboratorio.
    setNotice(active ? message : "");
    setReload((n) => n + 1);
  }

  async function enable() {
    setBusy(true);
    setError("");
    try {
      await setActive(true);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function removeLab() {
    await api.deleteLab(lab.id);
    onDeleted();
  }

  // Cada confirmación: qué se pregunta y qué se hace si se acepta.
  const confirmations = {
    deshabilitar: {
      title: `Deshabilitar ${lab.name}`,
      message:
        "No recibirá equipos hasta que lo habilites otra vez. Sus datos se conservan.",
      confirmLabel: "Deshabilitar",
      onConfirm: () => setActive(false),
    },
    eliminar: {
      title: `Eliminar ${lab.name}`,
      message:
        "Se borra el laboratorio con su foto y no se puede recuperar. Si solo quieres dejar de usarlo, deshabilítalo.",
      confirmLabel: "Eliminar laboratorio",
      danger: true,
      onConfirm: removeLab,
    },
    quitar: {
      title: `Quitar ${chosen.length} equipo(s) de ${lab.name}`,
      message:
        "Quedarán sin puesto, pero siguen en el catálogo. Puedes colocarlos otra vez desde un puesto libre.",
      confirmLabel: "Quitar del laboratorio",
      onConfirm: removeSelected,
    },
  };

  const rows = Array.from({ length: lab.rows }, (_, i) => i + 1);
  const columns = Array.from({ length: lab.columns }, (_, i) => i + 1);

  return (
    <>
      <div className="page-heading">
        <div>
          <button className="text-button" onClick={onBack}>
            <ArrowLeft size={18} /> Volver a laboratorios
          </button>
          <h1>{lab.name}</h1>
          <p>
            {lab.building || "Sin ubicación registrada"} · {equipment.length} de{" "}
            {lab.seats} puestos ocupados
          </p>
        </div>
        {manager && (
          <div className="document-actions">
            <button className="secondary" onClick={() => setEditing(true)}>
              <Pencil size={17} /> Modificar
            </button>
            <button
              className="secondary"
              onClick={() =>
                lab.active ? setConfirming("deshabilitar") : enable()
              }
              disabled={busy || (lab.active && equipment.length > 0)}
              title={
                lab.active && equipment.length
                  ? "Para deshabilitarlo, el laboratorio debe estar vacío."
                  : undefined
              }
            >
              <Power size={17} /> {lab.active ? "Deshabilitar" : "Habilitar"}
            </button>
            {!equipment.length && (
              <button
                className="secondary"
                onClick={() => setConfirming("eliminar")}
              >
                <Trash2 size={17} /> Eliminar
              </button>
            )}
          </div>
        )}
      </div>
      {!lab.active && (
        <div className="notice" role="status">
          Este laboratorio está deshabilitado: no recibe equipos nuevos ni
          traslados.
        </div>
      )}
      {lab.photo && (
        <img
          className="lab-photo"
          src={lab.photo}
          alt={`Foto de ${lab.name}`}
        />
      )}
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
      {acta && (
        <div className="notice acta-notice" role="status">
          <span>
            {acta.document
              ? `Acta ${acta.document.folio} generada. Fírmala y pide al jefe de laboratorio que la apruebe.`
              : `La acción se aplicó, pero el acta no se generó (${acta.actaError}). Puedes generarla en Documentos.`}
          </span>
          {onNavigate && (
            <button
              className="secondary"
              onClick={() => onNavigate("documentos")}
            >
              Ir a Documentos
            </button>
          )}
        </div>
      )}
      <div className="seat-legend" aria-label="Colores por estado">
        {Object.entries(statusLabels)
          .filter(([s]) => s !== "deshabilitado")
          .map(([status, label]) => (
            <span key={status}>
              <i className={`seat-dot seat-${status}`} /> {label}
            </span>
          ))}
        <span>
          <i className="seat-dot seat-empty" /> Puesto libre
        </span>
        {manager && (
          <span>
            <i className="seat-dot seat-selected" /> Seleccionado
          </span>
        )}
      </div>
      <div className="seat-room">
        <div className="seat-front">Frente del laboratorio</div>
        <div
          className="seat-grid"
          style={{
            gridTemplateColumns: `28px repeat(${lab.columns}, minmax(92px, 1fr))`,
          }}
        >
          <span />
          {columns.map((c) => (
            <span key={c} className="seat-axis">
              {c}
            </span>
          ))}
          {rows.map((r) => [
            <span key={`r${r}`} className="seat-axis">
              {String.fromCharCode(64 + r)}
            </span>,
            ...columns.map((c) => {
              const item = bySeat.get(`${r}-${c}`);
              if (!item)
                return manager && lab.active ? (
                  <button
                    key={`${r}-${c}`}
                    type="button"
                    className="seat seat-empty"
                    onClick={() => setPlacing({ row: r, column: c })}
                    aria-label={`Puesto ${seatName(r, c)} libre: colocar un equipo`}
                  >
                    <Plus size={16} />
                    <small>{seatName(r, c)}</small>
                  </button>
                ) : (
                  <span
                    key={`${r}-${c}`}
                    className="seat seat-empty"
                    aria-label={`Puesto ${seatName(r, c)} libre`}
                  >
                    <small>{seatName(r, c)}</small>
                  </span>
                );
              const isSelected = selected.includes(item.id);
              const content = (
                <>
                  <span className="seat-top">
                    <Monitor size={15} />
                    <small>{item.seatName}</small>
                  </span>
                  <strong>{item.code}</strong>
                  <span className="seat-name">{item.name}</span>
                  <span className="seat-code">
                    ESPE: {item.universityCode || "—"}
                  </span>
                  <span className="seat-code">
                    Serie: {item.serialNumber || "—"}
                  </span>
                  <span className="seat-owner">
                    {item.responsible?.name || "Sin responsable"}
                  </span>
                </>
              );
              const title = `${item.code} · ${item.name} · ESPE: ${item.universityCode || "sin registrar"} · Serie: ${item.serialNumber || "sin registrar"} · ${statusLabels[item.status]}${item.responsible ? ` · Responsable: ${item.responsible.name}` : ""}`;
              return manager ? (
                <button
                  key={`${r}-${c}`}
                  type="button"
                  className={`seat seat-${item.status}${isSelected ? " is-selected" : ""}`}
                  aria-pressed={isSelected}
                  title={title}
                  onClick={() => toggle(item.id)}
                >
                  {content}
                </button>
              ) : (
                <div
                  key={`${r}-${c}`}
                  className={`seat seat-${item.status}`}
                  title={title}
                >
                  {content}
                </div>
              );
            }),
          ])}
        </div>
      </div>
      {manager && chosen.length > 0 && (
        <div className="selection-bar" role="region" aria-label="Selección">
          <div>
            <strong>{chosen.length} seleccionado(s)</strong>
            <span>{chosen.map((e) => e.code).join(", ")}</span>
          </div>
          <div className="selection-actions">
            {Object.entries(actions).map(([key, info]) => {
              const Icon = actionIcons[key];
              return (
                <button
                  key={key}
                  className={`secondary${key === "baja" ? " danger-text" : ""}`}
                  onClick={() => setAction(key)}
                  disabled={busy}
                >
                  <Icon size={17} /> {info.label}
                </button>
              );
            })}
            <button
              className="secondary"
              onClick={() => setConfirming("quitar")}
              disabled={busy}
            >
              {busy ? (
                <LoaderCircle size={17} className="spin" />
              ) : (
                <X size={17} />
              )}
              Quitar del laboratorio
            </button>
            <button className="text-button" onClick={() => setSelected([])}>
              Limpiar selección
            </button>
          </div>
        </div>
      )}
      {manager && lab.active && (
        <p className="form-hint seat-help">
          Haz clic en los equipos para seleccionar uno o varios. Haz clic en un
          puesto libre para colocar un equipo. Con la selección puedes enviarlos
          a mantenimiento, trasladarlos, cambiar su responsable o darlos de
          baja; cada acción genera su acta.
        </p>
      )}
      {confirming && (
        <ConfirmDialog
          {...confirmations[confirming]}
          onClose={() => setConfirming(null)}
        />
      )}
      {placing && (
        <PlaceDialog
          api={api}
          lab={lab}
          seat={placing}
          unassigned={unassigned}
          onClose={() => setPlacing(null)}
          onSaved={() => {
            setPlacing(null);
            setNotice("");
            setReload((n) => n + 1);
          }}
        />
      )}
      {action && (
        <ActionDialog
          api={api}
          action={action}
          lab={lab}
          equipment={chosen}
          onClose={() => setAction(null)}
          onDone={(result) => {
            setAction(null);
            setNotice("");
            setActa(result);
            setSelected([]);
            setReload((n) => n + 1);
          }}
        />
      )}
      {editing && (
        <LabForm
          api={api}
          lab={lab}
          onClose={() => setEditing(false)}
          onSaved={() => {
            setEditing(false);
            setReload((n) => n + 1);
          }}
        />
      )}
    </>
  );
}

/** Laboratorios: tarjetas por localidad y, al entrar, la vista tipo butacas de cine. */
export function Labs({ api, user, onNavigate }) {
  const revision = useRealtimeRevision();
  const [labs, setLabs] = useState(null);
  const [error, setError] = useState("");
  const [open, setOpen] = useState(null);
  const [creating, setCreating] = useState(false);
  const [reload, setReload] = useState(0);
  const manager = canManage(user.role);

  useEffect(() => {
    let active = true;
    api
      .labs()
      .then((r) => active && (setLabs(r.labs), setError("")))
      .catch((e) => active && setError(e.message));
    return () => {
      active = false;
    };
  }, [api, revision, reload]);

  if (open)
    return (
      <LabDetail
        api={api}
        labId={open}
        user={user}
        onNavigate={onNavigate}
        onBack={() => {
          setOpen(null);
          setReload((n) => n + 1);
        }}
        onDeleted={() => {
          setOpen(null);
          setReload((n) => n + 1);
        }}
      />
    );

  return (
    <>
      <div className="page-heading">
        <div>
          <h1>Laboratorios</h1>
          <p>Localidades y el puesto de cada equipo.</p>
        </div>
        {manager && (
          <button className="primary" onClick={() => setCreating(true)}>
            <Plus size={18} /> Nuevo laboratorio
          </button>
        )}
      </div>
      {error && (
        <div className="error" role="alert">
          {error}
        </div>
      )}
      {labs === null && !error && (
        <p className="form-hint">Cargando laboratorios…</p>
      )}
      {labs && labs.length === 0 && (
        <div className="empty">
          <Building2 size={44} />
          <h2>Todavía no hay laboratorios</h2>
          <p>
            {manager
              ? "Crea el primero y luego coloca los equipos en sus puestos."
              : "El técnico o el jefe de laboratorio todavía no los registra."}
          </p>
        </div>
      )}
      {labs && labs.length > 0 && (
        <div className="lab-cards">
          {labs.map((lab) => (
            <button
              key={lab.id}
              className={`lab-card${lab.active ? "" : " is-inactive"}`}
              onClick={() => setOpen(lab.id)}
            >
              <span className="lab-card-cover">
                {lab.photo ? (
                  <img src={lab.photo} alt="" loading="lazy" />
                ) : (
                  <Building2 size={34} strokeWidth={1.5} />
                )}
              </span>
              <strong>{lab.name}</strong>
              {!lab.active && <span className="status">Deshabilitado</span>}
              <span className="lab-card-place">
                {lab.building || "Sin ubicación registrada"}
              </span>
              <span className="lab-card-count">
                {lab.equipment.total} / {lab.seats} puestos ocupados
              </span>
              <span className="lab-card-status">
                {Object.entries(lab.equipment.byStatus).map(([s, n]) => (
                  <span key={s}>
                    <i className={`seat-dot seat-${s}`} /> {n}{" "}
                    {statusLabels[s]?.toLocaleLowerCase("es")}
                  </span>
                ))}
              </span>
            </button>
          ))}
        </div>
      )}
      {creating && (
        <LabForm
          api={api}
          onClose={() => setCreating(false)}
          onSaved={() => {
            setCreating(false);
            setReload((n) => n + 1);
          }}
        />
      )}
    </>
  );
}
