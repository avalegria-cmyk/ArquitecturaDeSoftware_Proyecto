import { useEffect, useMemo, useState } from "react";
import { FileWarning, Hourglass } from "lucide-react";
import { useRealtimeRevision } from "../../components/RealtimeContext.jsx";
import { ActionDialog } from "../labs/ActionDialog.jsx";

const horas = (n) => n.toLocaleString("es-EC", { maximumFractionDigits: 1 });
const fecha = (d) => new Date(d + "T12:00:00").toLocaleDateString("es-EC");

/**
 * Aviso de vida útil: equipos que la cumplieron (100 %) o están por cumplirla (90 %),
 * con los pasos a seguir y el botón para generar el informe de baja de los elegidos.
 */
export function LifespanAlerts({ api, items, onNavigate }) {
  const revision = useRealtimeRevision();
  const [rows, setRows] = useState([]);
  const [selected, setSelected] = useState([]);
  const [dialog, setDialog] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    api
      .usage()
      .then((r) => {
        if (!active) return;
        const alerts = r.equipment
          .filter((e) => e.lifeStatus !== "vigente")
          .sort((a, b) => b.percentUsed - a.percentUsed);
        setRows(alerts);
        // Por defecto quedan elegidos los que ya cumplieron su vida útil.
        setSelected((list) => {
          const ids = new Set(alerts.map((a) => a.id));
          const kept = list.filter((id) => ids.has(id));
          return kept.length
            ? kept
            : alerts
                .filter((a) => a.lifeStatus === "cumplida")
                .map((a) => a.id);
        });
        setError("");
      })
      .catch((e) => active && setError(e.message));
    return () => {
      active = false;
    };
  }, [api, revision]);

  const byId = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);
  const done = rows.filter((r) => r.lifeStatus === "cumplida").length;
  const soon = rows.length - done;
  // Para el acta: datos completos del catálogo (ubicación, puesto y responsable).
  const chosen = rows
    .filter((r) => selected.includes(r.id))
    .map((r) => {
      const item = byId.get(r.id) ?? r;
      const seat = item.seat;
      return {
        ...item,
        seatName: seat
          ? `${String.fromCharCode(64 + seat.row)}${seat.column}`
          : null,
      };
    });

  if (error)
    return (
      <div className="error" role="alert">
        No se pudo revisar la vida útil de los equipos: {error}
      </div>
    );
  if (!rows.length && !result) return null;

  return (
    <section className="lifespan-alert" aria-labelledby="lifespan-title">
      <div className="lifespan-head">
        <span className="lifespan-icon">
          <Hourglass size={22} />
        </span>
        <div>
          <h2 id="lifespan-title">Aviso de vida útil</h2>
          <p>
            {done > 0 &&
              (done === 1
                ? "1 equipo cumplió sus 5 años de vida útil"
                : `${done} equipos cumplieron sus 5 años de vida útil`)}
            {done > 0 && soon > 0 && " y "}
            {soon > 0 &&
              (soon === 1
                ? "1 está por cumplirla (90 % o más)"
                : `${soon} están por cumplirla (90 % o más)`)}
            {!rows.length && "No quedan equipos con la vida útil cumplida."}
          </p>
        </div>
      </div>
      {result && (
        <div className="notice acta-notice" role="status">
          <span>
            {result.document
              ? `Informe de baja ${result.document.folio} generado. Fírmalo en Documentos y luego el jefe de laboratorio lo aprueba con su firma.`
              : `Los equipos quedaron dados de baja, pero el informe no se generó (${result.actaError}). Puedes generarlo en Documentos.`}
          </span>
          <button
            className="secondary"
            onClick={() => onNavigate("documentos")}
          >
            Ir a Documentos
          </button>
        </div>
      )}
      {rows.length > 0 && (
        <>
          <ol className="lifespan-steps">
            <li>Revisa el estado real de cada equipo marcado.</li>
            <li>
              Elige los que se van a dar de baja y genera el informe de baja.
            </li>
            <li>
              Firma el informe en <b>Documentos</b> y el jefe de laboratorio lo
              aprueba con su firma.
            </li>
          </ol>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>
                    <span className="visually-hidden">Elegir</span>
                  </th>
                  <th>Equipo</th>
                  <th>Ubicación</th>
                  <th>Horas de uso</th>
                  <th>Vida útil</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <input
                        type="checkbox"
                        checked={selected.includes(r.id)}
                        onChange={() =>
                          setSelected((list) =>
                            list.includes(r.id)
                              ? list.filter((x) => x !== r.id)
                              : [...list, r.id],
                          )
                        }
                        aria-label={`Elegir ${r.code} para el informe de baja`}
                      />
                    </td>
                    <td>
                      <strong>{r.code}</strong> · {r.name}
                    </td>
                    <td>{r.location}</td>
                    <td>
                      {horas(r.totalHours)} de {horas(r.limitHours)} h
                    </td>
                    <td>
                      <span className={`status-pill life-pill-${r.lifeStatus}`}>
                        {r.lifeStatus === "cumplida"
                          ? `Cumplida el ${fecha(r.usefulLifeEnds)}`
                          : `${horas(r.percentUsed)} % · termina el ${fecha(r.usefulLifeEnds)}`}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="lifespan-actions">
            <button
              className="danger"
              disabled={!chosen.length}
              onClick={() => setDialog(true)}
            >
              <FileWarning size={17} /> Generar informe de baja ({chosen.length}
              )
            </button>
          </div>
        </>
      )}
      {dialog && (
        <ActionDialog
          api={api}
          action="baja"
          equipment={chosen}
          onClose={() => setDialog(false)}
          onDone={(r) => {
            setDialog(false);
            setResult(r);
            setSelected([]);
          }}
        />
      )}
    </section>
  );
}
