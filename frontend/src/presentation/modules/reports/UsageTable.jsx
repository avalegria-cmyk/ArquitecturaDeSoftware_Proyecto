import { useEffect, useState } from "react";
import { Clock } from "lucide-react";
import { useRealtimeRevision } from "../../components/RealtimeContext.jsx";

const life = {
  vigente: "Vigente",
  por_cumplir: "Por cumplir",
  cumplida: "Vida útil cumplida",
};
const horas = (n) => n.toLocaleString("es-EC", { maximumFractionDigits: 1 });

/** Horas de uso de cada equipo desde su fecha de ingreso y avance de su vida útil (5 años). */
export function UsageTable({ api }) {
  const revision = useRealtimeRevision();
  const [rows, setRows] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    api
      .usage()
      .then((r) => active && (setRows(r.equipment), setError("")))
      .catch((e) => active && setError(e.message));
    return () => {
      active = false;
    };
  }, [api, revision]);
  return (
    <section className="usage-section">
      <h2>
        <Clock size={20} /> Horas de uso y vida útil
      </h2>
      <p className="form-hint">
        Cuenta 9 horas por cada día de lunes a viernes (07:00 a 16:00, feriados
        incluidos) desde la fecha de ingreso, más las horas de préstamo fuera de
        ese horario. La vida útil es de 5 años.
      </p>
      {error && (
        <div className="error" role="alert">
          {error}
        </div>
      )}
      {rows && rows.length === 0 && (
        <p className="form-hint">No hay equipos con fecha de ingreso.</p>
      )}
      {rows && rows.length > 0 && (
        <div className="table-wrap report-table">
          <table>
            <thead>
              <tr>
                <th>Equipo</th>
                <th>Ingreso</th>
                <th>Horas en jornada</th>
                <th>Horas extra de préstamo</th>
                <th>Total</th>
                <th>Vida útil</th>
                <th>Estado</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td>
                    <strong>{r.code}</strong> · {r.name}
                  </td>
                  <td>
                    {new Date(r.entryDate + "T12:00:00").toLocaleDateString(
                      "es-EC",
                    )}
                  </td>
                  <td>{horas(r.custodyHours)} h</td>
                  <td>{horas(r.loanHoursOutsideSchedule)} h</td>
                  <td>
                    <strong>{horas(r.totalHours)} h</strong>
                  </td>
                  <td>
                    <div
                      className="life-bar"
                      role="meter"
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={Math.min(r.percentUsed, 100)}
                      aria-label={`Vida útil usada de ${r.code}`}
                      title={`${horas(r.totalHours)} de ${horas(r.limitHours)} h · termina el ${new Date(r.usefulLifeEnds + "T12:00:00").toLocaleDateString("es-EC")}`}
                    >
                      <span
                        className={`life-${r.lifeStatus}`}
                        style={{ width: `${Math.min(r.percentUsed, 100)}%` }}
                      />
                    </div>
                    <small>{horas(r.percentUsed)} %</small>
                  </td>
                  <td>
                    <span className={`status-pill life-pill-${r.lifeStatus}`}>
                      {life[r.lifeStatus]}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
