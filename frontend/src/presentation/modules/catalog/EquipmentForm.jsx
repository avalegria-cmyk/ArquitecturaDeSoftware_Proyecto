import { useEffect, useState } from "react";
import { Plus, LoaderCircle } from "lucide-react";
import { preparePhoto, photoSize } from "../../../infrastructure/photo.js";
import { Modal } from "../../components/Modal.jsx";
const initial = {
  code: "",
  name: "",
  category: "",
  status: "disponible",
  location: "",
  description: "",
  entryDate: "",
  responsibleId: "",
  universityCode: "",
  serialNumber: "",
  labId: "",
  seat: "",
};
// Respaldo por si no se puede leer la lista del catálogo (es la misma que valida el servidor).
const CATEGORIES = [
  "Computadoras",
  "Laptops",
  "Cámaras",
  "Proyectores",
  "IoT y electrónica",
  "Audiovisuales",
  "Equipos de laboratorio",
  "Otros",
];
const PREFIX = {
  Computadoras: "ESC",
  Laptops: "LAP",
  Cámaras: "CAM",
  Proyectores: "PRO",
  "IoT y electrónica": "IOT",
  Audiovisuales: "AV",
  Laboratorio: "LAB",
  "Equipos de laboratorio": "LAB",
};
const seatName = (row, column) => `${String.fromCharCode(64 + row)}${column}`;
// Fecha de hoy en Ecuador (AAAA-MM-DD) para el campo de ingreso.
const today = () =>
  new Date().toLocaleDateString("en-CA", { timeZone: "America/Guayaquil" });
export function EquipmentForm({
  api,
  items,
  onClose,
  onSaved,
  equipment = null,
}) {
  const [form, setForm] = useState(
    equipment
      ? Object.fromEntries(
          Object.keys(initial).map((key) => [
            key,
            key === "responsibleId"
              ? String(equipment.responsible?.id ?? "")
              : key === "labId" || key === "seat"
                ? ""
                : (equipment[key] ?? ""),
          ]),
        )
      : { ...initial, entryDate: today() },
  );
  const [photos, setPhotos] = useState([]),
    [removeImageIds, setRemoveImageIds] = useState([]),
    [processing, setProcessing] = useState(false);
  const existing = (equipment?.images || []).filter(
    (image) => !removeImageIds.includes(image.id),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [responsibles, setResponsibles] = useState(null);
  const [categoryList, setCategoryList] = useState(CATEGORIES);
  const [labs, setLabs] = useState(null);
  const [freeSeats, setFreeSeats] = useState(null);
  useEffect(() => {
    let active = true;
    api
      .equipmentResponsibles()
      .then((r) => active && setResponsibles(r.responsibles))
      .catch((e) => active && (setResponsibles([]), setError(e.message)));
    api
      .equipmentCategories()
      .then((r) => active && setCategoryList(r.categories))
      .catch(() => {});
    if (!equipment)
      api
        .labs()
        .then(
          (r) => active && setLabs(r.labs.filter((l) => l.active !== false)),
        )
        .catch((e) => active && (setLabs([]), setError(e.message)));
    return () => {
      active = false;
    };
  }, [api, equipment]);
  // Puestos libres del laboratorio elegido; se propone el primero.
  useEffect(() => {
    if (!form.labId) {
      setFreeSeats(null);
      return;
    }
    let active = true;
    setFreeSeats(null);
    api
      .lab(form.labId)
      .then(({ lab, equipment: placed }) => {
        if (!active) return;
        const taken = new Set(
          placed.map((e) => `${e.seat.row}-${e.seat.column}`),
        );
        const free = [];
        for (let row = 1; row <= lab.rows; row++)
          for (let column = 1; column <= lab.columns; column++)
            if (!taken.has(`${row}-${column}`))
              free.push({ key: `${row}-${column}`, row, column });
        setFreeSeats(free);
        setForm((f) => ({ ...f, seat: free[0]?.key ?? "" }));
      })
      .catch((e) => active && (setFreeSeats([]), setError(e.message)));
    return () => {
      active = false;
    };
  }, [api, form.labId]);
  // Al editar, un equipo antiguo puede tener una categoría que ya no está en la lista.
  const categories =
    equipment && !categoryList.includes(equipment.category)
      ? [equipment.category, ...categoryList]
      : categoryList;
  // Las computadoras y laptops siempre se registran con sus dos códigos.
  const codesRequired =
    !equipment && ["Computadoras", "Laptops"].includes(form.category);
  const update = (event) =>
    setForm({ ...form, [event.target.name]: event.target.value });
  async function submit(event) {
    event.preventDefault();
    if (busy || processing) return;
    setBusy(true);
    setError("");
    try {
      const { labId, seat, ...fields } = form;
      const payload = {
        ...Object.fromEntries(
          Object.entries(fields)
            .map(([key, value]) => [key, value.trim()])
            .filter(
              ([key, value]) =>
                !["entryDate", "responsibleId"].includes(key) || value,
            )
            .map(([key, value]) =>
              key === "responsibleId" ? [key, Number(value)] : [key, value],
            ),
        ),
        photos: photos.map((photo) => photo.base64),
      };
      // Vacío: al crear no se envía y al editar se borra el código guardado.
      for (const key of ["universityCode", "serialNumber"])
        if (!payload[key]) {
          if (equipment) payload[key] = null;
          else delete payload[key];
        }
      if (!equipment) {
        const [row, column] = seat.split("-").map(Number);
        delete payload.location;
        payload.labId = Number(labId);
        payload.seat = { row, column };
      }
      if (equipment) {
        await api.updateEquipment({
          ...payload,
          id: equipment.id,
          removeImageIds,
        });
        const refreshed = await api.equipment();
        onSaved(
          refreshed.equipment.find((item) => item.id === equipment.id) ||
            equipment,
        );
      } else {
        const result = await api.createEquipment(payload);
        onSaved(result.equipment);
      }
    } catch (error) {
      setError(error.message);
      setBusy(false);
    }
  }
  async function addPhotos(files) {
    if (!files.length) return;
    if (existing.length + photos.length + files.length > 5) {
      setError("Puedes guardar hasta 5 imágenes por equipo.");
      return;
    }
    setProcessing(true);
    setError("");
    try {
      const prepared = [];
      for (const file of files) prepared.push(await preparePhoto(file));
      setPhotos((current) => [...current, ...prepared]);
    } catch (error) {
      setError(error.message);
    } finally {
      setProcessing(false);
    }
  }
  return (
    <Modal
      title={equipment ? "Modificar equipo" : "Agregar equipo"}
      subtitle="Registra una unidad física con su propio código de inventario."
      onClose={onClose}
      busy={busy || processing}
    >
      <form onSubmit={submit}>
        <fieldset className="form-fields" disabled={busy || processing}>
          <div className="form-grid">
            <label>
              Código de inventario
              <input
                readOnly
                value={
                  equipment && equipment.category === form.category
                    ? equipment.code
                    : form.category
                      ? `${PREFIX[form.category] || "EQ"}-Automático`
                      : "Selecciona primero la categoría"
                }
              />
              <small>
                El consecutivo definitivo se asigna al guardar. Si cambias la
                categoría se genera un código de esa categoría.
              </small>
            </label>
            <label>
              Código de la universidad
              <input
                name="universityCode"
                value={form.universityCode}
                onChange={update}
                placeholder="35067397"
                maxLength={60}
                required={codesRequired}
                aria-describedby="university-code-help"
              />
              <small id="university-code-help" className="form-hint">
                El número de la etiqueta de la ESPE.
                {!codesRequired && " Opcional."}
              </small>
            </label>
            <label>
              Número de serie
              <input
                name="serialNumber"
                value={form.serialNumber}
                onChange={update}
                placeholder="El «Serial No.» del fabricante"
                maxLength={60}
                required={codesRequired}
                aria-describedby="serial-number-help"
              />
              <small id="serial-number-help" className="form-hint">
                Está en la etiqueta de fábrica, detrás del equipo.
                {!codesRequired && " Opcional."}
              </small>
            </label>
            <label>
              Nombre del equipo
              <input
                name="name"
                value={form.name}
                onChange={update}
                placeholder="Kit de desarrollo ESP32"
                maxLength={120}
                required
              />
            </label>
            <label>
              Categoría
              <select
                name="category"
                value={form.category}
                onChange={update}
                required
              >
                <option value="">Selecciona la categoría</option>
                {categories.map((c) => (
                  <option value={c} key={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {equipment ? "Estado del equipo" : "Estado inicial"}
              <select
                disabled={
                  equipment?.status === "prestado" ||
                  equipment?.status === "mantenimiento"
                }
                name="status"
                value={form.status}
                onChange={update}
                required
              >
                {equipment?.status === "prestado" && (
                  <option value="prestado">En préstamo</option>
                )}
                {equipment?.status === "deshabilitado" && (
                  <option value="deshabilitado">Deshabilitado</option>
                )}
                <option value="disponible">Disponible</option>
                <option value="mantenimiento">En mantenimiento</option>
                <option value="fuera_servicio">Fuera de servicio</option>
              </select>
            </label>
            <label>
              Fecha de ingreso
              <input
                type="date"
                name="entryDate"
                value={form.entryDate}
                onChange={update}
                max={today()}
                required={!equipment}
                aria-describedby="entry-date-help"
              />
              <small id="entry-date-help" className="form-hint">
                Desde esta fecha se cuentan sus horas de uso.
              </small>
            </label>
            <label>
              Responsable
              <select
                name="responsibleId"
                value={form.responsibleId}
                onChange={update}
                required={!equipment || !equipment.responsible}
                aria-describedby="responsible-help"
              >
                <option value="">
                  {responsibles === null
                    ? "Cargando responsables…"
                    : "Selecciona quién está a cargo"}
                </option>
                {equipment?.responsible &&
                  responsibles &&
                  !responsibles.some(
                    (r) => r.id === equipment.responsible.id,
                  ) && (
                    <option value={equipment.responsible.id}>
                      {equipment.responsible.name} (actual)
                    </option>
                  )}
                {(responsibles || []).map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name} ·{" "}
                    {r.role === "administrador"
                      ? "Jefe de laboratorio"
                      : "Técnico de laboratorio"}
                  </option>
                ))}
              </select>
              <small id="responsible-help" className="form-hint">
                El jefe o un técnico de laboratorio.
              </small>
            </label>
            {equipment ? (
              <label className="full-width">
                Ubicación
                <input
                  readOnly
                  value={
                    equipment.seat
                      ? `${equipment.location} · puesto ${seatName(equipment.seat.row, equipment.seat.column)}`
                      : equipment.location
                  }
                  aria-describedby="location-help"
                />
                <small id="location-help" className="form-hint">
                  Para cambiarlo de laboratorio usa <b>Trasladar</b> en
                  Laboratorios; así queda el acta.
                </small>
              </label>
            ) : (
              <>
                <label>
                  Ubicación (laboratorio)
                  <select
                    name="labId"
                    value={form.labId}
                    onChange={update}
                    required
                  >
                    <option value="">
                      {labs === null
                        ? "Cargando laboratorios…"
                        : "Selecciona el laboratorio"}
                    </option>
                    {(labs || []).map((l) => (
                      <option
                        key={l.id}
                        value={l.id}
                        disabled={l.equipment.total >= l.seats}
                      >
                        {l.name} · {l.seats - l.equipment.total} puesto(s)
                        libre(s)
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Puesto
                  <select
                    name="seat"
                    value={form.seat}
                    onChange={update}
                    required
                    disabled={!form.labId || !freeSeats?.length}
                  >
                    {!form.labId && (
                      <option value="">Elige primero el laboratorio</option>
                    )}
                    {form.labId && freeSeats === null && (
                      <option value="">Cargando puestos…</option>
                    )}
                    {freeSeats?.length === 0 && (
                      <option value="">No hay puestos libres</option>
                    )}
                    {(freeSeats || []).map((s) => (
                      <option key={s.key} value={s.key}>
                        {seatName(s.row, s.column)}
                      </option>
                    ))}
                  </select>
                </label>
              </>
            )}
            <label className="full-width">
              Descripción y condición
              <textarea
                name="description"
                value={form.description}
                onChange={update}
                placeholder="Características, accesorios incluidos y condición del equipo."
                maxLength={2000}
                rows={4}
                required
              />
            </label>
          </div>
          <section className="reservation-section">
            <h3>Imágenes del equipo</h3>
            <p className="form-hint">
              Hasta 5 fotos. Se comprimen antes de subir. La primera se muestra
              en el catálogo.
            </p>
            <div className="inventory-images">
              {existing.map((image) => (
                <figure key={image.id}>
                  <img src={image.url} alt="Imagen actual del equipo" />
                  <button
                    type="button"
                    className="secondary"
                    onClick={() =>
                      setRemoveImageIds((ids) => [...ids, image.id])
                    }
                  >
                    Quitar imagen
                  </button>
                </figure>
              ))}
              {photos.map((photo, index) => (
                <figure key={index}>
                  <img src={photo.preview} alt="Nueva imagen del equipo" />
                  <small>{photoSize(photo.size)}</small>
                  <button
                    type="button"
                    className="secondary"
                    onClick={() =>
                      setPhotos((items) => items.filter((_, i) => i !== index))
                    }
                  >
                    Quitar imagen
                  </button>
                </figure>
              ))}
            </div>
            <label>
              Agregar fotos
              <input
                type="file"
                multiple
                accept="image/jpeg,image/png,image/webp"
                disabled={
                  processing || busy || existing.length + photos.length >= 5
                }
                onChange={(event) => {
                  const files = Array.from(event.target.files);
                  event.target.value = "";
                  addPhotos(files);
                }}
              />
            </label>
            {processing && <p role="status">Comprimiendo imágenes…</p>}
          </section>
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
            disabled={busy || processing}
          >
            Cancelar
          </button>
          <button className="primary" disabled={busy || processing}>
            {busy ? (
              <LoaderCircle size={17} className="spin" />
            ) : (
              <Plus size={17} />
            )}{" "}
            {busy
              ? "Guardando…"
              : equipment
                ? "Guardar cambios"
                : "Agregar equipo"}
          </button>
        </footer>
      </form>
    </Modal>
  );
}
