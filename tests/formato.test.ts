import { describe, expect, it } from "vitest";
import { aIso, aPesos, hoyIso, isoADmy, isoASerial, miles, sanear, serialAIso } from "@/lib/formato";

describe("montos", () => {
  it("formatea con punto de miles", () => {
    expect(miles(136000)).toBe("136.000");
    expect(miles(98000)).toBe("98.000");
    expect(miles(0)).toBe("0");
    expect(miles(1234567)).toBe("1.234.567");
    expect(miles(-2000)).toBe("-2.000");
  });
  it("interpreta números y textos de la hoja", () => {
    expect(aPesos(10000)).toBe(10000);
    expect(aPesos("10.000")).toBe(10000);
    expect(aPesos("$ 121.000")).toBe(121000);
    expect(aPesos("10,000")).toBe(10000);
    expect(aPesos("10.000,00")).toBe(10000);
    expect(aPesos("NO")).toBe(0);
    expect(aPesos("")).toBe(0);
    expect(aPesos(null)).toBe(0);
    expect(aPesos("diez mil")).toBeNull();
  });
});

describe("fechas", () => {
  it("convierte entre serial, texto e ISO", () => {
    const serial = isoASerial("2026-11-30");
    expect(serialAIso(serial)).toBe("2026-11-30");
    expect(aIso("30-11-2026")).toBe("2026-11-30");
    expect(aIso("2/12/2026")).toBe("2026-12-02");
    expect(aIso(serial)).toBe("2026-11-30");
    expect(aIso("31-02-2026")).toBeNull();
    expect(isoADmy("2026-12-02")).toBe("02-12-2026");
  });
  it("usa la hora de Colombia para 'hoy'", () => {
    // 3 dic 2026 02:00 UTC = 2 dic 2026 21:00 en Bogotá
    expect(hoyIso("America/Bogota", new Date("2026-12-03T02:00:00Z"))).toBe("2026-12-02");
  });
});

describe("saneamiento", () => {
  it("quita fórmulas, invisibles y espacios", () => {
    expect(sanear("=HYPERLINK(\"x\")")).toBe('HYPERLINK("x")');
    expect(sanear("  Cr 36​  No 65B-39\n")).toBe("Cr 36 No 65B-39");
    expect(sanear("+57 300")).toBe("57 300");
    expect(sanear("x".repeat(400)).length).toBe(250);
  });
});
