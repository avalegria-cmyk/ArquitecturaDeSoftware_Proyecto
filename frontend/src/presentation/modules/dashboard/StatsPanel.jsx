import { useEffect, useState } from "react";
import { BarChart3, LoaderCircle } from "lucide-react";
import { useRealtimeRevision } from "../../components/RealtimeContext.jsx";

const horas = (n) =>
  n == null ? "—" : n.toLocaleString("es-EC", { maximumFractionDigits: 1 });
const statusLabels = {
  disponible: "Disponibles",
  prestado: "En préstamo",
  mantenimiento: "En mantenimiento",
  fuera_servicio: "Fuera de servicio",
};
const lifeLabels = {
  vigente: "Vigente",
  por_cumplir: "Por cumplir",
  cumplida: "Cumplida",
};
const monthName = (m) =>
  new Date(`${m}-15T12:00:00`).toLocaleDateString("es-EC", {
    month: "short",
    year: "2-digit",
  });

/** Préstamos por mes: una sola serie, barras con tooltip y tabla de respaldo. */
function MonthlyLoans({ months }) {
  const max = Math.max(1, ...months.map((m) => m.loans));
  return (
    <figure className="month-chart">
      <figcaption>Préstamos de los últimos 6 meses</figcaption>
      <div className="month-bars" role="list">
        {months.map((m) => {
          const label = `${monthName(m.month)}: ${m.loans} préstamo(s), ${horas(m.hours)} h`;
          return (
            <div
              key={m.month}
              className="month-bar"
              role="listitem"
              aria-label={label}
              title={label}
              tabIndex={0}
            >
              <span className="month-value">{m.loans || ""}</span>
              <span
                className="month-fill"
                style={{ height: `${(m.loans / max) * 100}%` }}
              />
              <span className="month-label">{monthName(m.month)}</span>
            </div>
          );
        })}
      </div>
      <details className="month-table">
        <summary>Ver tabla</summary>
        <table>
          <thead>
            <tr>
              <th>Mes</th>
              <th>Préstamos</th>
              <th>Horas</th>
            </tr>
          </thead>
          <tbody>
            {months.map((m) => (
              <tr key={m.month}>
                <td>{monthName(m.month)}</td>
                <td>{m.loans}</td>
                <td>{horas(m.hours)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}

/** Estadísticas del dashboard: todos los equipos, un laboratorio o los equipos elegidos. */
export function StatsPanel({ api, items }) {
  const revision = useRealtimeRevision();
  const [scope, setScope] = useState("todos");
  const [labs, setLabs] = useState([]);
  const [labId, setLabId] = useState("");
  const [picked, setPicked] = useState([]);
  const [search, setSearch] = useState("");
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    api
      .labs()
      .then((r) => active && setLabs(r.labs))
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [api, revision]);

  const ready =
    scope === "todos" ||
    (scope === "laboratorio" && labId) ||
    (scope === "equipos" && picked.length);
  const pickedKey = picked.join(",");

  useEffect(() => {
    if (!ready) {
      setData(null);
      return;
    }
    let active = true;
    setLoading(true);
    api
      .stats(
        scope === "laboratorio"
          ? { labId: Number(labId) }
          : scope === "equipos"
            ? { equipmentIds: pickedKey.split(",").map(Number) }
            : {},
      )
      .then((r) => active && (setData(r), setError("")))
      .catch((e) => active && (setData(null), setError(e.message)))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [api, scope, labId, pickedKey, ready, revision]);

  const active = items.filter((i) => i.status !== "deshabilitado");
  const options = active.filter((i) =>
    `${i.code} ${i.name} ${i.location}`
      .toLocaleLowerCase("es")
      .includes(search.trim().toLocaleLowerCase("es")),
  );
  const t = data?.totals;

  return (
    <section className="stats-panel" aria-labelledby="stats-title">
      <div className="section-heading">
        <div>
          <h2 id="stats-title">
            <BarChart3 size={20} /> Estadísticas de uso
          </h2>
        </div>
      </div>
      <div className="stats-filters">
        <div role="group" aria-label="Qué equipos" className="segmented">
          {[
            ["todos", "Todos los equipos"],
            ["laboratorio", "Un laboratorio"],
            ["equipos", "Equipos elegidos"],
          ].map(([value, label]) => (
            <button
              key={value}
              type="button"
              className={scope === value ? "is-active" : ""}
              aria-pressed={scope === value}
              onClick={() => setScope(value)}
            >
              {label}
            </button>
          ))}
        </div>
        {scope === "laboratorio" && (
          <select
            value={labId}
            onChange={(e) => setLabId(e.target.value)}
            aria-label="Laboratorio"
          >
            <option value="">Selecciona el laboratorio</option>
            {labs.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name} · {l.equipment.total} equipo(s)
              </option>
            ))}
          </select>
        )}
      </div>
      {scope === "equipos" && (
        <div className="stats-picker">
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por código, nombre o ubicación"
            aria-label="Buscar equipos"
          />
          <div className="stats-picker-list">
            {options.map((i) => (
              <label key={i.id}>
                <input
                  type="checkbox"
                  checked={picked.includes(i.id)}
                  onChange={() =>
                    setPicked((list) =>
                      list.includes(i.id)
                        ? list.filter((x) => x !== i.id)
                        : [...list, i.id],
                    )
                  }
                />
                <b>{i.code}</b> {i.name}
              </label>
            ))}
          </div>
          <small>
            {picked.length
              ? `${picked.length} equipo(s) elegido(s).`
              : "Elige uno o varios equipos."}
          </small>
        </div>
      )}
      {error && (
        <div className="error" role="alert">
          {error}
        </div>
      )}
      {loading && !data && (
        <p className="form-hint">
          <LoaderCircle size={16} className="spin" /> Calculando…
        </p>
      )}
      {data && (
        <div className={loading ? "stats-body is-loading" : "stats-body"}>
          <div className="stats-kpis">
            {[
              ["Equipos", t.equipment],
              ["Horas de uso (total)", `${horas(t.totalHours)} h`],
              [`Préstamos (${horas(t.loanHours)} h en total)`, t.loans],
              ["Préstamos en curso", t.activeLoans],
              ["Revisiones", t.reviews],
              [
                "Reportes de daño",
                `${t.damageReports}${t.pendingDamageReports ? ` (${t.pendingDamageReports} pendiente)` : ""}`,
              ],
              [
                "Vida útil usada (promedio)",
                t.averagePercentUsed == null
                  ? "—"
                  : `${horas(t.averagePercentUsed)} %`,
              ],
            ].map(([label, value]) => (
              <div key={label} className="kpi">
                <strong>{value}</strong>
                <span>{label}</span>
              </div>
            ))}
          </div>
          <div className="stats-grid">
            <MonthlyLoans months={data.monthlyLoans} />
            <div className="stats-breakdown">
              <h3>Estado actual</h3>
              <ul>
                {Object.entries(statusLabels).map(([s, label]) => (
                  <li key={s}>
                    <i className={`seat-dot seat-${s}`} /> {label}
                    <b>{data.byStatus[s] ?? 0}</b>
                  </li>
                ))}
              </ul>
              <h3>Vida útil</h3>
              <ul>
                {Object.entries(lifeLabels).map(([s, label]) => (
                  <li key={s}>
                    <span className={`status-pill life-pill-${s}`}>
                      {label}
                    </span>
                    <b>{data.byLife[s] ?? 0}</b>
                  </li>
                ))}
              </ul>
            </div>
          </div>
          {data.equipment.length <= 30 && (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Equipo</th>
                    <th>Horas de uso</th>
                    <th>Préstamos</th>
                    <th>Revisiones</th>
                    <th>Daños</th>
                    <th>Vida útil</th>
                  </tr>
                </thead>
                <tbody>
                  {data.equipment.map((e) => (
                    <tr key={e.id}>
                      <td>
                        <strong>{e.code}</strong> · {e.name}
                        <br />
                        <small>{e.location}</small>
                      </td>
                      <td>{horas(e.totalHours)} h</td>
                      <td>
                        {e.loans} · {horas(e.loanHours)} h
                      </td>
                      <td>{e.reviews}</td>
                      <td>{e.damageReports}</td>
                      <td>
                        {e.lifeStatus ? (
                          <span
                            className={`status-pill life-pill-${e.lifeStatus}`}
                          >
                            {horas(e.percentUsed)} %
                          </span>
                        ) : (
                          "Sin fecha de ingreso"
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
