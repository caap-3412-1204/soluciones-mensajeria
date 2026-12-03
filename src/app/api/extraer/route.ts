import { z } from "zod";
import { exigirAcceso } from "@/lib/acceso";
import { ErrorApp } from "@/lib/config";
import { extraerEnvios } from "@/lib/ia/extraer";
import { crearLlamadaGemini } from "@/lib/ia/gemini";
import { responder } from "@/lib/respuesta";

export const dynamic = "force-dynamic";

const Cuerpo = z.object({ mensaje: z.string().min(1).max(5000) });

/** Lee un mensaje de WhatsApp. El mensaje no se guarda ni se registra en logs. */
export async function POST(req: Request) {
  return responder(async () => {
    await exigirAcceso();
    const cuerpo = Cuerpo.safeParse(await req.json().catch(() => null));
    if (!cuerpo.success) throw new ErrorApp("Pega un mensaje (máximo 5.000 caracteres).");
    return extraerEnvios(cuerpo.data.mensaje, crearLlamadaGemini());
  });
}
