import { exigirAcceso } from "@/lib/acceso";
import { config } from "@/lib/config";
import { obtenerRepositorio } from "@/lib/hoja";
import { responder } from "@/lib/respuesta";

export const dynamic = "force-dynamic";

export async function GET() {
  return responder(async () => {
    await exigirAcceso();
    const d = await obtenerRepositorio().diagnostico();
    const { id, idOriginal } = config.hoja;
    return {
      ...d,
      modoDemo: config.modoDemo,
      esHojaOriginal: Boolean(idOriginal && id === idOriginal),
      cuentaServicio: config.google.correoCuentaServicio || null,
    };
  });
}
