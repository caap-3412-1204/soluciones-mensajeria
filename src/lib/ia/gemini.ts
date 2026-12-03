import "server-only";
import type { LlamadaIA } from "./extraer";

const INSTRUCCIONES = `Lees mensajes de WhatsApp que un negocio envía a una empresa de mensajería en Medellín (Colombia).
Cada mensaje describe uno o varios envíos del negocio a SUS clientes finales. El texto es libre y sin formato fijo.

Para cada envío devuelve:
- entrega: dirección de entrega normalizada, con barrio y ciudad, en este estilo:
  "Cr 36 No 65B-39 Int 201 Villa Hermosa Medellín"
  Reglas: Carrera=Cr, Calle=Cl, Avenida=Av, Diagonal=Dg, Transversal=Tv, Circular=Cq, Autopista=Aut.
  "#" o "No." se escribe " No ". Letras del número en mayúscula pegadas (65b -> 65B). Guion entre placa y número (65B-39).
  Conserva Int, Apto, Torre, Bloque, Casa con número. Omite referencias como "arriba del éxito", "tercer piso", "casa" sola.
  Barrio y ciudad con mayúscula inicial y tildes correctas (Itagüí, Medellín, Envigado, Bello, Sabaneta).
  Orden: dirección, barrio, ciudad. Si no hay dirección, null.
- recaudo: valor del producto que el mensajero debe cobrar al cliente final contraentrega (en pesos, entero).
  Si el pedido ya está pagado o el mensaje no menciona cobro, recaudo = null y sinRecaudo = true.
- envio: valor del envío/domicilio (en pesos, entero). Si no se menciona, null.
- sinRecaudo: true solo si es claro que NO hay nada que cobrar.

En "$121.000 + $12.000" el primer valor es el producto (recaudo) y el segundo el envío.
"Transferencia contraentrega" o "pago contraentrega" significa que SÍ hay recaudo.
NUNCA inventes valores ni direcciones: si no estás seguro de un campo, devuélvelo null.
Ignora nombres, cédulas, teléfonos y correos: no los incluyas en ningún campo.

Ejemplo 1:
"Ana / Carrera 36 #65b -39 int 201 casa / Villa hermosa / Medellín / 1 und Creatina / $121.000 + $12.000 / Transferencia contraentrega"
-> {"envios":[{"entrega":"Cr 36 No 65B-39 Int 201 Villa Hermosa Medellín","recaudo":121000,"envio":12000,"sinRecaudo":false}]}
Ejemplo 2:
"Calle 39#50a 97 itagui san Isidro arriba del éxito / Tercer piso / $121.000 + 15.000 Envio"
-> {"envios":[{"entrega":"Cl 39 No 50A-97 San Isidro Itagüí","recaudo":121000,"envio":15000,"sinRecaudo":false}]}`;

const ESQUEMA = {
  type: "OBJECT",
  properties: {
    envios: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          entrega: { type: "STRING", nullable: true },
          recaudo: { type: "INTEGER", nullable: true },
          envio: { type: "INTEGER", nullable: true },
          sinRecaudo: { type: "BOOLEAN" },
        },
        required: ["entrega", "recaudo", "envio", "sinRecaudo"],
      },
    },
  },
  required: ["envios"],
};

/** Devuelve la función que llama a Gemini, o null si no hay clave configurada. */
export function crearLlamadaGemini(): LlamadaIA | null {
  const clave = process.env.GEMINI_API_KEY?.trim();
  if (!clave) return null;
  const modelo = (process.env.GEMINI_MODELO || "gemini-flash-lite-latest").trim();

  return async (textoLimpio: string) => {
    const control = new AbortController();
    const temporizador = setTimeout(() => control.abort(), 25_000);
    try {
      const r = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelo)}:generateContent`,
        {
          method: "POST",
          signal: control.signal,
          headers: { "Content-Type": "application/json", "x-goog-api-key": clave },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: INSTRUCCIONES }] },
            contents: [{ role: "user", parts: [{ text: textoLimpio }] }],
            generationConfig: {
              temperature: 0,
              responseMimeType: "application/json",
              responseSchema: ESQUEMA,
            },
          }),
        },
      );
      if (r.status === 429) throw new Error("se alcanzó el límite gratuito de consultas por ahora");
      if (r.status === 404) throw new Error(`el modelo "${modelo}" no existe; revisa GEMINI_MODELO`);
      if (r.status === 400 || r.status === 403) throw new Error("la clave de Gemini no es válida");
      if (!r.ok) throw new Error(`error ${r.status} de Gemini`);
      const datos = (await r.json()) as {
        candidates?: { content?: { parts?: { text?: string }[] } }[];
      };
      const textoRespuesta = datos.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
      return JSON.parse(textoRespuesta);
    } catch (e) {
      if ((e as Error).name === "AbortError") throw new Error("Gemini tardó demasiado");
      throw e;
    } finally {
      clearTimeout(temporizador);
    }
  };
}
