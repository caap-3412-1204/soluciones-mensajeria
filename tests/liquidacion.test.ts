import { describe, expect, it } from "vitest";
import { interpretarFila } from "@/lib/hoja/repositorio";
import { generarLiquidacion } from "@/lib/liquidacion";
import type { Celda } from "@/lib/formato";

const HABITUAL = "Cl 10 No 43D-20 El Poblado Medellín";
const fila = (n: number, f: Celda[]) => interpretarFila(f, n);

// Tres filas equivalentes a la liquidación de ejemplo (fecha como serial de Sheets, como en la hoja real).
const COLSPORTS = [
  fila(3, [46356, 1, "COLSPORTS", HABITUAL, "Cr 36 No 65B-39 Int 201 Villa Hermosa Medellín", "NO", 0, 0, 12000, "NO", "", 8000, "BARBARA"]),
  fila(4, [46356, 2, "COLSPORTS", HABITUAL, "Cl 39 No 50A-97 San Isidro Itagüí", "NO", 0, 14000, 0, 136000, "", 9000, "ENRIQUE"]),
  fila(6, [46358, 4, "COLSPORTS", "Cl 72 No 44A-40 La Esmeralda Itagüí", "Cr 83 No 43-14 La América", "NO", 0, 0, 12000, "NO", "", 8000, "EMMANUEL"]),
];

describe("liquidación", () => {
  it("produce EXACTAMENTE el texto de ejemplo de COLSPORTS", () => {
    const r = generarLiquidacion({ empresa: "SOLUCIONES", cliente: "COLSPORTS", recogidaHabitual: HABITUAL, servicios: COLSPORTS });
    expect(r.texto).toBe(
      [
        "COLSPORTS",
        "30-11-2026",
        "1. Cr 36 No 65B-39 Int 201 Villa Hermosa Medellín $12.000",
        "2. Cl 39 No 50A-97 San Isidro Itagüí $14.000 (SE COBRARON 136.000)",
        "02-12-2026",
        "3. Recoger Cl 72 No 44A-40 La Esmeralda Itagüí - entregar Cr 83 No 43-14 La América $12.000",
        "TOTAL, 3 DOMICILIOS = 38.000",
        "TOTAL A PAGAR A SOLUCIONES = 38.000",
        "DINEROS COBRADOS DE COLSPORTS = $136.000 (domi 2)",
        "TOTAL A PAGAR A COLSPORTS = 136.000 - 38.000 = 98.000",
      ].join("\n"),
    );
    expect(r.caso).toBe("DEVOLVER_AL_CLIENTE");
    expect(r.saldo).toBe(98000);
    expect(r.avisos).toEqual([]);
  });

  it("ordena por fecha aunque las filas vengan desordenadas", () => {
    const r = generarLiquidacion({
      empresa: "SOLUCIONES", cliente: "COLSPORTS", recogidaHabitual: HABITUAL, servicios: [COLSPORTS[2], COLSPORTS[0], COLSPORTS[1]],
    });
    expect(r.texto.split("\n")[1]).toBe("30-11-2026");
    expect(r.lineas.map((l) => l.fila)).toEqual([3, 4, 6]);
  });

  it("sin recaudo solo muestra el total a pagar a la empresa", () => {
    const r = generarLiquidacion({
      empresa: "SU MENSAJERIA", cliente: "COLSPORTS", recogidaHabitual: HABITUAL, servicios: [COLSPORTS[0], COLSPORTS[2]],
    });
    expect(r.texto.split("\n").slice(-2)).toEqual(["TOTAL, 2 DOMICILIOS = 24.000", "TOTAL A PAGAR A SU MENSAJERIA = 24.000"]);
    expect(r.caso).toBe("SIN_RECAUDO");
  });

  it("si el recaudo no alcanza, el cliente debe la diferencia y hay aviso", () => {
    const poco = fila(4, [46356, 2, "COLSPORTS", HABITUAL, "Cl 39 No 50A-97 San Isidro Itagüí", "NO", 0, 14000, 0, 30000]);
    const r = generarLiquidacion({
      empresa: "SOLUCIONES", cliente: "COLSPORTS", recogidaHabitual: HABITUAL, servicios: [COLSPORTS[0], poco, COLSPORTS[2]],
    });
    expect(r.caso).toBe("CLIENTE_DEBE");
    expect(r.saldo).toBe(8000);
    expect(r.texto.split("\n").slice(-2)).toEqual([
      "DINEROS COBRADOS DE COLSPORTS = $30.000 (domi 2)",
      "SALDO A PAGAR A SOLUCIONES = 38.000 - 30.000 = 8.000",
    ]);
    expect(r.avisos[0]).toMatch(/queda debiendo 8.000/);
  });

  it("el parqueadero va aparte en la línea y en los totales", () => {
    const sinParq = fila(3, [46356, 1, "X", HABITUAL, "E1", "NO", 0, 0, 12000, "NO"]);
    const conParq = fila(4, [46356, 2, "X", HABITUAL, "E2", 3000, 0, 0, 14000, 50000]);
    const r = generarLiquidacion({ empresa: "SOLUCIONES", cliente: "X", recogidaHabitual: HABITUAL, servicios: [sinParq, conParq] });
    expect(r.texto.split("\n")).toEqual([
      "X",
      "30-11-2026",
      "1. E1 $12.000",
      "2. E2 $14.000 + parqueadero 3.000 (SE COBRARON 50.000)",
      "TOTAL, 2 DOMICILIOS = 26.000",
      "PARQUEADEROS = 3.000 (domi 2)",
      "TOTAL A PAGAR A SOLUCIONES = 29.000",
      "DINEROS COBRADOS DE X = $50.000 (domi 2)",
      "TOTAL A PAGAR A X = 50.000 - 29.000 = 21.000",
    ]);
    expect([r.totalDomicilios, r.totalParqueaderos, r.totalServicios, r.saldo]).toEqual([26000, 3000, 29000, 21000]);
  });

  it("varios recaudos y valores en texto con notas", () => {
    const a = fila(3, [46356, 1, "X", HABITUAL, "E1", "NO", 0, 0, 10000, 50000]);
    const b = fila(4, [46356, 2, "X", HABITUAL, "E2", "NO", 0, "20.000 No se hizo por la espera", 0, 60000]);
    const r = generarLiquidacion({ empresa: "SOLUCIONES", cliente: "X", recogidaHabitual: HABITUAL, servicios: [a, b] });
    expect(r.texto).toContain("DINEROS COBRADOS DE X = $110.000 (domis 1 y 2)");
    expect(r.avisos.join(" ")).toMatch(/servicio 2 .*no es un valor/);
  });
});
