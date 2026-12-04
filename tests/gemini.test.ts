import { afterEach, describe, expect, it, vi } from "vitest";
import { crearLlamadaGemini } from "@/lib/ia/gemini";

const OK = {
  candidates: [{ content: { parts: [{ text: JSON.stringify({ mensajes: [{ id: "1", negocio: null, envios: [] }] }) }] } }],
  usageMetadata: { promptTokenCount: 400, candidatesTokenCount: 50 },
};
const error400 = (message: string) => new Response(JSON.stringify({ error: { message } }), { status: 400 });

describe("llamada a Gemini", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("si el modelo rechaza opciones, prueba configuraciones más simples y recuerda la que funcionó", async () => {
    process.env.GEMINI_API_KEY = "x";
    const cuerpos: Record<string, unknown>[] = [];
    const respuestas = [error400("Request contains an invalid argument."), error400("Request contains an invalid argument."), new Response(JSON.stringify(OK))];
    vi.stubGlobal("fetch", vi.fn(async (_u: string, init: RequestInit) => {
      cuerpos.push(JSON.parse(String(init.body)).generationConfig);
      return respuestas.shift() ?? new Response(JSON.stringify(OK));
    }));
    const ia = crearLlamadaGemini()!;
    const r = await ia([{ id: "1", texto: "hola" }]);
    expect(r.consumo).toEqual({ entrada: 400, salida: 50 });
    expect(cuerpos.map((c) => [Boolean(c.thinkingConfig), Boolean(c.responseSchema)])).toEqual([
      [true, true],
      [false, true],
      [false, false],
    ]);
    // La siguiente consulta usa directamente la configuración que funcionó
    await ia([{ id: "1", texto: "hola" }]);
    expect(cuerpos).toHaveLength(4);
    expect(Boolean(cuerpos[3].responseSchema)).toBe(false);
  });

  it("clave inválida: mensaje claro", async () => {
    process.env.GEMINI_API_KEY = "x";
    vi.stubGlobal("fetch", vi.fn(async () => error400("API key not valid. Please pass a valid API key.")));
    await expect(crearLlamadaGemini()!([{ id: "1", texto: "a" }])).rejects.toThrow(/clave de Gemini/);
  });
});
