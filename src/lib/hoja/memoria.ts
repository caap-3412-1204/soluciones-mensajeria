import type { Celda } from "../formato";
import { numeroColumna, type GridApi, type Pestana } from "./api";

/**
 * Hoja simulada en memoria. Sirve para pruebas automáticas y para el modo demo
 * (MODO_DEMO=si). Se comporta como Sheets en lo que la app necesita.
 */
export class MemoriaGridApi implements GridApi {
  readonly datos = new Map<string, Celda[][]>();
  /** Registro de copias de formato, útil en pruebas. */
  readonly formatosCopiados: { pestana: string; origen: number; destino: number }[] = [];
  /** Registro de celdas con formato de miles: "pestana!fila" -> columnas. */
  readonly formatoMiles = new Map<string, number[]>();

  constructor(
    inicial: Record<string, Celda[][]> = {},
    private titulo = "Hoja demo",
  ) {
    for (const [k, v] of Object.entries(inicial)) this.datos.set(k, v.map((f) => [...f]));
  }

  async tituloDocumento() {
    return this.titulo;
  }

  async pestanas(): Promise<Pestana[]> {
    return [...this.datos.keys()].map((titulo, id) => ({ titulo, id }));
  }

  private hoja(p: string): Celda[][] {
    const h = this.datos.get(p);
    if (!h) throw new Error(`No existe la pestaña ${p}`);
    return h;
  }

  /** Soporta "A3:O", "A1:O2", "B3:B120", "A:A", "O5". */
  private static rango(a1: string) {
    const m = a1.match(/^([A-Z]+)(\d*)(?::([A-Z]+)(\d*))?$/);
    if (!m) throw new Error(`Rango no soportado: ${a1}`);
    const c1 = numeroColumna(m[1]);
    const f1 = m[2] ? Number(m[2]) : 1;
    const c2 = m[3] ? numeroColumna(m[3]) : c1;
    const f2 = m[3] ? (m[4] ? Number(m[4]) : Infinity) : m[2] ? f1 : Infinity;
    return { c1, f1, c2, f2 };
  }

  async leer(pestana: string, a1: string): Promise<Celda[][]> {
    const h = this.hoja(pestana);
    const { c1, f1, c2, f2 } = MemoriaGridApi.rango(a1);
    const salida: Celda[][] = [];
    for (let f = f1; f <= Math.min(f2, h.length); f++) {
      const fila = (h[f - 1] ?? []).slice(c1 - 1, c2);
      // Igual que Sheets: quita vacíos al final de cada fila
      while (fila.length && (fila[fila.length - 1] === "" || fila[fila.length - 1] == null)) fila.pop();
      salida.push(fila);
    }
    // Igual que Sheets: quita filas vacías al final
    while (salida.length && salida[salida.length - 1].length === 0) salida.pop();
    return salida;
  }

  async agregarFila(pestana: string, valores: Celda[]): Promise<number> {
    const h = this.hoja(pestana);
    let ultima = h.length;
    while (ultima > 0 && (h[ultima - 1] ?? []).every((v) => v === "" || v == null)) ultima--;
    h[ultima] = [...valores];
    return ultima + 1;
  }

  async escribir(pestana: string, celdas: { rangoA1: string; valores: Celda[][] }[]) {
    const h = this.hoja(pestana);
    for (const { rangoA1, valores } of celdas) {
      const { c1, f1 } = MemoriaGridApi.rango(rangoA1);
      valores.forEach((fila, i) => {
        const destino = (h[f1 - 1 + i] ??= []);
        fila.forEach((v, j) => {
          while (destino.length < c1 - 1 + j) destino.push("");
          destino[c1 - 1 + j] = v ?? "";
        });
      });
    }
  }

  async crearPestana(titulo: string) {
    if (this.datos.has(titulo)) throw new Error(`Ya existe la pestaña ${titulo}`);
    this.datos.set(titulo, []);
  }

  async copiarFormatoFila(pestana: string, origen: number, destino: number, _n: number, columnasMiles?: number[]) {
    this.formatosCopiados.push({ pestana, origen, destino });
    if (columnasMiles?.length) this.formatoMiles.set(`${pestana}!${destino}`, columnasMiles);
  }

  async insertarFila(pestana: string, fila: number, valores: Celda[], columnasMiles?: number[]) {
    const h = this.hoja(pestana);
    while (h.length < fila - 1) h.push([]);
    h.splice(fila - 1, 0, [...valores]);
    if (columnasMiles?.length) this.formatoMiles.set(`${pestana}!${fila}`, columnasMiles);
  }
}
