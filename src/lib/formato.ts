/**
 * Utilidades puras de formato: montos en pesos, fechas dd-mm-aaaa y saneamiento.
 * No dependen de Google ni del servidor, así se pueden probar fácilmente.
 */

export type Celda = string | number | boolean | null | undefined;

/** 136000 -> "136.000" */
export function miles(n: number): string {
  const entero = Math.round(n);
  const signo = entero < 0 ? "-" : "";
  return signo + Math.abs(entero).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

/**
 * Convierte lo que venga de la hoja o del usuario a pesos.
 * Acepta 10000, "10.000", "$ 10.000", "10,000", "NO", "", null.
 * Devuelve 0 para vacío o "NO", y null si no se puede interpretar.
 */
export function aPesos(v: Celda): number | null {
  if (v === null || v === undefined || v === "") return 0;
  if (typeof v === "number") return Number.isFinite(v) ? Math.round(v) : null;
  if (typeof v === "boolean") return null;
  const s = v.trim().toUpperCase();
  if (s === "" || s === "NO" || s === "-" || s === "N/A") return 0;
  // Quita "$", espacios y "COP"; en pesos colombianos no usamos decimales.
  const limpio = s.replace(/\$|COP|\s/g, "");
  if (!/^-?[\d.,]+$/.test(limpio)) return null;
  // "10.000", "10,000" o "10.000,00": los separadores de miles se ignoran
  // y una parte decimal de 1-2 dígitos al final se descarta.
  const sinDecimales = limpio.replace(/[.,]\d{1,2}$/, "");
  const digitos = sinDecimales.replace(/[.,]/g, "");
  if (digitos === "" || digitos === "-") return null;
  return parseInt(digitos, 10);
}

// ---------- Fechas ----------
// Internamente usamos "aaaa-mm-dd" (ISO). En la hoja: serial de Sheets o texto "dd-mm-aaaa".

const EPOCA_SHEETS = Date.UTC(1899, 11, 30);
const MS_DIA = 86_400_000;

export function serialAIso(serial: number): string {
  const d = new Date(EPOCA_SHEETS + Math.floor(serial) * MS_DIA);
  return d.toISOString().slice(0, 10);
}

export function isoASerial(iso: string): number {
  const [a, m, d] = iso.split("-").map(Number);
  return Math.round((Date.UTC(a, m - 1, d) - EPOCA_SHEETS) / MS_DIA);
}

/** "30-11-2026", "30/11/2026", "2026-11-30" o serial -> "2026-11-30". null si no es fecha válida. */
export function aIso(v: Celda): string | null {
  if (typeof v === "number") return v > 0 ? serialAIso(v) : null;
  if (typeof v !== "string") return null;
  const s = v.trim();
  let a: number, m: number, d: number;
  let r = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
  if (r) {
    [d, m, a] = [Number(r[1]), Number(r[2]), Number(r[3])];
  } else if ((r = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/))) {
    [a, m, d] = [Number(r[1]), Number(r[2]), Number(r[3])];
  } else {
    return null;
  }
  const f = new Date(Date.UTC(a, m - 1, d));
  if (f.getUTCFullYear() !== a || f.getUTCMonth() !== m - 1 || f.getUTCDate() !== d) return null;
  return `${a}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/** "2026-11-30" -> "30-11-2026" */
export function isoADmy(iso: string): string {
  const [a, m, d] = iso.split("-");
  return `${d}-${m}-${a}`;
}

/** Fecha de hoy (aaaa-mm-dd) en la zona horaria indicada. */
export function hoyIso(zona = "America/Bogota", ahora = new Date()): string {
  // en-CA formatea como aaaa-mm-dd
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: zona,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(ahora);
}

// ---------- Saneamiento ----------

/** Arma una clase de caracteres a partir de rangos de códigos (evita caracteres invisibles en el código). */
function claseDeRangos(rangos: [number, number][]): RegExp {
  const esc = (n: number) => "\\u" + n.toString(16).padStart(4, "0");
  return new RegExp("[" + rangos.map(([a, b]) => esc(a) + "-" + esc(b)).join("") + "]", "g");
}

/** Caracteres de control, de ancho cero, BOM y separadores de línea Unicode. */
const INVISIBLES = claseDeRangos([
  [0x0000, 0x001f],
  [0x007f, 0x009f],
  [0x200b, 0x200f],
  [0x2028, 0x202f],
  [0x2060, 0x206f],
  [0xfeff, 0xfeff],
]);
/** Marcas diacríticas (tildes) después de normalizar a NFD. */
const TILDES = claseDeRangos([[0x0300, 0x036f]]);

/**
 * Limpia texto antes de escribirlo en la hoja:
 * quita caracteres de control e invisibles, colapsa espacios, limita longitud
 * y elimina caracteres iniciales que Sheets podría interpretar como fórmula.
 */
export function sanear(v: unknown, max = 250): string {
  if (v === null || v === undefined) return "";
  let s = String(v).normalize("NFC").replace(INVISIBLES, " ").replace(/\s+/g, " ").trim();
  s = s.replace(/^[=+\-@\s]+/, "");
  return s.slice(0, max).trim();
}

/** Para comparar direcciones/nombres sin importar mayúsculas, tildes ni espacios. */
const SIGLAS = new Set(["SAS", "S.A.S", "S.A.S.", "SA", "S.A", "S.A.", "LTDA", "LTDA.", "EU", "E.U", "E.U.", "NIT"]);
const MENORES = new Set(["de", "del", "la", "las", "los", "el", "y", "e"]);

/** "NATALIA OBANDO" -> "Natalia Obando"; "zona fit sas" -> "Zona Fit SAS". */
export function nombrePropio(s: string): string {
  return s
    .toLowerCase()
    .split(" ")
    .map((p, i) => {
      if (!p) return p;
      if (SIGLAS.has(p.toUpperCase())) return p.toUpperCase();
      if (i > 0 && MENORES.has(p)) return p;
      return p.charAt(0).toUpperCase() + p.slice(1);
    })
    .join(" ");
}

export function clave(s: string): string {
  return s.normalize("NFD").replace(TILDES, "").toUpperCase().replace(/[^A-Z0-9]/g, "");
}
