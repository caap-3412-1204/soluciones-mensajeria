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
        entrega: "Diagonal 75b. 8_22 Centro integral rodeo plaza", parqueadero: null, hayParqueadero: false, valor: 14000, recaudo: null, mencionaCobro: false,
      },
      {
        cliente: "frutalisima", fecha: "2026-11-30", recogida: "central mayorista",
        entrega: "Cll 112 76 D 13", parqueadero: 3000, hayParqueadero: true, valor: 14000, recaudo: null, mencionaCobro: false,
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
    // La fecha inventada por la IA se reemplaza por la escrita en el bloque.
    expect(r[1]).toMatchObject({ cliente: null, fecha: "2026-11-30", parqueadero: 3000, envio: 14000 });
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

// Mensaje real: "Se cobraron X" es el recaudo, no parte de la dirección.
const ZONA_FIT = `Cliente zona fit 
Fecha 01 diciembre 2026
Recoger carrera 67 No 78-280 bodega la 67
Entregar Cra 63b #40 a sur -48 san Antonio de prado  $18.000
Se cobraron 199.900 


Cliente zona fit 
Fecha 01 diciembre 2026
Recoger carrera 67 No 78-280 bodega la 67
Entregar Cll 36 d sur # 24 -57 $12.000
Se cobraron 340.000`;

describe("se cobraron", () => {
  it("sin IA: el cobro va al recaudo y no a la dirección", async () => {
    const r = await extraerLote([{ id: "1", texto: ZONA_FIT }], null);
    expect(r.mensajes[0].envios.map((e) => [e.cliente, e.fecha, e.entrega, e.envio, e.recaudo])).toEqual([
      ["ZONA FIT", "2026-12-01", "Cra 63b #40 a sur -48 san Antonio de prado", 18000, 199900],
      ["ZONA FIT", "2026-12-01", "Cll 36 d sur # 24 -57", 12000, 340000],
    ]);
  });

  it("con IA: si la IA deja el cobro en la dirección, se corrige", () => {
    const avisos: string[] = [];
    const r = validarEnvios(
      [
        { cliente: "zona fit", fecha: "2026-12-01", hayParqueadero: false, parqueadero: null, entrega: "Cr 63B No 40A Sur-48 San Antonio de Prado Se cobraron 199.900", recogida: "Cr 67 No 78-280", recaudo: null, envio: 18000, sinRecaudo: false },
        { cliente: "zona fit", fecha: "2026-12-01", hayParqueadero: false, parqueadero: null, entrega: "Cl 36D Sur No 24-57", recogida: "Cr 67 No 78-280", recaudo: null, envio: 12000, sinRecaudo: true },
      ],
      ZONA_FIT,
      avisos,
    );
    expect(r.map((e) => [e.entrega, e.envio, e.recaudo])).toEqual([
      ["Cr 63B No 40A Sur-48 San Antonio de Prado", 18000, 199900],
      ["Cl 36D Sur No 24-57", 12000, 340000],
    ]);
  });
});

describe("recaudo en 0 cuando no se habla de cobro", () => {
  it("con IA: sin mención de cobro el recaudo queda en 0", () => {
    const avisos: string[] = [];
    const r = validarEnvios(
      [{ cliente: null, fecha: null, hayParqueadero: false, parqueadero: null, entrega: "Cr 35 No 8A-17", recogida: null, recaudo: null, envio: 17000, sinRecaudo: false }],
      "Cliente Natalia Obando\nRecoger Cll 112 76 D 13\nEntregar Cra 35 8 a 17 Provenza $17.000",
      avisos,
    );
    expect(r[0].recaudo).toBe(0);
  });

  it("con IA: solo el envío que dice 'se cobraron' lleva recaudo", () => {
    const texto = "Cliente A\nEntregar Cl 1 $12.000\n\nCliente B\nEntregar Cl 2 $15.000\nSe cobraron 80.000";
    const r = validarEnvios(
      [
        { cliente: "A", fecha: null, hayParqueadero: false, parqueadero: null, entrega: "Cl 1", recogida: null, recaudo: null, envio: 12000, sinRecaudo: false },
        { cliente: "B", fecha: null, hayParqueadero: false, parqueadero: null, entrega: "Cl 2", recogida: null, recaudo: null, envio: 15000, sinRecaudo: false },
      ],
      texto,
      [],
    );
    expect(r.map((e) => e.recaudo)).toEqual([0, 80000]);
  });
});
