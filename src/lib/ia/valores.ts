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
