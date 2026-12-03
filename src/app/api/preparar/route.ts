import { z } from "zod";
import { exigirAcceso } from "@/lib/acceso";
import { ErrorApp } from "@/lib/config";
import { aIso } from "@/lib/formato";
import { obtenerRepositorio } from "@/lib/hoja";
import { responder } from "@/lib/respuesta";

export const dynamic = "force-dynamic";

const Cuerpo = z.object({ fechaCorte: z.string().optional() });

export async function POST(req: Request) {
  return responder(async () => {
    await exigirAcceso();
    const cuerpo = Cuerpo.safeParse(await req.json().catch(() => ({})));
    if (!cuerpo.success) throw new ErrorApp("Datos no válidos.");
    let fechaCorte: string | undefined;
    if (cuerpo.data.fechaCorte) {
      fechaCorte = aIso(cuerpo.data.fechaCorte) ?? undefined;
      if (!fechaCorte) throw new ErrorApp("La fecha de corte no es válida.");
    }
    return { acciones: await obtenerRepositorio().prepararHoja({ fechaCorte }) };
  });
}
