import { z } from "zod";
import { exigirAcceso } from "@/lib/acceso";
import { config, ErrorApp } from "@/lib/config";
import { aIso, clave } from "@/lib/formato";
import { obtenerRepositorio } from "@/lib/hoja";
import { generarLiquidacion } from "@/lib/liquidacion";
import { responder } from "@/lib/respuesta";

export const dynamic = "force-dynamic";

const Cuerpo = z.object({
  cliente: z.string().min(1).max(80),
  desde: z.string().optional(),
  hasta: z.string().optional(),
});

/** Genera la liquidación (solo lee; no marca nada). */
export async function POST(req: Request) {
  return responder(async () => {
    await exigirAcceso();
    const c = Cuerpo.safeParse(await req.json().catch(() => null));
    if (!c.success) throw new ErrorApp("Elige un cliente.");
    const desde = c.data.desde ? aIso(c.data.desde) : null;
    const hasta = c.data.hasta ? aIso(c.data.hasta) : null;
    if ((c.data.desde && !desde) || (c.data.hasta && !hasta)) throw new ErrorApp("Revisa las fechas del rango.");
    if (desde && hasta && desde > hasta) throw new ErrorApp("La fecha inicial es posterior a la final.");

    const repo = obtenerRepositorio();
    const buscar = (lista: { nombre: string; recogida: string }[]) =>
      lista.find((x) => clave(x.nombre) === clave(c.data.cliente));
    const cliente = buscar(await repo.leerClientes()) ?? buscar(await repo.leerClientes(true));
    if (!cliente) throw new ErrorApp("El cliente no está en la pestaña CLIENTES.");
    const servicios = await repo.pendientesDeCliente(cliente.nombre, desde ?? undefined, hasta ?? undefined);
    if (servicios.length === 0) {
      return { vacio: true, mensaje: "No hay servicios pendientes para ese cliente en el rango elegido." };
    }
    const r = generarLiquidacion({
      empresa: config.nombreEmpresa,
      cliente: cliente.nombre,
      recogidaHabitual: cliente.recogida,
      servicios,
    });
    return {
      vacio: false,
      ...r,
      // Lo necesario para marcar después y verificar que nada cambió.
      filas: servicios.map((s) => ({ fila: s.fila, no: s.no, cliente: s.cliente })),
    };
  });
}
