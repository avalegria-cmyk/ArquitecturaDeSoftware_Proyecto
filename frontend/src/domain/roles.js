export const roles = {
  administrador: "Jefe de laboratorio",
  encargado: "Técnico de laboratorio",
  estudiante: "Estudiante",
  docente: "Docente",
};
export const canManage = (role) =>
  ["administrador", "encargado"].includes(role);
export const modulesFor = (role) => [
  "inicio",
  "equipos",
  "laboratorios",
  "reservas",
  ...(["docente", "administrador", "encargado"].includes(role)
    ? ["aprobaciones"]
    : []),
  "prestamos",
  ...(canManage(role) ? ["mantenimiento", "reportes", "documentos"] : []),
  ...(role === "administrador" ? ["usuarios"] : []),
  "perfil",
];
