// Solicitudes de reserva que esperan la decisión de quien inició sesión.
export const pendingDecisions = (reservations) =>
  reservations.filter((r) => r.canDecide);

// Las que no estaban en la consulta anterior. La primera consulta no avisa:
// al entrar solo se muestra el número pendiente, sin sonido.
export function newArrivals(knownIds, pending) {
  if (!knownIds) return [];
  return pending.filter((r) => !knownIds.has(r.id));
}
