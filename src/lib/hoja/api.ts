import type { Celda } from "../formato";

/**
 * Operaciones mínimas sobre una hoja de cálculo. Hay dos implementaciones:
 * - google.ts: Google Sheets real (cuenta de servicio).
 * - memoria.ts: hoja simulada para pruebas y modo demo.
 * La lógica de negocio (repositorio.ts) solo conoce esta interfaz.
 *
 * Filas y columnas se cuentan desde 1, como en Sheets.
 */
export interface Pestana {
  titulo: string;
  id: number;
}

export interface GridApi {
  tituloDocumento(): Promise<string>;
  pestanas(): Promise<Pestana[]>;
  /** Lee valores SIN formato (números como número, fechas como serial). */
  leer(pestana: string, rangoA1: string): Promise<Celda[][]>;
  /**
   * Agrega una fila después de la última fila con datos de la tabla y
   * devuelve su número de fila. Google atiende estos agregados uno a la vez.
   */
  agregarFila(pestana: string, valores: Celda[]): Promise<number>;
  /** Escribe valores tal cual (RAW: nunca se interpretan como fórmula). */
  escribir(pestana: string, celdas: { rangoA1: string; valores: Celda[][] }[]): Promise<void>;
  crearPestana(titulo: string): Promise<void>;
  /**
   * Copia solo el formato (no los valores) de una fila a otra, columnas 1..nCols.
   * columnasMiles (1 = A): celdas a las que además se pone el formato 18.000.
   */
  copiarFormatoFila(
    pestana: string,
    filaOrigen: number,
    filaDestino: number,
    nCols: number,
    columnasMiles?: number[],
  ): Promise<void>;
  /**
   * Inserta una fila nueva en la posición `fila` (las de abajo bajan una) con
   * esos valores, en UNA sola operación. Toma el formato de la fila de arriba
   * y pone el formato 18.000 en columnasMiles (1 = A).
   */
  insertarFila(pestana: string, fila: number, valores: Celda[], columnasMiles?: number[]): Promise<void>;
}

/** 1 -> "A", 15 -> "O" */
export function letraColumna(n: number): string {
  let s = "";
  while (n > 0) {
    const r = (n - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

/** "O" -> 15 */
export function numeroColumna(letras: string): number {
  return letras
    .toUpperCase()
    .split("")
    .reduce((acc, c) => acc * 26 + (c.charCodeAt(0) - 64), 0);
}

/** Nombre de pestaña citado para notación A1: 'SERVICIO MENSAJERIA'!A1 */
export function citar(pestana: string): string {
  return `'${pestana.replace(/'/g, "''")}'`;
}
