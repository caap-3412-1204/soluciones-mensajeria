import { aIso, clave } from "../formato";
import { limpiarDatosPersonales } from "./privacidad";
import { apareceEnTexto, enviosRotulados, hablaDeCobro, sinValores, valoresPorReglas } from "./valores";

/** Un envío leído de un mensaje. null = no se sabe; el usuario lo llena. */
export interface EnvioExtraido {
  /** Cliente (negocio) de este envío, si el mensaje lo dice; si no, el del mensaje. */
  cliente: string | null;
  /** Fecha del servicio (aaaa-mm-dd) si el mensaje la indica. */
  fecha: string | null;
  /** Valor del parqueadero: 0 = no hay; null = lo menciona pero sin valor claro. */
  parqueadero: number | null;
  entrega: string | null;
  /** Recogida solo si el mensaje la indica explícitamente (recogida puntual). */
  recogida: string | null;
  recaudo: number | null;
  envio: number | null;
}

export interface MensajeEntrada {
  id: string;
  texto: string;
}

export interface ResultadoMensaje {
  id: string;
  /** Nombre del negocio que envía el mensaje, si aparece escrito en él. */
  negocio: string | null;
  envios: EnvioExtraido[];
  fuente: "ia" | "reglas";
  avisos: string[];
}

export interface ConsumoIA {
  entrada: number;
  salida: number;
}

export interface ResultadoLote {
  mensajes: ResultadoMensaje[];
  consumo: ConsumoIA | null;
  avisos: string[];
}

/**
 * Llama a un modelo de IA con TODOS los mensajes (ya limpios) en una sola
 * consulta y devuelve el JSON crudo y los tokens usados.
 */
export type LlamadaIA = (mensajes: MensajeEntrada[]) => Promise<{ datos: unknown; consumo: ConsumoIA | null }>;

/**
 * Lee uno o varios mensajes de WhatsApp en UNA sola consulta a la IA:
 * 1) quita datos personales de cada mensaje;
 * 2) pide a la IA negocio, envíos, direcciones y valores;
 * 3) verifica cada valor y el negocio contra SU mensaje: lo que no aparezca escrito se deja vacío;
 * 4) si la IA no está disponible, usa reglas simples para los valores.
 */
export async function extraerLote(mensajes: MensajeEntrada[], ia: LlamadaIA | null): Promise<ResultadoLote> {
  const limpios = mensajes.map((m) => ({ id: m.id, texto: limpiarDatosPersonales(m.texto) }));
  const avisos: string[] = [];
  let porId = new Map<string, Record<string, unknown>>();
  let consumo: ConsumoIA | null = null;

  if (ia) {
    try {
      const r = await ia(limpios);
      consumo = r.consumo;
      const lista = (r.datos as { mensajes?: unknown })?.mensajes;
      if (!Array.isArray(lista)) throw new Error("respuesta sin formato");
      porId = new Map(lista.map((m: Record<string, unknown>) => [String(m?.id), m]));
    } catch (e) {
      avisos.push(`La IA no respondió (${(e as Error).message}). Se usaron reglas simples.`);
    }
  } else {
    avisos.push("La lectura con IA no está configurada. Se usaron reglas simples.");
  }

  const resultados = limpios.map((m): ResultadoMensaje => {
    const crudo = porId.get(m.id);
    if (crudo) {
      const av: string[] = [];
      const envios = validarEnvios(crudo.envios, m.texto, av);
      if (envios.length) {
        return { id: m.id, negocio: validarNegocio(crudo.negocio, m.texto), envios, fuente: "ia", avisos: av };
      }
      av.push("La IA no encontró envíos en este mensaje.");
      return { ...porReglas(m), avisos: [...av, ...porReglas(m).avisos] };
    }
    return porReglas(m);
  });
  return { mensajes: resultados, consumo, avisos };
}

function porReglas(m: MensajeEntrada): ResultadoMensaje {
  const rotulados = enviosRotulados(m.texto);
  if (rotulados.length) {
    return {
      id: m.id,
      negocio: null,
      envios: rotulados.map((e) => ({
        cliente: e.cliente ? e.cliente.toUpperCase() : null,
        fecha: e.fecha,
        parqueadero: e.hayParqueadero ? e.parqueadero : 0,
        entrega: e.entrega,
        recogida: e.recogida,
        // Si el envío no habla de cobrar nada, el recaudo es 0.
        recaudo: e.recaudo ?? (e.mencionaCobro ? null : 0),
        envio: e.valor,
      })),
      fuente: "reglas",
      avisos: [
        "Se leyó por rótulos (sin IA): normaliza la dirección, revisa los valores y el recaudo.",
      ],
    };
  }
  const r = valoresPorReglas(m.texto);
  return {
    id: m.id,
    negocio: null,
    envios: [{ cliente: null, fecha: null, parqueadero: 0, entrega: null, recogida: null, recaudo: r.recaudo, envio: r.envio }],
    fuente: "reglas",
    avisos: ["Revisa la dirección de entrega y los valores."],
  };
}

function texto(v: unknown, max = 200): string | null {
  if (typeof v !== "string") return null;
  const s = v.replace(/\s+/g, " ").trim();
  if (!s || /^(null|n\/a|desconocido|ninguno)$/i.test(s)) return null;
  return s.slice(0, max);
}

function entero(v: unknown): number | null {
  if (typeof v === "number" && Number.isFinite(v) && v >= 0) return Math.round(v);
  if (typeof v === "string" && /^\d+$/.test(v.trim())) return parseInt(v, 10);
  return null;
}

/** El negocio solo se acepta si su nombre aparece escrito en el mensaje. */
export function validarNegocio(v: unknown, textoLimpio: string): string | null {
  const n = texto(v, 60);
  if (!n || clave(n).length < 3) return null;
  return clave(textoLimpio).includes(clave(n)) ? n.toUpperCase() : null;
}

/** Convierte los envíos de la IA, descartando lo que no sea confiable. */
export function validarEnvios(lista: unknown, textoLimpio: string, avisos: string[]): EnvioExtraido[] {
  if (!Array.isArray(lista)) return [];
  const salida: EnvioExtraido[] = [];
  // Respaldo por rótulos: si la IA no vio "Se cobraron X", se toma de aquí.
  const rotulados = enviosRotulados(textoLimpio);
  const mismoOrden = rotulados.length === lista.length;
  lista.slice(0, 20).forEach((e: Record<string, unknown>, i) => {
    const n = lista.length > 1 ? ` (envío ${i + 1})` : "";
    let recaudo = entero(e?.recaudo);
    let envio = entero(e?.envio);
    if (recaudo !== null && recaudo > 0 && !apareceEnTexto(recaudo, textoLimpio)) {
      avisos.push(`El recaudo leído${n} no aparece en el mensaje; se dejó vacío.`);
      recaudo = null;
    }
    if (envio !== null && !apareceEnTexto(envio, textoLimpio)) {
      avisos.push(`El valor del envío leído${n} no aparece en el mensaje; se dejó vacío.`);
      envio = null;
    }
    const cobroRotulado = mismoOrden ? rotulados[i].recaudo : null;
    if (cobroRotulado !== null && (recaudo === null || recaudo === 0)) recaudo = cobroRotulado;
    if (cobroRotulado !== null && envio === cobroRotulado) envio = mismoOrden ? rotulados[i].valor : null;
    // Si el envío (o el mensaje) no menciona ningún cobro, el recaudo es 0.
    if (recaudo === null && e?.sinRecaudo === true) recaudo = 0;
    const mencionaCobro = mismoOrden ? rotulados[i].mencionaCobro : hablaDeCobro(textoLimpio);
    if (recaudo === null && !mencionaCobro) recaudo = 0;

    // Parqueadero: va aparte (columna F), no se suma al envío.
    let parqueadero: number | null = e?.hayParqueadero === true ? null : 0;
    const valorParqueadero = entero(e?.parqueadero);
    if (valorParqueadero !== null && valorParqueadero > 0) {
      if (apareceEnTexto(valorParqueadero, textoLimpio)) parqueadero = valorParqueadero;
      else avisos.push(`El valor del parqueadero leído${n} no aparece en el mensaje; escríbelo a mano.`);
      if (parqueadero === 0) parqueadero = null;
    }
    if (parqueadero === null) avisos.push(`El mensaje menciona parqueadero${n}: escribe su valor.`);

    let fecha = typeof e?.fecha === "string" ? aIso(e.fecha) : null;
    if (fecha && !fechaApareceEnTexto(fecha, textoLimpio)) fecha = null;
    // Con rótulos ("Fecha 01 diciembre 2026") la fecha escrita en el bloque manda.
    if (mismoOrden) fecha = rotulados[i].fecha ?? (rotulados.some((r) => r.fecha) ? null : fecha);

    // La dirección nunca lleva valores ni "se cobraron ...".
    const entregaIA = texto(e?.entrega);
    const entrega = entregaIA ? sinValores(entregaIA) : null;
    if (!entrega) avisos.push(`No se pudo leer la dirección de entrega${n}.`);
    salida.push({
      cliente: validarNegocio(e?.cliente, textoLimpio),
      fecha,
      parqueadero,
      entrega,
      recogida: ((r) => (r ? sinValores(r) : null))(texto(e?.recogida)),
      recaudo,
      envio,
    });
  });
  return salida;
}

const MESES = ["ENE", "FEB", "MAR", "ABR", "MAY", "JUN", "JUL", "AGO", "SEP", "OCT", "NOV", "DIC"];

/** La fecha leída solo se acepta si su día y su mes aparecen escritos en el mensaje. */
export function fechaApareceEnTexto(iso: string, textoLimpio: string): boolean {
  const [, m, d] = iso.split("-").map(Number);
  const t = textoLimpio.toUpperCase();
  const dia = new RegExp(`(^|\\D)0?${d}(\\D|$)`).test(t);
  const mesNombre = t.normalize("NFD").includes(MESES[m - 1]);
  const mesNumero = new RegExp(`(^|\\D)0?${d}[-/.]0?${m}([-/.]|\\D|$)`).test(t);
  return dia && (mesNombre || mesNumero);
}
