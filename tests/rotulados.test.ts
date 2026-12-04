import { describe, expect, it } from "vitest";
import { extraerLote, fechaApareceEnTexto, validarEnvios } from "@/lib/ia/extraer";
import { enviosRotulados, fechaEnTexto } from "@/lib/ia/valores";

// Mensaje real enviado por el usuario (dos envíos de clientes distintos en un solo texto)
const DOS = `Cliente Natalia Obando
Fecha 30 noviembre 2026
Recoger Calle84 # 50a 66 santamaría
Entregar Diagonal 75b. 8_22
Centro integral rodeo plaza $14.000

Cliente frutalisima
Fecha 30 noviembre 2026
Recoger central mayorista
Entregar Cll 112 76 D 13
Parqueadero 3.000
$14.000`;

describe("mensajes con rótulos", () => {
  it("lee fechas escritas", () => {
    expect(fechaEnTexto("30 noviembre 2026")).toBe("2026-11-30");
    expect(fechaEnTexto("2 de diciembre de 2026")).toBe("2026-12-02");
    expect(fechaEnTexto("02-12-2026")).toBe("2026-12-02");
  });

  it("separa los dos envíos con su cliente, recogida, entrega, parqueadero y valor", () => {
    expect(enviosRotulados(DOS)).toEqual([
      {
        cliente: "Natalia Obando", fecha: "2026-11-30", recogida: "Calle84 # 50a 66 santamaría",
        entrega: "Diagonal 75b. 8_22 Centro integral rodeo plaza", parqueadero: null, hayParqueadero: false, valor: 14000,
      },
      {
        cliente: "frutalisima", fecha: "2026-11-30", recogida: "central mayorista",
        entrega: "Cll 112 76 D 13", parqueadero: 3000, hayParqueadero: true, valor: 14000,
      },
    ]);
  });

  it("sin IA, usa los rótulos y deja el parqueadero aparte", async () => {
    const r = await extraerLote([{ id: "1", texto: DOS }], null);
    expect(r.mensajes[0].fuente).toBe("reglas");
    expect(r.mensajes[0].envios.map((e) => [e.cliente, e.fecha, e.parqueadero, e.envio, e.recaudo])).toEqual([
      ["NATALIA OBANDO", "2026-11-30", 0, 14000, 0],
      ["FRUTALISIMA", "2026-11-30", 3000, 14000, 0],
    ]);
  });

  it("con IA: cliente y fecha por envío se verifican contra el texto y el parqueadero va aparte", () => {
    const avisos: string[] = [];
    const r = validarEnvios(
      [
        { cliente: "Natalia Obando", fecha: "2026-11-30", hayParqueadero: false, parqueadero: null, entrega: "Dg 75B No 8-22 Centro Integral Rodeo Plaza", recogida: "Cl 84 No 50A-66 Santa María", recaudo: null, envio: 14000, sinRecaudo: true },
        { cliente: "Inventado SAS", fecha: "2026-12-25", hayParqueadero: true, parqueadero: 3000, entrega: "Cl 112 No 76D-13", recogida: "Central Mayorista", recaudo: null, envio: 14000, sinRecaudo: true },
      ],
      DOS,
      avisos,
    );
    expect(r[0]).toMatchObject({ cliente: "NATALIA OBANDO", fecha: "2026-11-30", envio: 14000, recaudo: 0 });
    expect(r[1]).toMatchObject({ cliente: null, fecha: null, parqueadero: 3000, envio: 14000 });
    expect(r[0].parqueadero).toBe(0);
  });

  it("quita el valor pegado a la dirección de entrega", () => {
    const r = enviosRotulados(`Cliente frutalisima
Fecha 30 noviembre 2026
Recoger Cll 112 76 D 13
Entregar calle 67 sur No 45 -05 big boy sabaneta $14.000`);
    expect(r[0]).toMatchObject({ recogida: "Cll 112 76 D 13", entrega: "calle 67 sur No 45 -05 big boy sabaneta", valor: 14000 });
  });

  it("verifica fechas", () => {
    expect(fechaApareceEnTexto("2026-11-30", "Fecha 30 noviembre 2026")).toBe(true);
    expect(fechaApareceEnTexto("2026-11-30", "fecha 30/11/2026")).toBe(true);
    expect(fechaApareceEnTexto("2026-11-29", "Fecha 30 noviembre 2026")).toBe(false);
  });
});
