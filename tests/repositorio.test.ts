import { describe, expect, it } from "vitest";
import type { Celda } from "@/lib/formato";
import { MemoriaGridApi } from "@/lib/hoja/memoria";
import { Repositorio, type NuevoServicio } from "@/lib/hoja/repositorio";

const P = "SERVICIO MENSAJERIA";
const ENC: Celda[][] = [["TITULO"], ["Fecha", "No.", "Cliente"]];

function crear(filas: Celda[][], opciones: { bloquear?: boolean } = {}) {
  const grid = new MemoriaGridApi({ [P]: [...ENC, ...filas] });
  const repo = new Repositorio(grid, {
    pestanaServicios: P,
    pestanaClientes: "CLIENTES",
    pestanaColaboradores: "COLABORADORES",
    colaboradoresIniciales: ["BARBARA", "ENRIQUE", "ANDRES", "EMMANUEL"],
    antesDeEscribir: () => {
      if (opciones.bloquear) throw new Error("bloqueado");
    },
  });
  return { grid, repo };
}

const nuevo: NuevoServicio = {
  fecha: "2026-12-03",
  cliente: "colsports",
  recogida: "Cl 10 No 43D-20",
  entrega: "=Cr 36 No 65B-39",
  parqueadero: 0,
  valor: 12000,
  metodo: "TRANSFERENCIA",
  recaudo: 121000,
  pagoColaborador: 8000,
  colaborador: "barbara",
};

describe("detección de formato", () => {
  it("detecta números y fecha serial", async () => {
    const { repo } = crear([[46356, 7, "A", "", "", "NO", 0, 0, 12000, "NO", "", 8000, "X"]]);
    const f = await repo.detectarFormato();
    expect(f.fecha).toBe("serial");
    expect(f.no).toBe("numero");
    expect(f.montos.I).toBe("numero");
  });
  it("detecta montos como texto y fecha como texto", async () => {
    const { repo } = crear([["30-11-2026", "7", "A", "", "", "NO", "0", "0", "12.000", "136.000", "", "8.000", "X"]]);
    const f = await repo.detectarFormato();
    expect(f.fecha).toBe("texto");
    expect(f.no).toBe("texto");
    expect(f.montos.I).toBe("texto");
    expect(f.montos.J).toBe("texto");
  });
});

describe("agregar servicio", () => {
  it("escribe la fila completa con el formato existente y el siguiente No.", async () => {
    const { grid, repo } = crear([
      ["30-11-2026", 41, "COLSPORTS", "R", "E", "NO", 0, 0, 12000, "NO", "PRESTAMO", 8000, "BARBARA", "SI"],
    ]);
    const r = await repo.agregarServicio(nuevo);
    expect(r).toEqual({ fila: 4, no: 42 });
    const fila = grid.datos.get(P)![3];
    expect(fila).toEqual([
      "03-12-2026", 42, "Colsports", "Cl 10 No 43D-20", "Cr 36 No 65B-39", "NO",
      0, 12000, 0, 121000, "", 8000, "BARBARA", "", "",
    ]);
    // La fila anterior (K y N) no se toca
    expect(grid.datos.get(P)![2][10]).toBe("PRESTAMO");
    expect(grid.datos.get(P)![2][13]).toBe("SI");
    expect(grid.formatosCopiados).toEqual([{ pestana: P, origen: 3, destino: 4 }]);
  });

  it("escribe en texto '12.000' si la hoja usa texto, y 'NO' si no hay recaudo", async () => {
    const { grid, repo } = crear([["30-11-2026", "5", "A", "", "", "NO", "0", "0", "12.000", "NO", "", "8.000", "X"]]);
    await repo.agregarServicio({ ...nuevo, metodo: "DEBE", recaudo: 0 });
    const fila = grid.datos.get(P)![3];
    expect(fila[1]).toBe("6");
    expect(fila.slice(6, 10)).toEqual(["0", "0", "12.000", "NO"]);
  });

  it("no duplica el No. cuando dos personas guardan casi al mismo tiempo", async () => {
    const { grid, repo } = crear([["30-11-2026", 97, "A", "", "", "NO", 0, 0, 1, "NO"]]);
    // Simulamos el peor caso: las dos filas se agregan antes de que cualquiera calcule su No.
    const original = grid.agregarFila.bind(grid);
    let pendientes: (() => void)[] = [];
    grid.agregarFila = async (p, v) => {
      const n = await original(p, v);
      await new Promise<void>((ok) => {
        pendientes.push(ok);
        if (pendientes.length === 2) {
          // la SEGUNDA termina primero
          pendientes[1]();
          setTimeout(() => pendientes[0](), 0);
        }
      });
      return n;
    };
    const [a, b] = await Promise.all([repo.agregarServicio(nuevo), repo.agregarServicio(nuevo)]);
    expect([a.no, b.no].sort()).toEqual([98, 99]);
    expect(a.fila).not.toBe(b.fila);
    pendientes = [];
  });

  it("guarda sin colaborador (columna M vacía)", async () => {
    const { grid, repo } = crear([["30-11-2026", 1, "A", "", "", "NO", 0, 0, 1, "NO"]]);
    await repo.agregarServicio({ ...nuevo, colaborador: "" });
    expect(grid.datos.get(P)![3][12]).toBe("");
  });

  it("numera desde 1 si la hoja está vacía", async () => {
    const { repo } = crear([]);
    expect((await repo.agregarServicio(nuevo)).no).toBe(1);
  });

  it("no escribe si la hoja está bloqueada (hoja original sin confirmar)", async () => {
    const { grid, repo } = crear([], { bloquear: true });
    await expect(repo.agregarServicio(nuevo)).rejects.toThrow("bloqueado");
    expect(grid.datos.get(P)!.length).toBe(2);
  });
});

describe("parqueadero en la columna F", () => {
  it("escribe el valor del parqueadero en F y el envío aparte; sin parqueadero escribe NO", async () => {
    const { grid, repo } = crear([["30-11-2026", 1, "A", "", "", "NO", 0, 0, 12000, "NO", "", 8000, "X"]]);
    await repo.agregarServicio({ ...nuevo, metodo: "DEBE", valor: 14000, parqueadero: 3000 });
    await repo.agregarServicio({ ...nuevo, metodo: "DEBE", valor: 14000, parqueadero: 0 });
    const h = grid.datos.get(P)!;
    expect(h[3].slice(5, 9)).toEqual([3000, 0, 0, 14000]);
    expect(h[4][5]).toBe("NO");
    const s = await repo.leerServicios();
    expect(s.map((x) => x.parqueadero)).toEqual([0, 3000, 0]);
  });
  it("lee SI sin valor como 0 y textos como 3.000", async () => {
    const { repo } = crear([
      ["30-11-2026", 1, "A", "", "", "SI", 0, 0, 1, "NO"],
      ["30-11-2026", 2, "A", "", "", "3.000", 0, 0, 1, "NO"],
    ]);
    const s = await repo.leerServicios();
    expect(s.map((x) => [x.parqueadero, x.problemas.length])).toEqual([[0, 0], [3000, 0]]);
  });
});

describe("marcar liquidado", () => {
  const filas: Celda[][] = [
    ["30-11-2026", 1, "COLSPORTS", "", "", "NO", 0, 0, 12000, "NO"],
    ["30-11-2026", 2, "COLSPORTS", "", "", "NO", 0, 0, 14000, 136000],
  ];
  it("escribe la fecha en O", async () => {
    const { grid, repo } = crear(filas);
    const n = await repo.marcarLiquidado(
      [
        { fila: 3, no: 1, cliente: "COLSPORTS" },
        { fila: 4, no: 2, cliente: "COLSPORTS" },
      ],
      "2026-12-03",
    );
    expect(n).toBe(2);
    expect(grid.datos.get(P)![2][14]).toBe("03-12-2026");
    expect(grid.datos.get(P)![3][14]).toBe("03-12-2026");
  });
  it("no marca nada si la hoja cambió", async () => {
    const { grid, repo } = crear(filas);
    await expect(
      repo.marcarLiquidado(
        [
          { fila: 3, no: 1, cliente: "COLSPORTS" },
          { fila: 4, no: 99, cliente: "COLSPORTS" },
        ],
        "2026-12-03",
      ),
    ).rejects.toThrow("cambió");
    expect(grid.datos.get(P)![2][14]).toBeUndefined();
  });
});

describe("preparar hoja", () => {
  it("limpia O la primera vez, marca histórico y crea pestañas", async () => {
    const { grid, repo } = crear([
      ["20-11-2026", 1, "COLSPORTS", "Cl 10", "E1", "NO", 0, 0, 1, "NO", "", 0, "BARBARA", "", "basura"],
      ["26-11-2026", 2, "COLSPORTS", "Cl 10", "E2", "NO", 0, 0, 1, "NO", "", 0, "PEDRO"],
      ["27-11-2026", 3, "Colsports", "Otra", "E3", "NO", 0, 0, 1, "NO", "", 0, "BARBARA", "", "error"],
    ]);
    // Antes de preparar, la basura en O no cuenta como liquidado
    expect((await repo.leerServicios()).every((s) => s.liquidado === "")).toBe(true);
    const d = await repo.diagnostico();
    expect(d.valoresErroneosEnO).toBe(2);

    await repo.prepararHoja({ fechaCorte: "2026-11-27" });
    const h = grid.datos.get(P)!;
    expect(h[1][14]).toBe("Liquidado"); // títulos en la fila 2
    expect(h[2][14]).toBe("HISTÓRICO");
    expect(h[3][14]).toBe("HISTÓRICO");
    expect(h[4][14]).toBe(""); // 27-11 queda pendiente y sin la basura
    expect(await repo.leerClientes()).toEqual([{ nombre: "COLSPORTS", recogida: "Cl 10" }]);
    expect(await repo.leerColaboradores()).toEqual(["BARBARA", "ENRIQUE", "ANDRES", "EMMANUEL", "PEDRO"]);

    // Segunda vez: no borra liquidaciones reales
    await repo.marcarLiquidado([{ fila: 5, no: 3, cliente: "COLSPORTS" }], "2026-12-03");
    await repo.prepararHoja({ fechaCorte: "2026-11-27" });
    expect(grid.datos.get(P)![4][14]).toBe("03-12-2026");
  });
});

describe("clientes nuevos", () => {
  it("agrega un cliente sin duplicar", async () => {
    const { repo } = crear([["30-11-2026", 1, "COLSPORTS", "Cl 10", "E1", "NO", 0, 0, 1, "NO"]]);
    await repo.prepararHoja();
    const r = await repo.agregarCliente("  =Tienda Luna ", "Cr 70 No 45-10");
    expect(r).toEqual({ nombre: "Tienda Luna", recogida: "Cr 70 No 45-10", creado: true });
    expect((await repo.agregarCliente("tienda  luna", "otra")).creado).toBe(false);
    expect(await repo.leerClientes()).toEqual([
      { nombre: "COLSPORTS", recogida: "Cl 10" },
      { nombre: "Tienda Luna", recogida: "Cr 70 No 45-10" },
    ]);
  });
});

describe("diagnóstico", () => {
  it("reporta filas con problemas sin exponer datos", async () => {
    const { repo } = crear([
      ["30-11-2026", 1, "A", "", "", "NO", 0, 0, 1, "NO"],
      ["fecha mala", 1, "B", "", "", "NO", 5, 0, 1, "NO"],
    ]);
    const d = await repo.diagnostico();
    expect(d.filasConDatos).toBe(2);
    expect(d.avisos.join(" ")).toMatch(/más de una columna/);
  });
});

describe("orden por fecha, No. único y formato de miles", () => {
  const filas: Celda[][] = [
    [46355, 10, "A", "R", "E1"], // 2026-11-30
    [46356, 11, "A", "R", "E2"], // 2026-12-01
    [46358, 12, "A", "R", "E3"], // 2026-12-03
  ];

  it("un servicio con fecha anterior se inserta en su lugar, con el siguiente No.", async () => {
    const { grid, repo } = crear(filas.map((f) => [...f]));
    const r = await repo.agregarServicio({ ...nuevo, fecha: "2026-12-01", entrega: "NUEVA" });
    expect(r).toEqual({ fila: 5, no: 13 });
    const h = grid.datos.get(P)!;
    expect(h.slice(2).map((f) => f[4])).toEqual(["E1", "E2", "NUEVA", "E3"]);
    expect(grid.formatoMiles.get(`${P}!5`)).toEqual([6, 7, 8, 9, 10, 12]);
  });

  it("la fecha más reciente va al final", async () => {
    const { grid, repo } = crear(filas.map((f) => [...f]));
    const r = await repo.agregarServicio({ ...nuevo, fecha: "2026-12-04" });
    expect(r).toEqual({ fila: 6, no: 13 });
    expect(grid.formatoMiles.get(`${P}!6`)).toBeDefined();
  });

  it("escribe el nombre del cliente con mayúscula inicial", async () => {
    const { grid, repo } = crear([]);
    await repo.agregarServicio({ ...nuevo, cliente: "NATALIA OBANDO" });
    expect(grid.datos.get(P)![2][2]).toBe("Natalia Obando");
  });
});
