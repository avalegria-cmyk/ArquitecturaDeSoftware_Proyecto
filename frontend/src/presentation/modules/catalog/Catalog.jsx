import { useEffect, useMemo, useState } from "react";
import {
  Search,
  SlidersHorizontal,
  Laptop,
  Cpu,
  Camera,
  Projector,
  CircuitBoard,
  MapPin,
  X,
  Plus,
  Pencil,
  Ban,
  History,
  TriangleAlert,
} from "lucide-react";
import { Modal } from "../../components/Modal.jsx";
import { EquipmentForm } from "./EquipmentForm.jsx";
import { EquipmentHistory } from "./EquipmentHistory.jsx";
import { DamageDialog } from "../maintenance/DamageDialog.jsx";
import { MyDamageReports } from "../maintenance/DamageReports.jsx";
import { useRealtimeRevision } from "../../components/RealtimeContext.jsx";
import { canManage } from "../../../domain/roles.js";
import { filterEquipment } from "../../../application/catalog.js";
const labels = {
  disponible: "Disponible",
  prestado: "En préstamo",
  mantenimiento: "En mantenimiento",
  fuera_servicio: "Fuera de servicio",
  deshabilitado: "Deshabilitado",
};
const icons = {
  Computadoras: Laptop,
  "IoT y electrónica": Cpu,
  Audiovisuales: Projector,
  Laboratorio: CircuitBoard,
};
export function EquipmentCard({ item, onSelect }) {
  const Icon = item.code.startsWith("CAM")
    ? Camera
    : icons[item.category] || Laptop;
  return (
    <button className="equipment-card" onClick={() => onSelect(item)}>
      <div className={"equipment-art art-" + item.category.split(" ")[0]}>
        <span>{item.code}</span>
        {item.images?.length ? (
          <img
            className="equipment-cover"
            src={item.images[0].url}
            alt={item.name}
          />
        ) : (
          <Icon size={66} strokeWidth={1.3} />
        )}
      </div>
      <div className="equipment-info">
        <span className="category">{item.category}</span>
        <h3>{item.name}</h3>
        <dl className="equipment-codes">
          <dt>Código ESPE</dt>
          <dd>{item.universityCode || "—"}</dd>
          <dt>Serie</dt>
          <dd>{item.serialNumber || "—"}</dd>
        </dl>
        <p>
          <MapPin size={13} />
          {item.location}
        </p>
        <span className={"status " + item.status}>
          <i />
          {labels[item.status]}
        </span>
      </div>
    </button>
  );
}
export function EquipmentDetail({ item, onClose, api, user }) {
  const [panel, setPanel] = useState(null);
  const [sent, setSent] = useState(null);
  useEffect(() => {
    setPanel(null);
    setSent(null);
  }, [item?.id]);
  if (!item) return null;
  const manager = user && canManage(user.role);
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <section
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="detail-title"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === "Escape" && !panel) onClose();
        }}
      >
        <button
          className="close-modal"
          autoFocus
          onClick={onClose}
          aria-label="Cerrar detalle"
        >
          <X />
        </button>
        <span className="eyebrow">{item.code}</span>
        <h2 id="detail-title">{item.name}</h2>
        <span className={"status " + item.status}>{labels[item.status]}</span>
        {!!item.images?.length && (
          <div className="inventory-images">
            {item.images.map((image) => (
              <a
                key={image.id}
                href={image.url}
                target="_blank"
                rel="noreferrer"
              >
                <img src={image.url} alt={item.name} />
              </a>
            ))}
          </div>
        )}
        <p>{item.description}</p>
        <dl>
          <dt>Código de la universidad</dt>
          <dd>{item.universityCode || "Sin registrar"}</dd>
          <dt>Número de serie</dt>
          <dd>{item.serialNumber || "Sin registrar"}</dd>
          <dt>Categoría</dt>
          <dd>{item.category}</dd>
          <dt>Ubicación</dt>
          <dd>{item.location}</dd>
          <dt>Responsable</dt>
          <dd>{item.responsible?.name || "Sin asignar"}</dd>
          {item.entryDate && (
            <>
              <dt>Fecha de ingreso</dt>
              <dd>
                {new Date(item.entryDate + "T12:00:00").toLocaleDateString(
                  "es-EC",
                )}
              </dd>
            </>
          )}
        </dl>
        <div className="notice">
          {item.status === "deshabilitado"
            ? "Esta unidad está deshabilitada. No admite reservas ni inicio de uso; su historial se conserva."
            : "Para solicitar este equipo, entra en Reservas y selecciona Realizar nueva reserva. La disponibilidad se verifica para las fechas elegidas."}
        </div>
        {sent && (
          <div className="notice" role="status">
            Reporte de daño enviado. El técnico de laboratorio lo revisará.
          </div>
        )}
        <div className="detail-actions">
          {api && item.status !== "deshabilitado" && (
            <button className="secondary" onClick={() => setPanel("dano")}>
              <TriangleAlert size={16} /> Reportar daño
            </button>
          )}
          {api && manager && (
            <button className="secondary" onClick={() => setPanel("historial")}>
              <History size={16} /> Ver historial
            </button>
          )}
          <button className="primary" onClick={onClose}>
            Volver al catálogo
          </button>
        </div>
        {panel === "dano" && (
          <DamageDialog
            api={api}
            item={item}
            onClose={() => setPanel(null)}
            onSent={(report) => {
              setPanel(null);
              setSent(report);
            }}
          />
        )}
        {panel === "historial" && (
          <EquipmentHistory
            api={api}
            item={item}
            onClose={() => setPanel(null)}
          />
        )}
      </section>
    </div>
  );
}
export function Catalog({ items, onSelect, api, user, onCreated }) {
  const [editing, setEditing] = useState(null),
    [disabling, setDisabling] = useState(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [adding, setAdding] = useState(false);
  const [notice, setNotice] = useState("");
  const [search, setSearch] = useState(""),
    [category, setCategory] = useState(""),
    [status, setStatus] = useState("");
  const revision = useRealtimeRevision();
  const [myReports, setMyReports] = useState([]);
  const manager = canManage(user.role);
  useEffect(() => {
    if (manager) return;
    let active = true;
    api
      .damageReports()
      .then((r) => active && setMyReports(r.reports))
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [api, manager, revision]);
  const filtered = useMemo(
    () => filterEquipment(items, search, category, status),
    [items, search, category, status],
  );
  return (
    <>
      <div className="page-heading">
        <div>
          <h1>Catálogo de equipos</h1>
        </div>
        <div className="catalog-actions">
          <span className="count-chip">{items.length} equipos</span>
          {canManage(user.role) && (
            <button
              className="primary"
              onClick={() => {
                setAdding(true);
                setNotice("");
              }}
            >
              <Plus size={18} /> Agregar equipo
            </button>
          )}
        </div>
      </div>
      {notice && (
        <div className="success-message" role="status">
          {notice}
        </div>
      )}
      {editing && (
        <EquipmentForm
          api={api}
          items={items}
          equipment={editing}
          onClose={() => setEditing(null)}
          onSaved={(equipment) => {
            onCreated(equipment);
            setEditing(null);
            setNotice(`Equipo ${equipment.code} modificado.`);
          }}
        />
      )}
      {disabling && (
        <Modal
          title={`Deshabilitar ${disabling.code}`}
          onClose={() => {
            if (!busy) setDisabling(null);
          }}
          busy={busy}
        >
          <p>
            Esta unidad quedará bloqueada para nuevas reservas e inicios de uso.
            Sus datos, imágenes e historial se conservan.
          </p>
          <p>
            Las reservas existentes no se eliminan; no podrán iniciar el uso de
            la unidad deshabilitada.
          </p>
          {error && (
            <div className="error" role="alert">
              {error}
            </div>
          )}
          <footer className="dialog-actions">
            <button
              className="secondary"
              disabled={busy}
              onClick={() => setDisabling(null)}
            >
              Cancelar
            </button>
            <button
              className="approval-reject"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                setError("");
                try {
                  await api.disableEquipment(disabling.id);
                  onCreated({ ...disabling, status: "deshabilitado" });
                  setNotice(
                    `Equipo ${disabling.code} deshabilitado. Historial conservado.`,
                  );
                  setDisabling(null);
                } catch (error) {
                  setError(error.message);
                } finally {
                  setBusy(false);
                }
              }}
            >
              {busy ? "Guardando…" : "Deshabilitar equipo"}
            </button>
          </footer>
        </Modal>
      )}
      {adding && (
        <EquipmentForm
          api={api}
          items={items}
          onClose={() => setAdding(false)}
          onSaved={(equipment) => {
            onCreated(equipment);
            setAdding(false);
            setNotice(`Equipo ${equipment.code} agregado al catálogo.`);
          }}
        />
      )}
      <div className="filters">
        <div className="search">
          <Search size={18} />
          <input
            aria-label="Buscar equipo"
            placeholder="Buscar por nombre, código, serie o ubicación…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <SlidersHorizontal size={18} />
        <select
          aria-label="Categoría"
          value={category}
          onChange={(e) => setCategory(e.target.value)}
        >
          <option value="">Todas las categorías</option>
          {[...new Set(items.map((e) => e.category))].map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
        <select
          aria-label="Estado"
          value={status}
          onChange={(e) => setStatus(e.target.value)}
        >
          <option value="">Todos los estados</option>
          {Object.entries(labels).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
      </div>
      <p className="results">
        {filtered.length} resultados · El estado actual no garantiza
        disponibilidad para un horario futuro.
      </p>
      {filtered.length ? (
        <div className="equipment-grid">
          {filtered.map((item) => (
            <div key={item.id} className="inventory-card">
              <EquipmentCard item={item} onSelect={onSelect} />
              {canManage(user.role) && (
                <div className="inventory-card-actions">
                  <button
                    className="secondary"
                    onClick={() => setEditing(item)}
                  >
                    <Pencil size={15} />
                    Modificar
                  </button>
                  <button
                    className="secondary"
                    disabled={
                      item.status === "deshabilitado" ||
                      item.status === "prestado"
                    }
                    title={
                      item.status === "prestado"
                        ? "Primero registra la devolución"
                        : "Deshabilitar sin eliminar el historial"
                    }
                    onClick={() => {
                      setDisabling(item);
                      setError("");
                    }}
                  >
                    <Ban size={15} />
                    {item.status === "deshabilitado"
                      ? "Deshabilitado"
                      : "Deshabilitar"}
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      ) : (
        <div className="empty">
          <Search size={34} />
          <h2>No encontramos equipos</h2>
          <p>Prueba otro nombre o cambia los filtros.</p>
          <button
            onClick={() => {
              setSearch("");
              setCategory("");
              setStatus("");
            }}
            className="secondary"
          >
            Limpiar filtros
          </button>
        </div>
      )}
      {!manager && <MyDamageReports reports={myReports} />}
    </>
  );
}
