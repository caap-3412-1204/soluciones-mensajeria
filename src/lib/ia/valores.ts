/**
 * Lectura de valores en pesos dentro de un mensaje, sin IA. Sirve para:
 * - verificar que los valores que devuelve la IA aparecen en el mensaje
 *   (si no aparecen, se descartan: nunca inventamos valores);
 * - un respaldo simple cuando la IA no está disponible.
 */

/** Todos los montos que aparecen escritos en el texto: "$121.000", "15.000", "15 mil", "15k". */
export function montosEnTexto(texto: string): number[] {
  const salida: number[] = [];
  const re = /(\d{1,3}(?:[.,]\d{3})+|\d+)(\s*(mil|k)\b)?/gi;
  for (const m of texto.matchAll(re)) {
    let n = parseInt(m[1].replace(/[.,]/g, ""), 10);
    if (m[3]) n *= 1000;
    if (Number.isFinite(n)) salida.push(n);
  }
  return salida;
}

export function apareceEnTexto(valor: number, texto: string): boolean {
  return montosEnTexto(texto).includes(valor);
}

export interface ValoresPorReglas {
  recaudo: number | null;
  envio: number | null;
}

const PALABRA_ENVIO = /(env[ií]o|domicilio|domi|flete)/i;
const MONTO = String.raw`\$?\s*(\d{1,3}(?:[.,]\d{3})+|\d{4,})`;

function aNumero(s: string): number {
  return parseInt(s.replace(/[.,\s$]/g, ""), 10);
}

/**
 * Reglas conservadoras. Solo devuelve un valor cuando el patrón es claro:
 * - "$121.000 + $12.000" o "$121.000 + 15.000 Envio" -> recaudo 121.000, envío 12.000/15.000
 * - "envío 12.000" / "12.000 de envío" -> envío
 * Si algo no es claro, queda null para que el usuario lo llene.
 */
export function valoresPorReglas(texto: string): ValoresPorReglas {
  const suma = texto.match(new RegExp(`${MONTO}\\s*\\+\\s*${MONTO}`));
  if (suma) {
    return { recaudo: aNumero(suma[1]), envio: aNumero(suma[2]) };
  }
  let envio: number | null = null;
  const despues = texto.match(new RegExp(`${MONTO}\\s*(?:de\\s+)?${PALABRA_ENVIO.source}`, "i"));
  const antes = texto.match(new RegExp(`${PALABRA_ENVIO.source}\\s*:?\\s*${MONTO}`, "i"));
  if (despues) envio = aNumero(despues[1]);
  else if (antes) envio = aNumero(antes[2]);
  return { recaudo: null, envio };
}

// ---------- Mensajes con rótulos (Cliente / Fecha / Recoger / Entregar / Parqueadero) ----------

const MESES_ES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

/** "30 noviembre 2026", "30 de noviembre de 2026", "30-11-2026" -> "2026-11-30" */
export function fechaEnTexto(t: string): string | null {
  const s = t.toLowerCase().normalize("NFD").replace(/[^\x20-\x7e]/g, "");
  let m = s.match(/(\d{1,2})\s*(?:de\s+)?([a-z]+)\s*(?:de\s+|del\s+)?(\d{4})/);
  if (m) {
    const mes = MESES_ES.findIndex((x) => x.startsWith(m![2].slice(0, 3)));
    if (mes >= 0) return `${m[3]}-${String(mes + 1).padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  }
  m = s.match(/(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/);
  if (m) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  return null;
}

export interface EnvioRotulado {
  cliente: string | null;
  fecha: string | null;
  recogida: string | null;
  entrega: string | null;
  parqueadero: number | null;
  hayParqueadero: boolean;
  valor: number | null;
  /** Dinero cobrado al cliente final ("Se cobraron 199.900"); null si no lo dice. */
  recaudo: number | null;
  /** El bloque de este envío habla de cobrar algo (aunque no se lea el valor). */
  mencionaCobro: boolean;
}

/** Frase de cobro: "se cobraron 199.900", "cobrar $50.000", "recaudo 80.000", "contraentrega 120.000". */
export const R_COBRO = /(?:se\s+)?(?:cobr[a-z]*|recaud[a-z]*|contra\s*entrega)\s*:?\s*(?:de\s+)?\$?\s*(\d{1,3}(?:[.,]\d{3})+|\d{4,})(?:\s*(?:pesos|cop))?/i;

/** true si el texto habla de cobrarle algo al cliente final. */
export function hablaDeCobro(t: string): boolean {
  return /cobr|recaud|contra\s*entrega|producto/i.test(t);
}

/** Valor de la frase de cobro en un texto, o null. */
export function cobroEnTexto(t: string): number | null {
  const m = t.match(R_COBRO);
  return m ? parseInt(m[1].replace(/[.,]/g, ""), 10) : null;
}

/** Quita de una dirección los valores en pesos y la frase de cobro pegados a ella. */
export function sinValores(s: string): string | null {
  const limpio = s
    .replace(new RegExp(R_COBRO.source, "gi"), "")
    .replace(/\$\s*[\d.,]+/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return limpio || null;
}

const ROT = (palabras: string) => new RegExp(`^\\s*(?:${palabras})\\b\\s*:?\\s*(.*)$`, "i");
const R_CLIENTE = ROT("cliente");
const R_FECHA = ROT("fecha");
const R_RECOGER = ROT("recoger|recogida|recoge|origen");
const R_ENTREGAR = ROT("entregar|entrega|destino|llevar a");
const R_PARQ = ROT("parqueadero|parqueo");

/**
 * Lee mensajes escritos con rótulos, uno o varios bloques que empiezan por
 * "Cliente ...". Devuelve [] si el mensaje no tiene ese formato.
 * La dirección queda tal como viene (sin normalizar).
 */
export function enviosRotulados(texto: string): EnvioRotulado[] {
  const lineas = texto.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (!lineas.some((l) => R_RECOGER.test(l) || R_ENTREGAR.test(l))) return [];
  const bloques: string[][] = [];
  for (const l of lineas) {
    if (R_CLIENTE.test(l) || bloques.length === 0) bloques.push([]);
    bloques[bloques.length - 1].push(l);
  }
  return bloques
    .filter((b) => b.some((l) => R_ENTREGAR.test(l)))
    .map((b) => {
      const e: EnvioRotulado = { cliente: null, fecha: null, recogida: null, entrega: null, parqueadero: null, hayParqueadero: false, valor: null, recaudo: null, mencionaCobro: hablaDeCobro(b.join(" ")) };
      const extra: string[] = [];
      for (const l of b) {
        let m: RegExpMatchArray | null;
        // "Se cobraron 199.900" puede venir solo o pegado a la dirección.
        const cobro = cobroEnTexto(l);
        if (cobro !== null) e.recaudo = cobro;
        if (cobro !== null && R_COBRO.test(l) && !R_ENTREGAR.test(l) && !R_RECOGER.test(l)) continue;
        if ((m = l.match(R_CLIENTE))) e.cliente = m[1].trim() || null;
        else if ((m = l.match(R_FECHA))) e.fecha = fechaEnTexto(m[1]);
        else if ((m = l.match(R_RECOGER))) e.recogida = sinValores(m[1]);
        else if ((m = l.match(R_ENTREGAR))) e.entrega = sinValores(m[1]);
        else if ((m = l.match(R_PARQ))) {
          e.hayParqueadero = true;
          const n = montosEnTexto(m[1]);
          e.parqueadero = n.length ? n[0] : null;
        } else extra.push(l);
      }
      // Valor del envío: el último monto con "$" (sin contar el del cobro).
      const sinCobro = b.map((l) => l.replace(new RegExp(R_COBRO.source, "gi"), "")).join(" ");
      const conPesos = [...sinCobro.matchAll(/\$\s*(\d{1,3}(?:[.,]\d{3})+|\d{4,})/g)].map((m) => parseInt(m[1].replace(/[.,]/g, ""), 10));
      if (conPesos.length) e.valor = conPesos[conPesos.length - 1];
      // Texto sin rótulo después de "Entregar" suele ser parte de la dirección (barrio, edificio).
      const complemento = extra.map((l) => sinValores(l) ?? "").filter((l) => l && !/^\d/.test(l));
      if (e.entrega && complemento.length) e.entrega = `${e.entrega} ${complemento.join(" ")}`.trim();
      return e;
    });
}
