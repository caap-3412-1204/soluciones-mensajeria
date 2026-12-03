import { z } from "zod";
import { exigirAcceso } from "@/lib/acceso";
import { config, ErrorApp } from "@/lib/config";
import { hoyIso } from "@/lib/formato";
import { obtenerRepositorio } from "@/lib/hoja";
import { PRIMERA_FILA_DATOS } from "@/lib/hoja/repositorio";
import { responder } from "@/lib/respuesta";

export const dynamic = "force-dynamic";

const Cuerpo = z.object({
  filas: z
    .array(
      z.object({
        fila: z.number().int().min(PRIMERA_FILA_DATOS).max(1_000_000),
        no: z.number().int().nullable(),
        cliente: z.string().max(80),
      }),
    )
    .min(1)
    .max(2000),
});

/** Escribe la fecha de hoy en la columna O de las filas liquidadas. */
export async function POST(req: Request) {
  return responder(async () => {
    await exigirAcceso();
    const c = Cuerpo.safeParse(await req.json().catch(() => null));
    if (!c.success) throw new ErrorApp("Datos no válidos. Genera la liquidación de nuevo.");
    const fecha = hoyIso(config.zonaHoraria);
    const marcadas = await obtenerRepositorio().marcarLiquidado(c.data.filas, fecha);
    return { marcadas, fecha };
  });
}
