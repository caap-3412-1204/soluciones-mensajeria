import "server-only";
import type { ConsumoIA, LlamadaIA, MensajeEntrada } from "./extraer";

/**
 * Instrucciones cortas a propósito: se envían en cada consulta y son la mayor
 * parte de los tokens de entrada. Varios mensajes van en una sola consulta.
 */
const INSTRUCCIONES = `Extrae envíos de mensajes de WhatsApp que negocios mandan a una mensajería en el Valle de Aburrá (Colombia). Recibes un JSON [{id,texto}]; responde un objeto por cada id.
negocio: nombre del negocio que ENVÍA el mensaje solo si está escrito (nunca el nombre del cliente final); si no, null.
Un mensaje puede traer varios envíos de clientes distintos ("Cliente X ... Cliente Y").
Por cada envío:
- cliente: el cliente/negocio de ese envío si está escrito ("Cliente Natalia Obando" -> "Natalia Obando"); si no, null.
- fecha: fecha del servicio en formato aaaa-mm-dd si está escrita; si no, null.
- hayParqueadero: true si menciona parqueadero. parqueadero: su valor si lo dice; si no, null.
- entrega: dirección normalizada + barrio + ciudad. Cr=Carrera, Cl=Calle, Av, Dg=Diagonal, Tv=Transversal, Cq=Circular. "#" -> " No ". Letra pegada en mayúscula y guion: 65b -39 -> 65B-39. Conserva Int/Apto/Torre/Bloque con número. Omite referencias (arriba del éxito, tercer piso, casa). Tildes correctas (Medellín, Itagüí). Sin dirección: null.
- recogida: solo si el mensaje dice dónde recoger; si no, null. Mismo formato.
- recaudo: valor del producto a cobrar contraentrega ("Se cobraron 199.900" -> 199900); null si no se cobra. Nunca va en la dirección.
- envio: valor del envío o domicilio; null si no aparece.
- sinRecaudo: true solo si es claro que no hay nada que cobrar.
"$121.000 + $12.000": producto 121000, envío 12000. "Transferencia/pago contraentrega" = sí hay recaudo. Nunca inventes: si dudas, null. No incluyas nombres, cédulas, teléfonos ni correos.
Ej: "Carrera 36 #65b -39 int 201 casa / Villa hermosa / Medellín / $121.000 + $12.000" -> entrega "Cr 36 No 65B-39 Int 201 Villa Hermosa Medellín", recaudo 121000, envio 12000.
Ej: "Calle 39#50a 97 itagui san Isidro arriba del éxito / Tercer piso / $121.000 + 15.000 Envio" -> entrega "Cl 39 No 50A-97 San Isidro Itagüí", recaudo 121000, envio 15000.`;

/** Formato de salida descrito en texto, para modelos que no aceptan esquema. */
const FORMATO_TEXTO = `
Responde SOLO un JSON con esta forma exacta:
{"mensajes":[{"id":"1","negocio":null,"envios":[{"cliente":null,"fecha":null,"hayParqueadero":false,"parqueadero":null,"entrega":null,"recogida":null,"recaudo":null,"envio":null,"sinRecaudo":false}]}]}`;

const N = (tipo: string) => ({ type: tipo, nullable: true });
const ESQUEMA = {
  type: "OBJECT",
  properties: {
    mensajes: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          id: { type: "STRING" },
          negocio: N("STRING"),
          envios: {
            type: "ARRAY",
            items: {
              type: "OBJECT",
              properties: {
                cliente: N("STRING"),
                fecha: N("STRING"),
                hayParqueadero: { type: "BOOLEAN" },
                parqueadero: N("INTEGER"),
                entrega: N("STRING"),
                recogida: N("STRING"),
                recaudo: N("INTEGER"),
                envio: N("INTEGER"),
                sinRecaudo: { type: "BOOLEAN" },
              },
              required: ["cliente", "fecha", "hayParqueadero", "parqueadero", "entrega", "recogida", "recaudo", "envio", "sinRecaudo"],
            },
          },
        },
        required: ["id", "negocio", "envios"],
      },
    },
  },
  required: ["mensajes"],
};

type RespuestaGemini = {
  candidates?: { content?: { parts?: { text?: string }[] } }[];
  usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number };
};

/** Mensaje de error de Gemini (no contiene datos de los mensajes), recortado. */
async function mensajeDeError(r: Response): Promise<string> {
  try {
    const j = (await r.json()) as { error?: { message?: string; status?: string; details?: { reason?: string }[] } };
    const razon = j.error?.details?.map((d) => d.reason).filter(Boolean).join(" ") ?? "";
    return `${j.error?.message ?? j.error?.status ?? "error 400"} ${razon}`.trim().slice(0, 200);
  } catch {
    return "error 400";
  }
}

/** Devuelve la función que llama a Gemini, o null si no hay clave configurada. */
export function crearLlamadaGemini(): LlamadaIA | null {
  const clave = process.env.GEMINI_API_KEY?.trim();
  if (!clave) return null;
  const modelo = (process.env.GEMINI_MODELO || "gemini-flash-lite-latest").trim();
  /**
   * Configuración de la consulta, de la más económica a la más compatible.
   * Si un modelo rechaza una opción (error 400), se prueba la siguiente y se
   * recuerda la que funcionó para no repetir el error.
   *  0: sin razonamiento + esquema de respuesta
   *  1: esquema de respuesta (con el razonamiento por defecto del modelo)
   *  2: solo "responde JSON", con el formato descrito en las instrucciones
   */
  let nivel = 0;

  async function consultar(mensajes: MensajeEntrada[], n: number): Promise<Response> {
    const control = new AbortController();
    const temporizador = setTimeout(() => control.abort(), 25_000);
    try {
      return await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelo)}:generateContent`,
        {
          method: "POST",
          signal: control.signal,
          headers: { "Content-Type": "application/json", "x-goog-api-key": clave! },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: n >= 2 ? INSTRUCCIONES + FORMATO_TEXTO : INSTRUCCIONES }] },
            contents: [{ role: "user", parts: [{ text: JSON.stringify(mensajes) }] }],
            generationConfig: {
              temperature: 0,
              // Límite de salida: ~300 tokens por mensaje alcanza de sobra.
              maxOutputTokens: Math.min(8192, 300 + 300 * mensajes.length),
              responseMimeType: "application/json",
              ...(n <= 1 ? { responseSchema: ESQUEMA } : {}),
              // Sin "razonamiento": la tarea es simple y así no se gastan tokens extra.
              ...(n === 0 ? { thinkingConfig: { thinkingBudget: 0 } } : {}),
            },
          }),
        },
      );
    } catch (e) {
      if ((e as Error).name === "AbortError") throw new Error("Gemini tardó demasiado");
      throw e;
    } finally {
      clearTimeout(temporizador);
    }
  }

  return async (mensajes) => {
    let r = await consultar(mensajes, nivel);
    while (r.status === 400) {
      const detalle = await mensajeDeError(r);
      if (/api.?key/i.test(detalle)) throw new Error("la clave de Gemini no es válida o fue borrada; revisa GEMINI_API_KEY");
      if (nivel >= 2) throw new Error(`Gemini rechazó la solicitud: ${detalle}`);
      nivel++;
      r = await consultar(mensajes, nivel);
    }
    if (r.status === 429) throw new Error("se alcanzó el límite gratuito de consultas por ahora");
    if (r.status === 404) throw new Error(`el modelo "${modelo}" no existe; revisa GEMINI_MODELO`);
    if (r.status === 401 || r.status === 403) throw new Error("la clave de Gemini no es válida o no tiene permiso; revisa GEMINI_API_KEY");
    if (!r.ok) throw new Error(`error ${r.status} de Gemini`);

    const datos = (await r.json()) as RespuestaGemini;
    const textoRespuesta = datos.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
    const u = datos.usageMetadata;
    const consumo: ConsumoIA | null = u
      ? { entrada: u.promptTokenCount ?? 0, salida: (u.candidatesTokenCount ?? 0) + (u.thoughtsTokenCount ?? 0) }
      : null;
    return { datos: JSON.parse(textoRespuesta), consumo };
  };
}
