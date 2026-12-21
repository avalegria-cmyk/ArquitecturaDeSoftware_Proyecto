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
// Envía un archivo (multipart). El navegador pone el Content-Type con el boundary.
async function upload(path, formData, method = "PUT") {
  let response;
  try {
    response = await fetch(`/api/v1${path}`, {
      method,
      credentials: "same-origin",
      headers: { "X-Requested-With": "UniEquipos" },
      body: formData,
    });
  } catch {
    throw new Error("No se pudo conectar con el servidor.");
  }
  const data = await response.json().catch(() => ({
    message:
      response.status === 413
        ? "El archivo supera el tamaño permitido."
        : "El servidor no está disponible.",
  }));
  if (!response.ok) {
    if (response.status === 401)
      window.dispatchEvent(new Event("session-expired"));
    const error = new Error(data.message || "No se pudo cargar el archivo.");
    error.status = response.status;
    throw error;
  }
  return data;
}
async function binary(path) {
  let response;
  try {
    response = await fetch(`/api/v1${path}`, { credentials: "same-origin" });
  } catch {
    throw new Error("No se pudo conectar para abrir el documento.");
  }
  if (!response.ok) {
    if (response.status === 401)
      window.dispatchEvent(new Event("session-expired"));
    const error = await response.json().catch(() => ({}));
    throw new Error(error.message || "No se pudo abrir el documento.");
  }
  return response.arrayBuffer();
}
export const api = {
  subscribeChanges,
  usage: () => request("/reports/usage"),
  equipmentResponsibles: () => request("/equipment/responsibles"),
  equipmentCategories: () => request("/equipment/categories"),
  labs: () => request("/labs"),
  lab: (id) => request(`/labs/${id}`),
  createLab: (lab) =>
    request("/labs", { method: "POST", body: JSON.stringify(lab) }),
  updateLab: ({ id, ...lab }) =>
    request(`/labs/${id}`, { method: "PUT", body: JSON.stringify(lab) }),
  setLabActive: (id, active) =>
    request(`/labs/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ active }),
    }),
  deleteLab: (id) => request(`/labs/${id}`, { method: "DELETE" }),
  placeEquipment: (labId, seat) =>
    request(`/labs/${labId}/seats`, {
      method: "PUT",
      body: JSON.stringify(seat),
    }),
  unplaceEquipment: (labId, equipmentId) =>
    request(`/labs/${labId}/seats/${equipmentId}`, { method: "DELETE" }),
  equipmentAction: (action) =>
    request("/equipment/actions", {
      method: "POST",
      body: JSON.stringify(action),
    }),
  equipmentMovements: (id) => request(`/equipment/${id}/movements`),
  mySignature: () => request("/signatures/me"),
  uploadSignature: (file, password) => {
    const form = new FormData();
    form.append("file", file);
    form.append("password", password);
    return upload("/signatures/me", form);
  },
  deleteSignature: () => request("/signatures/me", { method: "DELETE" }),
  documents: () => request("/documents"),
  documentRequests: () => request("/documents/requests"),
  createDocument: (reservationId) =>
    request("/documents", {
      method: "POST",
      body: JSON.stringify({ reservationId }),
    }),
  documentMovements: () => request("/documents/movements"),
  createActa: (movementId) =>
    request("/documents", {
      method: "POST",
      body: JSON.stringify({ movementId }),
    }),
  documentPdf: (id) => binary(`/documents/${id}/pdf`),
  signDocument: (id, space, password, visible = true) =>
    request(`/documents/${id}/signatures`, {
      method: "POST",
      body: JSON.stringify({ space, password, visible }),
    }),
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
    request("/users/me/password", {
      method: "PUT",
      body: JSON.stringify(input),
    }),
  resetPassword: (userId) =>
    request(`/users/${userId}/password-resets`, { method: "POST" }),
  updateEquipment: ({ id, ...input }) =>
    request(`/equipment/${id}`, {
      method: "PUT",
      body: JSON.stringify(input),
    }),
  disableEquipment: (id) => request(`/equipment/${id}`, { method: "DELETE" }),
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
  reportDamage: (report) =>
    request("/maintenance/damage-reports", {
      method: "POST",
      body: JSON.stringify(report),
    }),
  damageReports: (status) =>
    request(
      `/maintenance/damage-reports${status ? `?status=${encodeURIComponent(status)}` : ""}`,
    ),
  attendDamage: (id, data) =>
    request(`/maintenance/damage-reports/${id}`, {
      method: "PATCH",
      body: JSON.stringify(data),
    }),
  equipmentHistory: (id) => request(`/reports/equipment/${id}/history`),
  stats: ({ equipmentIds = [], labId = null } = {}) => {
    const query = labId
      ? `?labId=${labId}`
      : equipmentIds.length
        ? `?equipmentIds=${equipmentIds.join(",")}`
        : "";
    return request(`/reports/stats${query}`);
  },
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
