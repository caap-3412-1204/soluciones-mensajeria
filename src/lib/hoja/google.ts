import "server-only";
import { sheets, type sheets_v4 } from "@googleapis/sheets";
import { JWT } from "google-auth-library";
import { config, ErrorApp } from "../config";
import type { Celda } from "../formato";
import { citar, type GridApi, type Pestana } from "./api";

const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

function codigoHttp(e: unknown): number {
  const x = e as { code?: unknown; status?: unknown; response?: { status?: unknown } };
  const c = Number(x?.response?.status ?? x?.status ?? x?.code);
  return Number.isFinite(c) ? c : 0;
}

/**
 * Si Google responde "espera" (429) o tiene una falla pasajera (500/503),
 * vuelve a intentar tras 1, 2 y 4 segundos (con un poco de azar).
 * Las operaciones que agregan filas solo se repiten con 429, porque con
 * 500/503 Google pudo haberlas hecho y se duplicaría la fila.
 */
export async function conReintento<T>(fn: () => Promise<T>, soloLimite = false): Promise<T> {
  const pausas = [1000, 2000, 4000];
  for (let intento = 0; ; intento++) {
    try {
      return await fn();
    } catch (e) {
      const c = codigoHttp(e);
      const reintentable = c === 429 || (!soloLimite && (c === 500 || c === 503));
      if (!reintentable || intento >= pausas.length) throw e;
      await esperar(pausas[intento] + Math.floor(Math.random() * 400));
    }
  }
}

/** Las pestañas casi nunca cambian: se recuerdan 10 minutos. */
const DURACION_PESTANAS = 10 * 60_000;

/** Implementación real con Google Sheets API y cuenta de servicio. */
export class GoogleGridApi implements GridApi {
  private api: sheets_v4.Sheets;
  private cachePestanas: { hasta: number; valor: Pestana[] } | null = null;

  constructor(private spreadsheetId: string) {
    const { correoCuentaServicio, llavePrivada } = config.google;
    if (!spreadsheetId || !correoCuentaServicio || !llavePrivada) {
      throw new ErrorApp(
        "Falta configurar GOOGLE_SHEET_ID, GOOGLE_SERVICE_ACCOUNT_EMAIL o GOOGLE_PRIVATE_KEY.",
        500,
      );
    }
    const auth = new JWT({
      email: correoCuentaServicio,
      key: llavePrivada,
      scopes: ["https://www.googleapis.com/auth/spreadsheets"],
    });
    this.api = sheets({ version: "v4", auth });
  }

  async tituloDocumento(): Promise<string> {
    const r = await conReintento(() =>
      this.api.spreadsheets.get({ spreadsheetId: this.spreadsheetId, fields: "properties.title" }),
    );
    return r.data.properties?.title ?? "";
  }

  async pestanas(): Promise<Pestana[]> {
    if (this.cachePestanas && this.cachePestanas.hasta > Date.now()) return this.cachePestanas.valor;
    const r = await conReintento(() =>
      this.api.spreadsheets.get({ spreadsheetId: this.spreadsheetId, fields: "sheets.properties(sheetId,title)" }),
    );
    const valor = (r.data.sheets ?? []).map((s) => ({
      titulo: s.properties?.title ?? "",
      id: s.properties?.sheetId ?? 0,
    }));
    this.cachePestanas = { hasta: Date.now() + DURACION_PESTANAS, valor };
    return valor;
  }

  async leer(pestana: string, rangoA1: string): Promise<Celda[][]> {
    const r = await conReintento(() =>
      this.api.spreadsheets.values.get({
        spreadsheetId: this.spreadsheetId,
        range: `${citar(pestana)}!${rangoA1}`,
        valueRenderOption: "UNFORMATTED_VALUE",
        dateTimeRenderOption: "SERIAL_NUMBER",
      }),
    );
    return (r.data.values ?? []) as Celda[][];
  }

  async agregarFila(pestana: string, valores: Celda[]): Promise<number> {
    const r = await conReintento(
      () =>
        this.api.spreadsheets.values.append({
          spreadsheetId: this.spreadsheetId,
          range: `${citar(pestana)}!A:A`,
          valueInputOption: "RAW",
          insertDataOption: "OVERWRITE",
          requestBody: { values: [valores.map((v) => v ?? "")] },
        }),
      true,
    );
    const rango = r.data.updates?.updatedRange ?? "";
    const m = rango.match(/![A-Z]+(\d+)/);
    if (!m) throw new ErrorApp("Google no devolvió la fila agregada.", 502);
    return Number(m[1]);
  }

  async escribir(pestana: string, celdas: { rangoA1: string; valores: Celda[][] }[]): Promise<void> {
    if (celdas.length === 0) return;
    await conReintento(() =>
      this.api.spreadsheets.values.batchUpdate({
        spreadsheetId: this.spreadsheetId,
        requestBody: {
          valueInputOption: "RAW",
          data: celdas.map((c) => ({
            range: `${citar(pestana)}!${c.rangoA1}`,
            values: c.valores.map((f) => f.map((v) => v ?? "")),
          })),
        },
      }),
    );
  }

  async crearPestana(titulo: string): Promise<void> {
    await conReintento(
      () =>
        this.api.spreadsheets.batchUpdate({
          spreadsheetId: this.spreadsheetId,
          requestBody: { requests: [{ addSheet: { properties: { title: titulo } } }] },
        }),
      true,
    );
    this.cachePestanas = null;
  }

  /** Pone el formato 18.000 (separador de miles) en esas columnas de una fila. */
  private formatoMiles(sheetId: number, fila: number, columnas: number[] = []): sheets_v4.Schema$Request[] {
    return columnas.map((c) => ({
      repeatCell: {
        range: { sheetId, startRowIndex: fila - 1, endRowIndex: fila, startColumnIndex: c - 1, endColumnIndex: c },
        cell: { userEnteredFormat: { numberFormat: { type: "NUMBER", pattern: "#,##0" } } },
        fields: "userEnteredFormat.numberFormat",
      },
    }));
  }

  async insertarFila(pestana: string, fila: number, valores: Celda[], columnasMiles?: number[]): Promise<void> {
    const p = (await this.pestanas()).find((x) => x.titulo === pestana);
    if (!p) throw new ErrorApp(`No existe la pestaña "${pestana}".`, 404);
    const celdas: sheets_v4.Schema$CellData[] = valores.map((v) =>
      typeof v === "number"
        ? { userEnteredValue: { numberValue: v } }
        : v === null || v === undefined || v === ""
          ? {}
          : { userEnteredValue: { stringValue: String(v) } },
    );
    // Insertar y escribir en la misma operación: nadie puede mover la fila entre los dos pasos.
    await conReintento(
      () =>
        this.api.spreadsheets.batchUpdate({
          spreadsheetId: this.spreadsheetId,
          requestBody: {
            requests: [
              {
                insertDimension: {
                  range: { sheetId: p.id, dimension: "ROWS", startIndex: fila - 1, endIndex: fila },
                  inheritFromBefore: fila > 3,
                },
              },
              {
                updateCells: {
                  start: { sheetId: p.id, rowIndex: fila - 1, columnIndex: 0 },
                  rows: [{ values: celdas }],
                  fields: "userEnteredValue",
                },
              },
              ...this.formatoMiles(p.id, fila, columnasMiles),
            ],
          },
        }),
      true,
    );
  }

  async copiarFormatoFila(
    pestana: string,
    filaOrigen: number,
    filaDestino: number,
    nCols: number,
    columnasMiles?: number[],
  ): Promise<void> {
    const p = (await this.pestanas()).find((x) => x.titulo === pestana);
    if (!p) return;
    const rango = (fila: number) => ({
      sheetId: p.id,
      startRowIndex: fila - 1,
      endRowIndex: fila,
      startColumnIndex: 0,
      endColumnIndex: nCols,
    });
    await conReintento(() => this.api.spreadsheets.batchUpdate({
      spreadsheetId: this.spreadsheetId,
      requestBody: {
        requests: [
          {
            copyPaste: {
              source: rango(filaOrigen),
              destination: rango(filaDestino),
              pasteType: "PASTE_FORMAT",
            },
          },
          ...this.formatoMiles(p.id, filaDestino, columnasMiles),
        ],
      },
    }));
  }
}
