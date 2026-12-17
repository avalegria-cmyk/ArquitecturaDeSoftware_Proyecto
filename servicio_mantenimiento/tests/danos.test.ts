import { describe, expect, test } from "bun:test";
process.env.DB_PATH = ":memory:";
const { validarReporte, atender, listar } = await import("../src/controllers/danos.controller");
const { Danos } = await import("../src/models/dano.model");

const base = {
  equipment_id: 7, equipment_code: "LAP-007", equipment_name: "Laptop", location: "Laboratorio 6",
  reporter_id: 9, reporter_name: "Ana", reporter_role: "estudiante", severity: "moderado" as const,
  description: "La pantalla parpadea al encender", photo: null, created_at: "2026-12-17T15:00:00Z",
};

describe("reportes de daño", () => {
  test("valida gravedad y descripción; la foto es opcional", () => {
    expect(() => validarReporte({ equipmentId: 1, severity: "fatal", description: "No enciende para nada" })).toThrow("gravedad");
    expect(() => validarReporte({ equipmentId: 1, severity: "leve", description: "corto" })).toThrow("Describe el daño");
    expect(validarReporte({ equipmentId: 1, severity: "grave", description: "  No enciende para nada  " })).toEqual({
      equipmentId: 1, severity: "grave", description: "No enciende para nada", photo: null,
    });
  });

  test("el estudiante solo ve sus reportes; el técnico ve todos", () => {
    Danos.crear(base);
    Danos.crear({ ...base, reporter_id: 10, reporter_name: "Luis" });
    expect(listar({ id: 9, role: "estudiante", name: "Ana" }, {}).reports.every((r) => r.reporter.id === 9)).toBe(true);
    expect(listar({ id: 3, role: "encargado", name: "Técnico" }, {}).reports.length).toBeGreaterThanOrEqual(2);
    expect(Danos.pendienteDe(7, 9)).toBe(true);
  });

  test("solo el personal atiende y descartar exige el motivo", async () => {
    const id = Danos.crear({ ...base, reporter_id: 11 });
    await expect(atender({ id: 9, role: "docente", name: "Doc" }, id, { status: "descartado", note: "No aplica" })).rejects.toThrow("Solo el jefe");
    await expect(atender({ id: 3, role: "encargado", name: "Técnico" }, id, { status: "descartado" })).rejects.toThrow("Explica");
    const r = await atender({ id: 3, role: "encargado", name: "Técnico" }, id, { status: "descartado", note: "Funciona bien al revisarlo" });
    expect(r.report.status).toBe("descartado");
    await expect(atender({ id: 3, role: "encargado", name: "Técnico" }, id, { status: "descartado", note: "otra vez" })).rejects.toThrow("ya fue atendido");
  });

  test("la revisión resuelve los reportes en mantenimiento del equipo", () => {
    const id = Danos.crear({ ...base, equipment_id: 8, reporter_id: 12 });
    expect(Danos.atender(id, "pendiente", "en_mantenimiento", { note: null, by: "Técnico", movementId: 4, at: "2026-12-17T16:00:00Z" })).toBe(true);
    expect(Danos.resolverPorRevision(8, 55, "Técnico", "2026-12-18T10:00:00Z")).toBe(1);
    const r = Danos.uno(id)!;
    expect([r.status, r.review_id, r.movement_id]).toEqual(["resuelto", 55, 4]);
  });
});
