import { exigirAcceso } from "@/lib/acceso";
import { obtenerRepositorio } from "@/lib/hoja";
import { responder } from "@/lib/respuesta";

export const dynamic = "force-dynamic";

export async function POST() {
  return responder(async () => {
    await exigirAcceso();
    return { acciones: await obtenerRepositorio().prepararHoja() };
  });
}
