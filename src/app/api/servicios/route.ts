import { z } from "zod";
import { exigirAcceso } from "@/lib/acceso";
import { ErrorApp } from "@/lib/config";
import { aIso, sanear } from "@/lib/formato";
import { obtenerRepositorio } from "@/lib/hoja";
import { responder } from "@/lib/respuesta";

export const dynamic = "force-dynamic";

const pesos = z.number().int().min(0).max(50_000_000);

const Servicio = z.object({
  fecha: z.string(),
  cliente: z.string().min(1).max(80),
  recogida: z.string().min(1).max(250),
  entrega: z.string().min(1).max(250),
  parqueadero: pesos,
  valor: pesos.min(1),
  metodo: z.enum(["EFECTIVO", "TRANSFERENCIA", "DEBE"]),
  recaudo: pesos,
  pagoColaborador: pesos.nullable(),
  // Opcional: se puede guardar sin domiciliario y asignarlo después en la hoja.
  colaborador: z.string().max(60).default(""),
});

const MENSAJES: Record<string, string> = {
  fecha: "Fecha",
  cliente: "Cliente",
  recogida: "Recogida",
  entrega: "Entrega",
  parqueadero: "Parqueadero",
  valor: "Valor del envío",
  recaudo: "Recaudo",
  pagoColaborador: "Pago al colaborador",
  colaborador: "Colaborador",
};

/** Guarda UN servicio en la hoja y devuelve el No. asignado. */
export async function POST(req: Request) {
  return responder(async () => {
    await exigirAcceso();
    const r = Servicio.safeParse(await req.json().catch(() => null));
    if (!r.success) {
      const campos = [...new Set(r.error.issues.map((i) => MENSAJES[String(i.path[0])] ?? String(i.path[0])))];
      throw new ErrorApp(`Revisa estos campos: ${campos.join(", ")}.`);
    }
    const s = r.data;
    const fecha = aIso(s.fecha);
    if (!fecha) throw new ErrorApp("La fecha no es válida.");
    const repo = obtenerRepositorio();
    // Primero con la lista recordada; si no aparece (lo agregaron hace poco), se lee de nuevo.
    const buscarCliente = (lista: { nombre: string }[]) =>
      lista.find((c) => c.nombre.toUpperCase() === sanear(s.cliente).toUpperCase());
    const cliente = buscarCliente(await repo.leerClientes()) ?? buscarCliente(await repo.leerClientes(true));
    if (!cliente) throw new ErrorApp("El cliente no está en la pestaña CLIENTES.");
    const colaborador = sanear(s.colaborador).toUpperCase();
    if (
      colaborador &&
      !(await repo.leerColaboradores()).includes(colaborador) &&
      !(await repo.leerColaboradores(true)).includes(colaborador)
    ) {
      throw new ErrorApp("El colaborador no está en la pestaña COLABORADORES.");
    }
    if (!sanear(s.recogida) || !sanear(s.entrega)) throw new ErrorApp("Falta la recogida o la entrega.");

    return repo.agregarServicio({ ...s, fecha, cliente: cliente.nombre, colaborador });
  });
}
