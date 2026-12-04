import "server-only";
import { config, verificarPermisoEscritura } from "../config";
import { DATOS_DEMO } from "./demo";
import { GoogleGridApi } from "./google";
import { MemoriaGridApi } from "./memoria";
import { Repositorio } from "./repositorio";

// Se reutiliza el mismo repositorio entre consultas mientras el servidor
// esté encendido: así su memoria temporal ahorra lecturas a Google Sheets.
let actual: { id: string; repo: Repositorio } | null = null;

/** Repositorio listo para usar según la configuración (Google real o demo). */
export function obtenerRepositorio(): Repositorio {
  const id = config.modoDemo ? "demo" : config.hoja.id;
  if (actual?.id === id) return actual.repo;
  const grid = config.modoDemo
    ? new MemoriaGridApi(DATOS_DEMO, "Hoja DEMO (datos ficticios)")
    : new GoogleGridApi(config.hoja.id);
  const repo = new Repositorio(grid, {
    pestanaServicios: config.hoja.pestanaServicios,
    pestanaClientes: config.hoja.pestanaClientes,
    pestanaColaboradores: config.hoja.pestanaColaboradores,
    colaboradoresIniciales: config.colaboradoresIniciales,
    antesDeEscribir: verificarPermisoEscritura,
    memoriaTemporal: !config.modoDemo,
  });
  actual = { id, repo };
  return repo;
}
