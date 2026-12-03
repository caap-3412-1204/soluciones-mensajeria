import { exigirAcceso } from "@/lib/acceso";
import { config } from "@/lib/config";
import { hoyIso } from "@/lib/formato";
import { obtenerRepositorio } from "@/lib/hoja";
import { responder } from "@/lib/respuesta";

export const dynamic = "force-dynamic";

/** Listas para los formularios: clientes con su recogida habitual, colaboradores y la fecha de hoy. */
export async function GET() {
  return responder(async () => {
    await exigirAcceso();
    const repo = obtenerRepositorio();
    const [clientes, colaboradores] = await Promise.all([repo.leerClientes(), repo.leerColaboradores()]);
    return {
      clientes,
      colaboradores,
      hoy: hoyIso(config.zonaHoraria),
      iaConfigurada: Boolean(process.env.GEMINI_API_KEY),
    };
  });
}
