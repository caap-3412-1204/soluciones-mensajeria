import "server-only";
import { sheets, type sheets_v4 } from "@googleapis/sheets";
import { JWT } from "google-auth-library";
import { config, ErrorApp } from "../config";
import type { Celda } from "../formato";
import { citar, type GridApi, type Pestana } from "./api";

/** Implementación real con Google Sheets API y cuenta de servicio. */
export class GoogleGridApi implements GridApi {
  private api: sheets_v4.Sheets;
  private cachePestanas: Pestana[] | null = null;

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
    const r = await this.api.spreadsheets.get({
      spreadsheetId: this.spreadsheetId,
      fields: "properties.title",
    });
    return r.data.properties?.title ?? "";
  }

  async pestanas(): Promise<Pestana[]> {
    if (this.cachePestanas) return this.cachePestanas;
    const r = await this.api.spreadsheets.get({
      spreadsheetId: this.spreadsheetId,
      fields: "sheets.properties(sheetId,title)",
    });
    this.cachePestanas = (r.data.sheets ?? []).map((s) => ({
      titulo: s.properties?.title ?? "",
      id: s.properties?.sheetId ?? 0,
    }));
    return this.cachePestanas;
  }

  async leer(pestana: string, rangoA1: string): Promise<Celda[][]> {
    const r = await this.api.spreadsheets.values.get({
      spreadsheetId: this.spreadsheetId,
      range: `${citar(pestana)}!${rangoA1}`,
      valueRenderOption: "UNFORMATTED_VALUE",
      dateTimeRenderOption: "SERIAL_NUMBER",
    });
    return (r.data.values ?? []) as Celda[][];
  }

  async agregarFila(pestana: string, valores: Celda[]): Promise<number> {
    const r = await this.api.spreadsheets.values.append({
      spreadsheetId: this.spreadsheetId,
      range: `${citar(pestana)}!A:A`,
      valueInputOption: "RAW",
      insertDataOption: "OVERWRITE",
      requestBody: { values: [valores.map((v) => v ?? "")] },
    });
    const rango = r.data.updates?.updatedRange ?? "";
    const m = rango.match(/![A-Z]+(\d+)/);
    if (!m) throw new ErrorApp("Google no devolvió la fila agregada.", 502);
    return Number(m[1]);
  }

  async escribir(pestana: string, celdas: { rangoA1: string; valores: Celda[][] }[]): Promise<void> {
    if (celdas.length === 0) return;
    await this.api.spreadsheets.values.batchUpdate({
      spreadsheetId: this.spreadsheetId,
      requestBody: {
        valueInputOption: "RAW",
        data: celdas.map((c) => ({
          range: `${citar(pestana)}!${c.rangoA1}`,
          values: c.valores.map((f) => f.map((v) => v ?? "")),
        })),
      },
    });
  }

  async crearPestana(titulo: string): Promise<void> {
    await this.api.spreadsheets.batchUpdate({
      spreadsheetId: this.spreadsheetId,
      requestBody: { requests: [{ addSheet: { properties: { title: titulo } } }] },
    });
    this.cachePestanas = null;
  }

  async copiarFormatoFila(pestana: string, filaOrigen: number, filaDestino: number, nCols: number): Promise<void> {
    const p = (await this.pestanas()).find((x) => x.titulo === pestana);
    if (!p) return;
    const rango = (fila: number) => ({
      sheetId: p.id,
      startRowIndex: fila - 1,
      endRowIndex: fila,
      startColumnIndex: 0,
      endColumnIndex: nCols,
    });
    await this.api.spreadsheets.batchUpdate({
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
        ],
      },
    });
  }
}
