import { z } from "zod";
import { exigirAcceso } from "@/lib/acceso";
import { ErrorApp } from "@/lib/config";
import { extraerLote } from "@/lib/ia/extraer";
import { crearLlamadaGemini } from "@/lib/ia/gemini";
import { responder } from "@/lib/respuesta";

export const dynamic = "force-dynamic";

const Cuerpo = z.object({
  mensajes: z
    .array(z.object({ id: z.string().min(1).max(20), texto: z.string().min(1).max(5000) }))
    .min(1)
    .max(10),
});

/**
 * Lee uno o varios mensajes de WhatsApp en una sola consulta a la IA.
 * Los mensajes no se guardan ni se registran en logs.
 */
export async function POST(req: Request) {
  return responder(async () => {
    await exigirAcceso();
    const c = Cuerpo.safeParse(await req.json().catch(() => null));
    if (!c.success) throw new ErrorApp("Pega entre 1 y 10 mensajes (máximo 5.000 caracteres cada uno).");
    return extraerLote(c.data.mensajes, crearLlamadaGemini());
  });
}
