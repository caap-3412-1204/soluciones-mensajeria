import { describe, expect, it } from "vitest";
import { extraerEnvios, validarRespuestaIA } from "@/lib/ia/extraer";
import { limpiarDatosPersonales } from "@/lib/ia/privacidad";
import { montosEnTexto, valoresPorReglas } from "@/lib/ia/valores";

const MENSAJE_A =
  "Ana Castro / cédula / celular / correo / Carrera 36 #65b -39 int 201 casa / Villa hermosa / Medellín / 1 und Creatina Platinum 90 serv / $121.000 + $12.000 / Transferencia contraentrega / Live en tiktok";
const MENSAJE_B =
  "Este podría salir hoy tambien? / Ana María Ospina / cédula / celular / correo / Calle 39#50a 97 itagui san Isidro arriba del éxito / Tercer piso / 1 und Creatina Platinum 90 serv $121.000 + 15.000 Envio / Transferencia contraentrega";

describe("privacidad", () => {
  it("quita correos, celulares y cédulas, pero no direcciones ni valores", () => {
    const t = limpiarDatosPersonales(
      "Juan\nCC 1.036.123.456\n300 123 4567\n+57 3101234567\njuan.perez@gmail.com\n1036123456\nCalle 39#50a 97\n$121.000 + 15.000 envio\nTotal 1.250.000",
    );
    expect(t).not.toMatch(/1\.036|300 123|3101234567|juan\.perez|1036123456/);
    expect(t).toContain("Calle 39#50a 97");
    expect(t).toContain("$121.000 + 15.000 envio");
    expect(t).toContain("1.250.000");
  });
});

describe("valores", () => {
  it("encuentra montos escritos de varias formas", () => {
    expect(montosEnTexto("$121.000 + 15.000 Envio, 12 mil, 8k")).toEqual(
      expect.arrayContaining([121000, 15000, 12000, 8000]),
    );
  });
  it("lee recaudo y envío con reglas en los mensajes de prueba", () => {
    expect(valoresPorReglas(MENSAJE_A)).toEqual({ recaudo: 121000, envio: 12000 });
    expect(valoresPorReglas(MENSAJE_B)).toEqual({ recaudo: 121000, envio: 15000 });
    expect(valoresPorReglas("Domicilio: 9.000")).toEqual({ recaudo: null, envio: 9000 });
    expect(valoresPorReglas("hola")).toEqual({ recaudo: null, envio: null });
  });
});

describe("validación de la respuesta de la IA", () => {
  it("descarta valores que no aparecen en el mensaje", () => {
    const avisos: string[] = [];
    const r = validarRespuestaIA(
      { envios: [{ entrega: "Cr 36 No 65B-39 Villa Hermosa Medellín", recaudo: 130000, envio: 12000, sinRecaudo: false }] },
      MENSAJE_A,
      avisos,
    );
    expect(r).toEqual([{ entrega: "Cr 36 No 65B-39 Villa Hermosa Medellín", recaudo: null, envio: 12000 }]);
    expect(avisos.join()).toMatch(/recaudo/);
  });
  it("recaudo 0 cuando el mensaje no menciona cobro", () => {
    const r = validarRespuestaIA(
      { envios: [{ entrega: "Cl 1 No 2-3 Centro Bello", recaudo: null, envio: 10000, sinRecaudo: true }] },
      "Cl 1 #2-3 centro bello, envío 10.000, ya pagó",
      [],
    );
    expect(r[0].recaudo).toBe(0);
  });
});

describe("extracción completa", () => {
  it("envía a la IA el texto SIN datos personales y procesa varios envíos", async () => {
    let enviado = "";
    const r = await extraerEnvios("Pedro 3001234567 pedro@x.co\nCl 1 #2-3, 10.000\nCr 4 #5-6, 12.000", async (t) => {
      enviado = t;
      return {
        envios: [
          { entrega: "Cl 1 No 2-3", recaudo: null, envio: 10000, sinRecaudo: true },
          { entrega: "Cr 4 No 5-6", recaudo: null, envio: 12000, sinRecaudo: true },
        ],
      };
    });
    expect(enviado).not.toMatch(/3001234567|pedro@x\.co/);
    expect(r.fuente).toBe("ia");
    expect(r.envios).toHaveLength(2);
  });
  it("si la IA falla, usa reglas y no inventa la dirección", async () => {
    const r = await extraerEnvios(MENSAJE_B, async () => {
      throw new Error("sin cuota");
    });
    expect(r.fuente).toBe("reglas");
    expect(r.envios).toEqual([{ entrega: null, recaudo: 121000, envio: 15000 }]);
  });
});
