import { z } from "zod";
import { exigirAcceso } from "@/lib/acceso";
import { ErrorApp } from "@/lib/config";
import { obtenerRepositorio } from "@/lib/hoja";
import { responder } from "@/lib/respuesta";

export const dynamic = "force-dynamic";

const Cuerpo = z.object({
  nombre: z.string().min(2).max(80),
  recogida: z.string().max(250).default(""),
});

/** Agrega un cliente a la pestaña CLIENTES (si no existe ya). */
export async function POST(req: Request) {
  return responder(async () => {
    await exigirAcceso();
    const c = Cuerpo.safeParse(await req.json().catch(() => null));
    if (!c.success) throw new ErrorApp("Escribe el nombre del cliente.");
    return obtenerRepositorio().agregarCliente(c.data.nombre, c.data.recogida);
  });
}
