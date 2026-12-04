import { describe, expect, it } from "vitest";
import { buscarParecido, formaComparable } from "@/lib/similitud";

const CLIENTES = ["FRUTALISSIMA", "NATALIA OBANDO", "COLSPORTS", "PANADERIA LA 70", "BIG BOY", "ANA", "ANDREA"].map((nombre) => ({ nombre }));

describe("clientes con errores de escritura", () => {
  it("encuentra el cliente aunque esté mal escrito", () => {
    expect(buscarParecido(CLIENTES, "frutalisima").cliente?.nombre).toBe("FRUTALISSIMA");
    expect(buscarParecido(CLIENTES, "Frutalísima ").cliente?.nombre).toBe("FRUTALISSIMA");
    expect(buscarParecido(CLIENTES, "Natalia Ovando").cliente?.nombre).toBe("NATALIA OBANDO");
    expect(buscarParecido(CLIENTES, "natalia obando").exacto).toBe(true);
    expect(buscarParecido(CLIENTES, "Col sports").cliente?.nombre).toBe("COLSPORTS");
    expect(buscarParecido(CLIENTES, "colsport").cliente?.nombre).toBe("COLSPORTS");
    expect(buscarParecido(CLIENTES, "Panaderia 70").cliente?.nombre).toBe("PANADERIA LA 70");
  });
  it("no confunde clientes distintos", () => {
    expect(buscarParecido(CLIENTES, "Tienda Luna").cliente).toBeUndefined();
    expect(buscarParecido(CLIENTES, "Andres").cliente).toBeUndefined();
    expect(buscarParecido(CLIENTES, "Ana").cliente?.nombre).toBe("ANA");
  });
  it("forma comparable", () => {
    expect(formaComparable("Frutalíssima S.A.S")).toBe(formaComparable("frutalisima"));
  });
});
