import { describe, it, expect } from "vitest";
import { newArrivals, pendingDecisions } from "./approvals.js";

const reservas = [
  { id: 1, reference: "RES-1", canDecide: true },
  { id: 2, reference: "RES-2", canDecide: false },
  { id: 3, reference: "RES-3", canDecide: true },
];

describe("Avisos de aprobaciones", () => {
  it("cuenta solo las que esperan mi decisión", () => {
    expect(pendingDecisions(reservas).map((r) => r.id)).toEqual([1, 3]);
  });
  it("no avisa en la primera consulta", () => {
    expect(newArrivals(null, pendingDecisions(reservas))).toEqual([]);
  });
  it("avisa solo por las nuevas", () => {
    const nuevas = newArrivals(new Set([1]), pendingDecisions(reservas));
    expect(nuevas.map((r) => r.reference)).toEqual(["RES-3"]);
  });
});
