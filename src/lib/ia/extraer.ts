import { limpiarDatosPersonales } from "./privacidad";
import { apareceEnTexto, valoresPorReglas } from "./valores";

/** Un envío leído de un mensaje. null = no se sabe; el usuario lo llena. */
export interface EnvioExtraido {
  entrega: string | null;
  recaudo: number | null;
  envio: number | null;
}

export interface ResultadoExtraccion {
  envios: EnvioExtraido[];
  fuente: "ia" | "reglas";
  avisos: string[];
}

/** Función que llama a un modelo de IA con el texto ya limpio y devuelve JSON crudo. */
export type LlamadaIA = (textoLimpio: string) => Promise<unknown>;

/**
 * Lee un mensaje de WhatsApp:
 * 1) quita datos personales;
 * 2) pide a la IA los envíos (dirección normalizada, recaudo, valor del envío);
 * 3) verifica que cada valor aparezca en el mensaje: si no, lo deja vacío;
 * 4) si la IA no está disponible, usa reglas simples para los valores.
 */
export async function extraerEnvios(mensaje: string, ia: LlamadaIA | null): Promise<ResultadoExtraccion> {
  const limpio = limpiarDatosPersonales(mensaje);
  const avisos: string[] = [];

  if (ia) {
    try {
      const crudo = await ia(limpio);
      const envios = validarRespuestaIA(crudo, limpio, avisos);
      if (envios.length) return { envios, fuente: "ia", avisos };
      avisos.push("La IA no encontró envíos en el mensaje.");
    } catch (e) {
      avisos.push(`La IA no respondió (${(e as Error).message}). Se usaron reglas simples.`);
    }
  } else {
    avisos.push("La lectura con IA no está configurada. Se usaron reglas simples.");
  }

  const r = valoresPorReglas(limpio);
  return {
    envios: [{ entrega: null, recaudo: r.recaudo, envio: r.envio }],
    fuente: "reglas",
    avisos: [...avisos, "Revisa la dirección de entrega y los valores."],
  };
}

function texto(v: unknown, max = 200): string | null {
  if (typeof v !== "string") return null;
  const s = v.replace(/\s+/g, " ").trim();
  if (!s || /^(null|n\/a|desconocido)$/i.test(s)) return null;
  return s.slice(0, max);
}

function entero(v: unknown): number | null {
  if (typeof v === "number" && Number.isFinite(v) && v >= 0) return Math.round(v);
  if (typeof v === "string" && /^\d+$/.test(v.trim())) return parseInt(v, 10);
  return null;
}

/** Convierte la respuesta de la IA en envíos, descartando lo que no sea confiable. */
export function validarRespuestaIA(crudo: unknown, textoLimpio: string, avisos: string[]): EnvioExtraido[] {
  const lista = (crudo as { envios?: unknown })?.envios;
  if (!Array.isArray(lista)) throw new Error("respuesta sin formato");
  const salida: EnvioExtraido[] = [];
  lista.slice(0, 20).forEach((e: Record<string, unknown>, i) => {
    const n = lista.length > 1 ? ` (envío ${i + 1})` : "";
    let recaudo = entero(e?.recaudo);
    let envio = entero(e?.envio);
    const sinRecaudo = e?.sinRecaudo === true;
    if (recaudo !== null && recaudo > 0 && !apareceEnTexto(recaudo, textoLimpio)) {
      avisos.push(`El recaudo leído${n} no aparece en el mensaje; se dejó vacío.`);
      recaudo = null;
    }
    if (envio !== null && !apareceEnTexto(envio, textoLimpio)) {
      avisos.push(`El valor del envío leído${n} no aparece en el mensaje; se dejó vacío.`);
      envio = null;
    }
    // Si el mensaje no menciona recaudo, el recaudo es 0.
    if (recaudo === null && sinRecaudo) recaudo = 0;
    const entrega = texto(e?.entrega);
    if (!entrega) avisos.push(`No se pudo leer la dirección de entrega${n}.`);
    salida.push({ entrega, recaudo, envio });
  });
  return salida;
}
