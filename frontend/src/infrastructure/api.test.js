import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "./api.js";

describe("Avisos de autenticación", () => {
  let dispatch;
  beforeEach(() => {
    dispatch = vi.fn();
    vi.stubGlobal("window", { dispatchEvent: dispatch });
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        status: 401,
        json: async () => ({ message: "Sin sesión" }),
      }),
    );
  });
  afterEach(() => vi.unstubAllGlobals());

  it("abrir el login sin sesión no anuncia una sesión vencida", async () => {
    await expect(api.me()).rejects.toMatchObject({ status: 401 });
    expect(dispatch).not.toHaveBeenCalled();
  });
  it("avisa cuando una operación autenticada pierde la sesión", async () => {
    await expect(api.equipment()).rejects.toMatchObject({ status: 401 });
    expect(dispatch).toHaveBeenCalledOnce();
    expect(dispatch.mock.calls[0][0].type).toBe("session-expired");
  });
  it("las credenciales incorrectas se muestran en el formulario", async () => {
    await expect(
      api.login("demo@example.test", "incorrecta"),
    ).rejects.toMatchObject({ status: 401 });
    expect(dispatch).not.toHaveBeenCalled();
  });
});

describe("API v1 orientada a recursos", () => {
  let llamadas;
  beforeEach(() => {
    llamadas = [];
    vi.stubGlobal("window", { dispatchEvent: vi.fn() });
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url, opciones = {}) => {
        llamadas.push([
          opciones.method ?? "GET",
          url,
          opciones.body ? JSON.parse(opciones.body) : undefined,
        ]);
        return { ok: true, status: 200, json: async () => ({}) };
      }),
    );
  });
  afterEach(() => vi.unstubAllGlobals());

  it("usa sustantivos y métodos HTTP en lugar de verbos en la ruta", async () => {
    await api.updateEquipment({ id: 4, name: "Cámara" });
    await api.disableEquipment(4);
    await api.recordLoan("inicio", { reservationId: 3, photo: "x" });
    await api.recordLoan("devolucion", { reservationId: 3, photo: "x" });
    await api.reviewReservation({
      reservationId: 3,
      step: "docente",
      outcome: "completado",
      note: "",
    });
    await api.logout();
    expect(llamadas.map(([metodo, url]) => `${metodo} ${url}`)).toEqual([
      "PUT /api/v1/equipment/4",
      "DELETE /api/v1/equipment/4",
      "POST /api/v1/loans",
      "PATCH /api/v1/loans/3",
      "POST /api/v1/reservations/3/decisions",
      "DELETE /api/v1/auth/session",
    ]);
    expect(llamadas[0][2]).toEqual({ name: "Cámara" });
    expect(llamadas[3][2]).toEqual({ status: "devuelto", photo: "x" });
  });
});
