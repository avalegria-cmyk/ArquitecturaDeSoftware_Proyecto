import { subscribeChanges } from "./realtime.js";
export async function request(path, options = {}) {
  const { notifySessionExpiry = true, ...fetchOptions } = options;
  let response;
  try {
    response = await fetch(`/api/v1${path}`, {
      credentials: "same-origin",
      ...fetchOptions,
      headers: {
        "Content-Type": "application/json",
        "X-Requested-With": "UniEquipos",
        ...options.headers,
      },
    });
  } catch {
    throw new Error(
      "No se pudo conectar con el servidor. Comprueba que el sistema esté iniciado.",
    );
  }
  const data = await response.json().catch(() => ({
    message:
      response.status === 413
        ? "La foto supera el tamaño permitido. Toma otra foto."
        : response.status === 429
          ? "Demasiados intentos. Espera un minuto y vuelve a intentar."
          : "El servidor no está disponible.",
  }));
  if (!response.ok) {
    const error = new Error(
      data.message || "No se pudo completar la solicitud.",
    );
    error.status = response.status;
    if (
      notifySessionExpiry &&
      response.status === 401 &&
      path !== "/auth/session"
    )
      window.dispatchEvent(new Event("session-expired"));
    throw error;
  }
  return data;
}
export const api = {
  subscribeChanges,
  reports: () => request("/reports"),
  exportReport: async (id = null) => {
    let response;
    try {
      response = await fetch(
        `/api/v1/reports/excel${id ? `?equipmentId=${id}` : ""}`,
        { credentials: "same-origin" },
      );
    } catch {
      throw new Error("No se pudo conectar para descargar el Excel.");
    }
    if (!response.ok) {
      if (response.status === 401)
        window.dispatchEvent(new Event("session-expired"));
      const error = await response.json().catch(() => ({}));
      throw new Error(error.message || "No se pudo exportar el Excel.");
    }
    const url = URL.createObjectURL(await response.blob());
    const link = document.createElement("a");
    link.href = url;
    link.download = `UniEquipos-${id ? `equipo-${id}` : "general"}.xlsx`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  },
  me: () => request("/users/me", { notifySessionExpiry: false }),
  login: (email, password) =>
    request("/auth/session", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    }),
  logout: () => request("/auth/session", { method: "DELETE" }),
  equipment: () => request("/equipment"),
  users: () => request("/users"),
  changePassword: (input) =>
    request("/users/me/password", { method: "PUT", body: JSON.stringify(input) }),
  resetPassword: (userId) =>
    request(`/users/${userId}/password-resets`, { method: "POST" }),
  updateEquipment: ({ id, ...input }) =>
    request(`/equipment/${id}`, {
      method: "PUT",
      body: JSON.stringify(input),
    }),
  disableEquipment: (id) =>
    request(`/equipment/${id}`, { method: "DELETE" }),
  createEquipment: (equipment) =>
    request("/equipment", { method: "POST", body: JSON.stringify(equipment) }),
  reservations: () => request("/reservations"),
  completeMaintenance: (input) =>
    request("/maintenance/reviews", {
      method: "POST",
      body: JSON.stringify(input),
    }),
  maintenanceReviews: () => request("/maintenance/reviews"),
  maintenance: () => request("/maintenance"),
  loans: () => request("/loans"),
  recordLoan: (phase, { reservationId, ...payload }) =>
    phase === "inicio"
      ? request("/loans", {
          method: "POST",
          body: JSON.stringify({ reservationId, ...payload }),
        })
      : request(`/loans/${reservationId}`, {
          method: "PATCH",
          body: JSON.stringify({ status: "devuelto", ...payload }),
        }),
  approvals: () => request("/approvals"),
  reviewReservation: ({ reservationId, ...decision }) =>
    request(`/reservations/${reservationId}/decisions`, {
      method: "POST",
      body: JSON.stringify(decision),
    }),
  responsibleTeachers: () => request("/teachers"),
  availability: (interval = {}) =>
    request(
      `/availability${Object.keys(interval).length ? "?" + new URLSearchParams(interval) : ""}`,
    ),
  createReservation: (reservation) =>
    request("/reservations", {
      method: "POST",
      body: JSON.stringify(reservation),
    }),
};
