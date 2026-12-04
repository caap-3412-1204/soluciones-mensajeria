import { describe, expect, it, vi } from "vitest";
import { conReintento } from "@/lib/hoja/google";
import { MemoriaGridApi } from "@/lib/hoja/memoria";
import { Repositorio } from "@/lib/hoja/repositorio";

describe("memoria temporal y reintentos", () => {
  it("recuerda los clientes y los vuelve a leer al agregar uno", async () => {
    const grid = new MemoriaGridApi({
      "SERVICIO MENSAJERIA": [["t"], ["t"]],
      CLIENTES: [["Cliente", "Recogida"], ["ACME", "Cl 1"]],
    });
    const leer = vi.spyOn(grid, "leer");
    const repo = new Repositorio(grid, {
      pestanaServicios: "SERVICIO MENSAJERIA",
      pestanaClientes: "CLIENTES",
      pestanaColaboradores: "COLABORADORES",
      colaboradoresIniciales: [],
      memoriaTemporal: true,
    });
    await repo.leerClientes();
    await repo.leerClientes();
    expect(leer).toHaveBeenCalledTimes(1);
    await repo.agregarCliente("NUEVO", "Cl 2");
    expect((await repo.leerClientes()).map((c) => c.nombre)).toEqual(["ACME", "Nuevo"]);
  });

  it("reintenta cuando Google pide esperar (429)", async () => {
    vi.useFakeTimers();
    let n = 0;
    const p = conReintento(async () => {
      if (++n < 3) throw Object.assign(new Error("rate"), { code: 429 });
      return "ok";
    });
    await vi.runAllTimersAsync();
    await expect(p).resolves.toBe("ok");
    expect(n).toBe(3);
    vi.useRealTimers();
  });

  it("no repite agregar fila ante un 503", async () => {
    let n = 0;
    const p = conReintento(async () => {
      n++;
      throw Object.assign(new Error("x"), { code: 503 });
    }, true);
    await expect(p).rejects.toThrow("x");
    expect(n).toBe(1);
  });
});
