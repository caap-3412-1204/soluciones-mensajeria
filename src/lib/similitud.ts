/**
 * Comparación de nombres de clientes tolerante a errores de escritura
 * ("frutalisima" vs "FRUTALISSIMA", "Natalia Ovando" vs "NATALIA OBANDO").
 * Sin dependencias del servidor: se usa también en el navegador.
 */

const PALABRAS_SOBRANTES = /\b(S\.?A\.?S|S\.?A|LTDA|CIA|Y|DE|LA|EL|LOS|LAS)\b/g;

/** Forma comparable: sin tildes, mayúsculas, sin espacios/símbolos ni letras repetidas. */
export function formaComparable(nombre: string): string {
  return nombre
    .normalize("NFD")
    .split("")
    .filter((c) => c.charCodeAt(0) < 128)
    .join("")
    .toUpperCase()
    .replace(PALABRAS_SOBRANTES, " ")
    .replace(/[^A-Z0-9]/g, "")
    .replace(/V/g, "B") // v/b se confunden al escribir
    .replace(/Z/g, "S")
    .replace(/(.)\1+/g, "$1"); // SS -> S, LL -> L
}

/** Distancia de edición (letras a cambiar, quitar o agregar). */
export function distancia(a: string, b: string): number {
  if (a === b) return 0;
  const prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0];
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = prev[j];
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
      diag = tmp;
    }
  }
  return prev[b.length];
}

/** Errores tolerados según el largo del nombre. */
function tolerancia(largo: number): number {
  if (largo <= 4) return 0;
  if (largo <= 8) return 1;
  if (largo <= 14) return 2;
  return 3;
}

export interface Coincidencia<T> {
  /** El cliente elegido si la coincidencia es clara; si no, undefined. */
  cliente?: T;
  /** true si el nombre es igual (sin contar mayúsculas, tildes ni espacios). */
  exacto: boolean;
  /** Clientes parecidos, del más al menos parecido (para sugerir). */
  parecidos: T[];
}

/**
 * Busca un cliente por nombre tolerando errores de escritura. Solo elige uno
 * si es claramente el más parecido; si hay empate, devuelve los parecidos
 * para que el usuario decida.
 */
export function buscarParecido<T extends { nombre: string }>(clientes: T[], nombre: string | null): Coincidencia<T> {
  const vacio = { exacto: false, parecidos: [] as T[] };
  if (!nombre) return vacio;
  const n = formaComparable(nombre);
  if (n.length < 3) return vacio;

  const puntuados = clientes
    .map((c) => {
      const k = formaComparable(c.nombre);
      let d = distancia(n, k);
      // Uno contiene al otro ("FRUTALISIMA" en "FRUTALISIMA FRUTAS"): cuenta como parecido.
      if (d > tolerancia(Math.min(n.length, k.length)) && Math.min(n.length, k.length) >= 5 && (k.includes(n) || n.includes(k))) {
        d = 1;
      }
      // En nombres cortos, cambiar una letra por otra suele ser OTRO nombre
      // (ANDRES / ANDREA); solo se tolera que falte o sobre una letra.
      if (d > 0 && Math.max(n.length, k.length) <= 8 && n.length === k.length) d = 99;
      return { c, d, k };
    })
    .filter((x) => x.d <= Math.max(tolerancia(Math.max(n.length, x.k.length)), 0) || x.d === 0)
    .sort((a, b) => a.d - b.d);

  if (puntuados.length === 0) return vacio;
  const [mejor, segundo] = puntuados;
  const claro = !segundo || segundo.d > mejor.d;
  return {
    cliente: claro ? mejor.c : undefined,
    exacto: mejor.d === 0 && claro,
    parecidos: puntuados.slice(0, 3).map((x) => x.c),
  };
}
