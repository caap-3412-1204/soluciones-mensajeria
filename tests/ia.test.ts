import { describe, expect, it } from "vitest";
import { extraerLote, validarEnvios, validarNegocio, type MensajeEntrada } from "@/lib/ia/extraer";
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
    const r = validarEnvios(
      [{ entrega: "Cr 36 No 65B-39 Villa Hermosa Medellín", recogida: null, recaudo: 130000, envio: 12000, sinRecaudo: false }],
      MENSAJE_A,
      avisos,
    );
    expect(r).toEqual([
      { cliente: null, fecha: null, parqueadero: false, entrega: "Cr 36 No 65B-39 Villa Hermosa Medellín", recogida: null, recaudo: null, envio: 12000 },
    ]);
    expect(avisos.join()).toMatch(/recaudo/);
  });
  it("recaudo 0 cuando el mensaje no menciona cobro", () => {
    const r = validarEnvios(
      [{ entrega: "Cl 1 No 2-3 Centro Bello", recogida: null, recaudo: null, envio: 10000, sinRecaudo: true }],
      "Cl 1 #2-3 centro bello, envío 10.000, ya pagó",
      [],
    );
    expect(r[0].recaudo).toBe(0);
  });
  it("el negocio solo se acepta si está escrito en el mensaje", () => {
    expect(validarNegocio("Colsports", "Hola, somos colsports. Cr 1 #2-3")).toBe("COLSPORTS");
    expect(validarNegocio("Tienda Inventada", "Cr 1 #2-3, 10.000")).toBeNull();
    expect(validarNegocio(null, "x")).toBeNull();
  });
});

describe("extracción por lote", () => {
  it("una sola consulta para varios mensajes, sin datos personales, valida cada uno con su texto", async () => {
    let llamadas = 0;
    let enviado: MensajeEntrada[] = [];
    const r = await extraerLote(
      [
        { id: "1", texto: "COLSPORTS: Pedro 3001234567 pedro@x.co / Cl 1 #2-3 Centro Bello / envío 10.000" },
        { id: "2", texto: "Tienda Luna / recoger en Cr 70 #45-10 / entregar Cr 4 #5-6 Laureles / 12.000" },
      ],
      async (m) => {
        llamadas++;
        enviado = m;
        return {
          consumo: { entrada: 500, salida: 80 },
          datos: {
            mensajes: [
              { id: "1", negocio: "COLSPORTS", envios: [{ entrega: "Cl 1 No 2-3 Centro Bello", recogida: null, recaudo: null, envio: 10000, sinRecaudo: true }] },
              // 15.000 no aparece en el mensaje 2 (es del 1... tampoco): se descarta
              { id: "2", negocio: "Tienda Luna", envios: [{ entrega: "Cr 4 No 5-6 Laureles", recogida: "Cr 70 No 45-10", recaudo: null, envio: 15000, sinRecaudo: true }] },
            ],
          },
        };
      },
    );
    expect(llamadas).toBe(1);
    expect(JSON.stringify(enviado)).not.toMatch(/3001234567|pedro@x\.co/);
    expect(r.consumo).toEqual({ entrada: 500, salida: 80 });
    expect(r.mensajes[0]).toMatchObject({ negocio: "COLSPORTS", fuente: "ia", envios: [{ envio: 10000, recaudo: 0 }] });
    expect(r.mensajes[1].negocio).toBe("TIENDA LUNA");
    expect(r.mensajes[1].envios[0]).toMatchObject({ recogida: "Cr 70 No 45-10", envio: null });
  });

  it("si la IA falla, usa reglas en cada mensaje y no inventa la dirección", async () => {
    const r = await extraerLote([{ id: "1", texto: MENSAJE_B }], async () => {
      throw new Error("sin cuota");
    });
    expect(r.mensajes[0].fuente).toBe("reglas");
    expect(r.mensajes[0].envios).toEqual([
      { cliente: null, fecha: null, parqueadero: false, entrega: null, recogida: null, recaudo: 121000, envio: 15000 },
    ]);
    expect(r.avisos.join()).toMatch(/sin cuota/);
  });

  it("si la IA omite un mensaje, ese usa reglas", async () => {
    const r = await extraerLote(
      [{ id: "1", texto: MENSAJE_A }, { id: "2", texto: MENSAJE_B }],
      async () => ({ consumo: null, datos: { mensajes: [{ id: "1", negocio: null, envios: [{ entrega: "X", recogida: null, recaudo: 121000, envio: 12000, sinRecaudo: false }] }] } }),
    );
    expect(r.mensajes.map((m) => m.fuente)).toEqual(["ia", "reglas"]);
  });
});
