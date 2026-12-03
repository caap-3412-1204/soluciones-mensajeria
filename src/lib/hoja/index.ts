import "server-only";
import { config, verificarPermisoEscritura } from "../config";
import { DATOS_DEMO } from "./demo";
import { GoogleGridApi } from "./google";
import { MemoriaGridApi } from "./memoria";
import { Repositorio } from "./repositorio";

// En modo demo la hoja simulada vive mientras el servidor esté encendido.
let gridDemo: MemoriaGridApi | null = null;

/** Repositorio listo para usar según la configuración (Google real o demo). */
export function obtenerRepositorio(): Repositorio {
  const grid = config.modoDemo
    ? (gridDemo ??= new MemoriaGridApi(DATOS_DEMO, "Hoja DEMO (datos ficticios)"))
    : new GoogleGridApi(config.hoja.id);
  return new Repositorio(grid, {
    pestanaServicios: config.hoja.pestanaServicios,
    pestanaClientes: config.hoja.pestanaClientes,
    pestanaColaboradores: config.hoja.pestanaColaboradores,
    colaboradoresIniciales: config.colaboradoresIniciales,
    antesDeEscribir: verificarPermisoEscritura,
  });
}
