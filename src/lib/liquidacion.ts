import { clave, isoADmy, miles } from "./formato";
import type { Servicio } from "./hoja/repositorio";

/**
 * Liquidación de cobro por cliente. Función pura: recibe los servicios y
 * devuelve el texto para WhatsApp y un resumen estructurado (que también
 * servirá para generar el PDF más adelante).
 */

export interface EntradaLiquidacion {
  empresa: string;
  cliente: string;
  recogidaHabitual: string;
  /** Servicios ya filtrados (cliente, rango y pendientes). */
  servicios: Servicio[];
}

export type CasoLiquidacion = "SIN_RECAUDO" | "DEVOLVER_AL_CLIENTE" | "CLIENTE_DEBE";

export interface LineaLiquidacion {
  numero: number;
  fila: number;
  no: number | null;
  fecha: string | null;
  descripcion: string;
  valor: number;
  recaudo: number;
}

export interface ResultadoLiquidacion {
  texto: string;
  caso: CasoLiquidacion;
  cantidad: number;
  totalDomicilios: number;
  recaudoTotal: number;
  /** Lo que se le devuelve al cliente (DEVOLVER) o lo que debe (CLIENTE_DEBE). */
  saldo: number;
  lineas: LineaLiquidacion[];
  avisos: string[];
}

/** Valor que paga el cliente por un servicio: envío (G + H + I) más parqueadero (F). */
export function valorServicio(s: Servicio): number {
  return s.efectivo + s.transferencia + s.debe + s.parqueadero;
}

function ordenar(a: Servicio, b: Servicio): number {
  const fa = a.fecha ?? "9999-99-99";
  const fb = b.fecha ?? "9999-99-99";
  if (fa !== fb) return fa < fb ? -1 : 1;
  return a.fila - b.fila;
}

/** "2" -> "(domi 2)"; "2, 5" -> "(domis 2 y 5)"; "1, 2, 5" -> "(domis 1, 2 y 5)" */
function referenciaDomis(numeros: number[]): string {
  if (numeros.length === 1) return `(domi ${numeros[0]})`;
  const ultimos = numeros.slice(-1)[0];
  return `(domis ${numeros.slice(0, -1).join(", ")} y ${ultimos})`;
}

export function generarLiquidacion(e: EntradaLiquidacion): ResultadoLiquidacion {
  const cliente = e.cliente.trim().toUpperCase();
  const empresa = e.empresa.trim().toUpperCase();
  const servicios = [...e.servicios].sort(ordenar);
  const avisos: string[] = [];
  const lineasTexto: string[] = [cliente];
  const lineas: LineaLiquidacion[] = [];

  let fechaActual: string | null | undefined = undefined;
  servicios.forEach((s, i) => {
    const numero = i + 1;
    if (s.fecha !== fechaActual) {
      fechaActual = s.fecha;
      lineasTexto.push(s.fecha ? isoADmy(s.fecha) : "SIN FECHA");
    }
    const valor = valorServicio(s);
    const distintaRecogida =
      s.recogida.trim() !== "" && e.recogidaHabitual.trim() !== "" && clave(s.recogida) !== clave(e.recogidaHabitual);
    const descripcion = distintaRecogida ? `Recoger ${s.recogida} - entregar ${s.entrega}` : s.entrega;
    let linea = `${numero}. ${descripcion} $${miles(valor)}`;
    if (s.recaudo > 0) linea += ` (SE COBRARON ${miles(s.recaudo)})`;
    lineasTexto.push(linea);
    lineas.push({ numero, fila: s.fila, no: s.no, fecha: s.fecha, descripcion, valor, recaudo: s.recaudo });

    const ref = `servicio ${numero} (No. ${s.no ?? "?"}, fila ${s.fila})`;
    if (s.problemas.length) avisos.push(`Revisa el ${ref}: ${s.problemas.join(", ")}.`);
    if (valor === 0) avisos.push(`El ${ref} tiene valor 0.`);
    if (!s.fecha) avisos.push(`El ${ref} no tiene una fecha válida.`);
  });

  const cantidad = servicios.length;
  const totalDomicilios = lineas.reduce((t, l) => t + l.valor, 0);
  const conRecaudo = lineas.filter((l) => l.recaudo > 0);
  const recaudoTotal = conRecaudo.reduce((t, l) => t + l.recaudo, 0);

  lineasTexto.push(`TOTAL, ${cantidad} ${cantidad === 1 ? "DOMICILIO" : "DOMICILIOS"} = ${miles(totalDomicilios)}`);
  lineasTexto.push(`TOTAL A PAGAR A ${empresa} = ${miles(totalDomicilios)}`);

  let caso: CasoLiquidacion = "SIN_RECAUDO";
  let saldo = totalDomicilios;
  if (recaudoTotal > 0) {
    lineasTexto.push(
      `DINEROS COBRADOS DE ${cliente} = $${miles(recaudoTotal)} ${referenciaDomis(conRecaudo.map((l) => l.numero))}`,
    );
    if (recaudoTotal >= totalDomicilios) {
      caso = "DEVOLVER_AL_CLIENTE";
      saldo = recaudoTotal - totalDomicilios;
      lineasTexto.push(
        `TOTAL A PAGAR A ${cliente} = ${miles(recaudoTotal)} - ${miles(totalDomicilios)} = ${miles(saldo)}`,
      );
    } else {
      caso = "CLIENTE_DEBE";
      saldo = totalDomicilios - recaudoTotal;
      lineasTexto.push(
        `SALDO A PAGAR A ${empresa} = ${miles(totalDomicilios)} - ${miles(recaudoTotal)} = ${miles(saldo)}`,
      );
      avisos.unshift(
        `Lo recaudado (${miles(recaudoTotal)}) es menor que el total de domicilios (${miles(totalDomicilios)}): ` +
          `el cliente queda debiendo ${miles(saldo)}. Revisa antes de enviar.`,
      );
    }
  }

  return {
    texto: lineasTexto.join("\n"),
    caso,
    cantidad,
    totalDomicilios,
    recaudoTotal,
    saldo,
    lineas,
    avisos,
  };
}
