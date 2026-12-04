import { aIso, aPesos, clave, isoADmy, isoASerial, miles, nombrePropio, sanear, type Celda } from "../formato";
import { numeroColumna, type GridApi } from "./api";

/**
 * Lógica de negocio sobre la hoja: leer servicios, agregar uno con su
 * consecutivo, marcar liquidados y preparar pestañas.
 *
 * Columnas de "SERVICIO MENSAJERIA" (los datos empiezan en la fila 3):
 * A Fecha | B No. | C Cliente | D Recogida | E Entrega | F Parqueadero |
 * G Efectivo | H Transferencia | I Debe (solo el envío; el parqueadero va en F) | J Pago en favor del cliente |
 * K Préstamo al cliente | L Pago al colaborador | M Colaborador |
 * N Pagado al colaborador | O Liquidado
 */

export const PRIMERA_FILA_DATOS = 3;
export const N_COLUMNAS = 15; // A..O
export const ENCABEZADO_LIQUIDADO = "Liquidado";
/** Marca para servicios viejos que ya estaban cobrados antes de usar la app. */
export const HISTORICO = "HISTÓRICO";
const COL = { A: 0, B: 1, C: 2, D: 3, E: 4, F: 5, G: 6, H: 7, I: 8, J: 9, K: 10, L: 11, M: 12, N: 13, O: 14 } as const;
const COLUMNAS_MONTO = ["F", "G", "H", "I", "J", "L"] as const;
type ColMonto = (typeof COLUMNAS_MONTO)[number];

export type MetodoPago = "EFECTIVO" | "TRANSFERENCIA" | "DEBE";

export interface Servicio {
  fila: number;
  fecha: string | null; // aaaa-mm-dd
  no: number | null;
  cliente: string;
  recogida: string;
  entrega: string;
  /** Columna F: valor del parqueadero (0 si dice "NO"). */
  parqueadero: number;
  efectivo: number;
  transferencia: number;
  debe: number;
  /** Columna J. 0 si dice "NO" o está vacía. */
  recaudo: number;
  pagoColaborador: number;
  colaborador: string;
  liquidado: string;
  /** Avisos de datos que no se pudieron interpretar en esta fila. */
  problemas: string[];
}

export interface NuevoServicio {
  fecha: string; // aaaa-mm-dd
  cliente: string;
  recogida: string;
  entrega: string;
  /** Valor del parqueadero; 0 = no hubo parqueadero ("NO" en la hoja). */
  parqueadero: number;
  valor: number;
  metodo: MetodoPago;
  recaudo: number;
  pagoColaborador: number | null;
  colaborador: string;
}

export interface FormatoHoja {
  fecha: "serial" | "texto";
  no: "numero" | "texto";
  montos: Record<ColMonto, "numero" | "texto">;
}

export interface Cliente {
  nombre: string;
  recogida: string;
}

export interface OpcionesRepositorio {
  pestanaServicios: string;
  pestanaClientes: string;
  pestanaColaboradores: string;
  colaboradoresIniciales: string[];
  /** Se llama antes de cualquier escritura (p. ej. para bloquear la hoja original). */
  antesDeEscribir?: () => void;
  /** Recordar unos minutos clientes, colaboradores y formato (menos lecturas a Google). */
  memoriaTemporal?: boolean;
}

/** Error de reglas del negocio con mensaje para el usuario. */
export class ErrorNegocio extends Error {}

const vacio = (v: Celda) => v === null || v === undefined || (typeof v === "string" && v.trim() === "");

export class Repositorio {
  /** Memoria temporal: clave -> resultado y hasta cuándo vale. */
  private memoria = new Map<string, { hasta: number; valor: Promise<unknown> }>();

  constructor(
    private grid: GridApi,
    private op: OpcionesRepositorio,
  ) {}

  /**
   * Devuelve lo recordado si sigue vigente; si no, lo calcula y lo recuerda.
   * Sin memoriaTemporal (pruebas, demo) siempre lo calcula.
   */
  private recordar<T>(k: string, ms: number, fn: () => Promise<T>): Promise<T> {
    if (!this.op.memoriaTemporal) return fn();
    const r = this.memoria.get(k);
    if (r && r.hasta > Date.now()) return r.valor as Promise<T>;
    const valor = fn();
    this.memoria.set(k, { hasta: Date.now() + ms, valor });
    valor.catch(() => this.memoria.delete(k));
    return valor;
  }

  /** Olvida lo recordado (todo, o solo las claves dadas). */
  olvidar(...claves: string[]): void {
    if (claves.length === 0) this.memoria.clear();
    else for (const k of claves) this.memoria.delete(k);
  }

  // ---------------- Lectura ----------------

  private async filasCrudas(): Promise<Celda[][]> {
    return this.grid.leer(this.op.pestanaServicios, `A${PRIMERA_FILA_DATOS}:O`);
  }

  async leerServicios(): Promise<Servicio[]> {
    const [filas, oLista] = await Promise.all([this.filasCrudas(), this.columnaLiquidadoLista()]);
    const salida: Servicio[] = [];
    filas.forEach((f, i) => {
      if (f.every(vacio)) return;
      const s = interpretarFila(f, PRIMERA_FILA_DATOS + i);
      // Antes de preparar la hoja, lo que haya en O no significa nada.
      if (!oLista) s.liquidado = "";
      salida.push(s);
    });
    return salida;
  }

  /**
   * Servicios pendientes (columna O vacía) de un cliente. Con rango, solo los
   * que tienen fecha dentro de él (inclusive); sin rango, todos los pendientes.
   */
  async pendientesDeCliente(cliente: string, desde?: string, hasta?: string): Promise<Servicio[]> {
    if (!(await this.columnaLiquidadoLista())) {
      throw new ErrorNegocio('Primero prepara la hoja (Diagnóstico → "Preparar hoja").');
    }
    const k = clave(cliente);
    return (await this.leerServicios()).filter((s) => {
      if (s.liquidado || clave(s.cliente) !== k) return false;
      if (!desde && !hasta) return true;
      if (!s.fecha) return false;
      return (!desde || s.fecha >= desde) && (!hasta || s.fecha <= hasta);
    });
  }

  /** Clientes de la pestaña CLIENTES. Se recuerdan 2 minutos; fresco = leer ya. */
  async leerClientes(fresco = false): Promise<Cliente[]> {
    if (fresco) this.olvidar("clientes");
    return this.recordar("clientes", 2 * 60_000, () => this.leerClientesDeHoja());
  }

  private async leerClientesDeHoja(): Promise<Cliente[]> {
    if (!(await this.existePestana(this.op.pestanaClientes))) return [];
    const filas = await this.grid.leer(this.op.pestanaClientes, "A2:B");
    return filas
      .map((f) => ({ nombre: sanear(f[0]), recogida: sanear(f[1]) }))
      .filter((c) => c.nombre);
  }

  /**
   * Agrega un cliente a CLIENTES. Si ya existe uno con el mismo nombre
   * (sin importar mayúsculas, tildes ni espacios), devuelve ese y no duplica.
   */
  async agregarCliente(nombre: string, recogida: string): Promise<Cliente & { creado: boolean }> {
    this.op.antesDeEscribir?.();
    if (!(await this.existePestana(this.op.pestanaClientes))) {
      throw new ErrorNegocio('No existe la pestaña CLIENTES. Usa "Preparar hoja" en Diagnóstico.');
    }
    const limpio = nombrePropio(sanear(nombre, 80));
    if (clave(limpio).length < 2) throw new ErrorNegocio("El nombre del cliente no es válido.");
    const existente = (await this.leerClientes(true)).find((c) => clave(c.nombre) === clave(limpio));
    if (existente) return { ...existente, creado: false };
    const c = { nombre: limpio, recogida: sanear(recogida) };
    await this.grid.agregarFila(this.op.pestanaClientes, [c.nombre, c.recogida]);
    this.olvidar("clientes");
    return { ...c, creado: true };
  }

  /** Colaboradores de la pestaña COLABORADORES. Se recuerdan 2 minutos; fresco = leer ya. */
  async leerColaboradores(fresco = false): Promise<string[]> {
    if (fresco) this.olvidar("colaboradores");
    return this.recordar("colaboradores", 2 * 60_000, () => this.leerColaboradoresDeHoja());
  }

  private async leerColaboradoresDeHoja(): Promise<string[]> {
    if (!(await this.existePestana(this.op.pestanaColaboradores))) return [...this.op.colaboradoresIniciales];
    const filas = await this.grid.leer(this.op.pestanaColaboradores, "A2:A");
    return filas.map((f) => sanear(f[0]).toUpperCase()).filter(Boolean);
  }

  /**
   * Detecta cómo están guardados los datos existentes (números o texto)
   * mirando las últimas 100 filas, para escribir de forma consistente.
   */
  async detectarFormato(filas?: Celda[][]): Promise<FormatoHoja> {
    // Leer toda la hoja es lo más costoso: el formato se recuerda 10 minutos.
    if (!filas) return this.recordar("formato", 10 * 60_000, async () => this.detectarFormato(await this.filasCrudas()));
    const datos = filas.filter((f) => !f.every(vacio)).slice(-100);

    const mayoria = (col: number, esNumero: (v: Celda) => boolean, ignorar: (v: Celda) => boolean) => {
      let num = 0;
      let txt = 0;
      for (const f of datos) {
        const v = f[col];
        if (vacio(v) || ignorar(v)) continue;
        if (esNumero(v)) num++;
        else txt++;
      }
      return txt > num ? "texto" : "numero";
    };
    const esNum = (v: Celda) => typeof v === "number";
    const esNO = (v: Celda) => typeof v === "string" && ["NO", "SI", "SÍ"].includes(v.trim().toUpperCase());

    const montos = {} as FormatoHoja["montos"];
    for (const c of COLUMNAS_MONTO) montos[c] = mayoria(COL[c], esNum, esNO) as "numero" | "texto";

    const formato: FormatoHoja = {
      fecha: mayoria(COL.A, esNum, () => false) === "numero" ? "serial" : "texto",
      no: mayoria(COL.B, esNum, () => false) as "numero" | "texto",
      montos,
    };
    return formato;
  }

  // ---------------- Escritura ----------------

  /**
   * Agrega un servicio y le asigna el consecutivo.
   *
   * Cómo se evita duplicar el No. si dos personas guardan a la vez:
   * 1) Se agrega la fila con el No. vacío. Google procesa los agregados uno
   *    a la vez, así que cada fila queda en una posición distinta.
   * 2) El No. se calcula por posición: último No. que hay arriba + filas sin
   *    número entre ambas + 1. Dos filas en posiciones distintas nunca
   *    obtienen el mismo número, sin importar quién termine primero.
   */
  async agregarServicio(s: NuevoServicio): Promise<{ fila: number; no: number }> {
    this.op.antesDeEscribir?.();
    const fmt = await this.detectarFormato();
    const monto = (col: ColMonto, n: number) => (fmt.montos[col] === "numero" ? n : miles(n));

    const valor = Math.max(0, Math.round(s.valor));
    const recaudo = Math.max(0, Math.round(s.recaudo));
    const fila: Celda[] = new Array(N_COLUMNAS).fill("");
    fila[COL.A] = fmt.fecha === "serial" ? isoASerial(s.fecha) : isoADmy(s.fecha);
    fila[COL.B] = ""; // se llena después
    fila[COL.C] = nombrePropio(sanear(s.cliente, 80));
    fila[COL.D] = sanear(s.recogida);
    fila[COL.E] = sanear(s.entrega);
    const parqueadero = Math.max(0, Math.round(s.parqueadero));
    fila[COL.F] = parqueadero > 0 ? monto("F", parqueadero) : "NO";
    fila[COL.G] = monto("G", s.metodo === "EFECTIVO" ? valor : 0);
    fila[COL.H] = monto("H", s.metodo === "TRANSFERENCIA" ? valor : 0);
    fila[COL.I] = monto("I", s.metodo === "DEBE" ? valor : 0);
    fila[COL.J] = recaudo > 0 ? monto("J", recaudo) : "NO";
    // K (Préstamo) y N (Pagado al colaborador) se dejan vacías: la app no las usa.
    fila[COL.L] = s.pagoColaborador == null ? "" : monto("L", Math.max(0, Math.round(s.pagoColaborador)));
    fila[COL.M] = sanear(s.colaborador, 60).toUpperCase();
    fila[COL.O] = "";

    const p = this.op.pestanaServicios;
    // Montos guardados como número: se les pone el formato 18.000.
    const colsMiles = COLUMNAS_MONTO.filter((c) => fmt.montos[c] === "numero").map((c) => numeroColumna(c));
    const escribirNo = (n: number) => (fmt.no === "numero" ? n : String(n));

    // La fila va en orden de fecha: después del último servicio con fecha igual o anterior.
    const previas = await this.grid.leer(p, `A${PRIMERA_FILA_DATOS}:B`);
    const posicion = posicionPorFecha(previas, s.fecha);
    let no = siguienteNo(previas);
    fila[COL.B] = escribirNo(no);

    let nFila: number;
    if (posicion === null) {
      nFila = await this.grid.agregarFila(p, fila);
      if (nFila < PRIMERA_FILA_DATOS) throw new Error(`La fila agregada (${nFila}) cae en los encabezados.`);
      // Mismo formato visual que la fila anterior (bordes, fecha...) y montos con punto de miles.
      try {
        if (nFila > PRIMERA_FILA_DATOS) await this.grid.copiarFormatoFila(p, nFila - 1, nFila, N_COLUMNAS, colsMiles);
      } catch {
        /* el formato es cosmético; si falla, el dato ya quedó guardado */
      }
    } else {
      await this.grid.insertarFila(p, posicion, fila, colsMiles);
      nFila = posicion;
    }

    // Si alguien guardó al mismo tiempo y tomó el mismo No., uno de los dos toma el siguiente.
    ({ no, fila: nFila } = await this.asegurarNoUnico(fila, no, nFila, escribirNo));
    return { fila: nFila, no };
  }

  /**
   * Revisa que el No. no esté repetido. Si dos filas nuevas quedaron con el
   * mismo, la que esté más abajo toma el siguiente número libre.
   */
  private async asegurarNoUnico(
    fila: Celda[],
    no: number,
    nFila: number,
    escribirNo: (n: number) => Celda,
  ): Promise<{ no: number; fila: number }> {
    const p = this.op.pestanaServicios;
    const igual = (f: Celda[]) =>
      sanear(f[COL.C]) === sanear(fila[COL.C]) && sanear(f[COL.D]) === sanear(fila[COL.D]) && sanear(f[COL.E]) === sanear(fila[COL.E]);
    for (let intento = 0; intento < 4; intento++) {
      const filas = await this.grid.leer(p, `A${PRIMERA_FILA_DATOS}:E`);
      const conNo = filas.map((f, i) => ({ f, n: PRIMERA_FILA_DATOS + i })).filter((x) => aPesos(x.f[COL.B]) === no);
      const mia = conNo.filter((x) => igual(x.f)).pop();
      if (mia) nFila = mia.n;
      if (conNo.length <= 1 || !mia || conNo[conNo.length - 1].n !== mia.n) return { no, fila: nFila };
      no = siguienteNo(filas);
      await this.grid.escribir(p, [{ rangoA1: `B${nFila}`, valores: [[escribirNo(no)]] }]);
    }
    return { no, fila: nFila };
  }

  /**
   * Escribe la fecha de liquidación en la columna O. Antes vuelve a leer la
   * hoja y verifica que cada fila siga siendo el mismo servicio y siga
   * pendiente (por si alguien ordenó, borró o liquidó filas mientras tanto).
   */
  async marcarLiquidado(
    filas: { fila: number; no: number | null; cliente: string }[],
    fechaIso: string,
  ): Promise<number> {
    this.op.antesDeEscribir?.();
    const actuales = new Map((await this.leerServicios()).map((s) => [s.fila, s]));
    const errores: string[] = [];
    for (const f of filas) {
      const s = actuales.get(f.fila);
      if (!s || s.no !== f.no || clave(s.cliente) !== clave(f.cliente)) {
        errores.push(`fila ${f.fila} (No. ${f.no ?? "?"}) cambió en la hoja`);
      } else if (s.liquidado) {
        errores.push(`fila ${f.fila} (No. ${f.no ?? "?"}) ya estaba liquidada`);
      }
    }
    if (errores.length) {
      throw new Error(
        "No se marcó nada porque la hoja cambió desde que se generó la liquidación: " +
          errores.join("; ") +
          ". Genera la liquidación de nuevo.",
      );
    }
    const fecha = isoADmy(fechaIso);
    await this.grid.escribir(
      this.op.pestanaServicios,
      filas.map((f) => ({ rangoA1: `O${f.fila}`, valores: [[fecha]] })),
    );
    return filas.length;
  }

  // ---------------- Preparación y diagnóstico ----------------

  private async existePestana(titulo: string): Promise<boolean> {
    return (await this.grid.pestanas()).some((p) => p.titulo === titulo);
  }

  /** true si la columna O ya tiene el encabezado "Liquidado" (la hoja fue preparada). */
  async columnaLiquidadoLista(): Promise<boolean> {
    // Una vez preparada la hoja no cambia: el "sí" se recuerda 10 minutos; el "no" nunca.
    const si = await this.recordar("columnaO", 10 * 60_000, () => this.leerColumnaLiquidado());
    if (!si) this.olvidar("columnaO");
    return si;
  }

  private async leerColumnaLiquidado(): Promise<boolean> {
    const enc = await this.grid.leer(this.op.pestanaServicios, "O1:O2");
    return enc.flat().some((v) => typeof v === "string" && clave(v) === clave(ENCABEZADO_LIQUIDADO));
  }

  /**
   * Prepara la hoja. Se puede ejecutar varias veces sin dañar nada:
   * - Columna O "Liquidado": la PRIMERA vez se borran los valores que tenga
   *   (eran datos erróneos) y se pone el encabezado.
   * - Si se da fechaCorte, los servicios con fecha ANTERIOR a ella y columna O
   *   vacía se marcan "HISTÓRICO" (ya cobrados, no entran en liquidaciones).
   * - Pestaña CLIENTES, prellenada con los clientes existentes y su recogida más frecuente.
   * - Pestaña COLABORADORES, con la lista inicial más los que aparecen en la columna M.
   */
  async prepararHoja(opciones: { fechaCorte?: string } = {}): Promise<string[]> {
    this.op.antesDeEscribir?.();
    const acciones: string[] = [];
    const p = this.op.pestanaServicios;
    if (!(await this.existePestana(p))) throw new Error(`No existe la pestaña "${p}".`);

    this.olvidar();
    const primeraVez = !(await this.columnaLiquidadoLista());
    const crudas = await this.filasCrudas();

    if (primeraVez) {
      // El encabezado va en la fila (1 o 2) donde están los títulos de las demás columnas.
      const enc = await this.grid.leer(p, "A1:N2");
      const filaTitulos = (enc[1] ?? []).filter((v) => !vacio(v)).length >= (enc[0] ?? []).filter((v) => !vacio(v)).length ? 2 : 1;
      await this.grid.escribir(p, [
        { rangoA1: "O1", valores: [[filaTitulos === 1 ? ENCABEZADO_LIQUIDADO : ""], [filaTitulos === 2 ? ENCABEZADO_LIQUIDADO : ""]] },
      ]);
      acciones.push(`Se puso el encabezado "${ENCABEZADO_LIQUIDADO}" en la columna O (fila ${filaTitulos}).`);
    }

    // Columna O de los datos: limpiar (primera vez) y marcar histórico.
    let borrados = 0;
    let historicos = 0;
    const columnaO: Celda[][] = crudas.map((f) => {
      const actual = f[COL.O];
      let nuevo: Celda = actual ?? "";
      if (primeraVez && !vacio(actual)) {
        nuevo = "";
        borrados++;
      }
      const fecha = aIso(f[COL.A]);
      if (opciones.fechaCorte && vacio(nuevo) && !f.every(vacio) && fecha && fecha < opciones.fechaCorte) {
        nuevo = HISTORICO;
        historicos++;
      }
      return [nuevo];
    });
    if (borrados || historicos) {
      await this.grid.escribir(p, [{ rangoA1: `O${PRIMERA_FILA_DATOS}`, valores: columnaO }]);
    }
    if (primeraVez) acciones.push(`Se borraron ${borrados} valores erróneos que había en la columna O.`);
    if (opciones.fechaCorte) {
      acciones.push(
        `Se marcaron ${historicos} servicios anteriores al ${isoADmy(opciones.fechaCorte)} como "${HISTORICO}" (no entran en liquidaciones).`,
      );
    }

    const servicios = await this.leerServicios();

    if (!(await this.existePestana(this.op.pestanaClientes))) {
      const porCliente = new Map<string, { nombre: string; recogidas: Map<string, number> }>();
      for (const s of servicios) {
        if (!s.cliente) continue;
        const k = clave(s.cliente);
        const c = porCliente.get(k) ?? { nombre: s.cliente.toUpperCase(), recogidas: new Map() };
        if (s.recogida) c.recogidas.set(s.recogida, (c.recogidas.get(s.recogida) ?? 0) + 1);
        porCliente.set(k, c);
      }
      const filas = [...porCliente.values()]
        .map((c) => [c.nombre, [...c.recogidas.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? ""])
        .sort((a, b) => a[0].localeCompare(b[0], "es"));
      await this.grid.crearPestana(this.op.pestanaClientes);
      await this.grid.escribir(this.op.pestanaClientes, [
        { rangoA1: "A1", valores: [["Cliente", "Dirección de recogida habitual"], ...filas] },
      ]);
      acciones.push(
        `Se creó la pestaña ${this.op.pestanaClientes} con ${filas.length} clientes ` +
          "(recogida habitual = la más frecuente en el historial; revísala).",
      );
    } else {
      acciones.push(`La pestaña ${this.op.pestanaClientes} ya existía; no se modificó.`);
    }

    if (!(await this.existePestana(this.op.pestanaColaboradores))) {
      const nombres = new Set(this.op.colaboradoresIniciales);
      for (const s of servicios) if (s.colaborador) nombres.add(s.colaborador.toUpperCase());
      await this.grid.crearPestana(this.op.pestanaColaboradores);
      await this.grid.escribir(this.op.pestanaColaboradores, [
        { rangoA1: "A1", valores: [["Colaborador"], ...[...nombres].map((n) => [n])] },
      ]);
      acciones.push(`Se creó la pestaña ${this.op.pestanaColaboradores} con: ${[...nombres].join(", ")}.`);
    } else {
      acciones.push(`La pestaña ${this.op.pestanaColaboradores} ya existía; no se modificó.`);
    }

    this.olvidar();
    return acciones;
  }

  /** Resumen técnico de la hoja. No devuelve datos de clientes. */
  async diagnostico() {
    const titulo = await this.grid.tituloDocumento();
    const pestanas = (await this.grid.pestanas()).map((p) => p.titulo);
    const p = this.op.pestanaServicios;
    const avisos: string[] = [];
    if (!pestanas.includes(p)) {
      return { titulo, pestanas, avisos: [`No existe la pestaña "${p}".`] };
    }

    const encabezados = await this.grid.leer(p, "A1:O2");
    const crudas = await this.filasCrudas();
    const formato = await this.detectarFormato(crudas);
    const servicios = await this.leerServicios();

    // Filas vacías en medio de los datos: Sheets podría agregar ahí.
    const vacias = crudas
      .map((f, i) => (f.every(vacio) ? PRIMERA_FILA_DATOS + i : 0))
      .filter((n) => n > 0);
    if (vacias.length) avisos.push(`Hay ${vacias.length} filas vacías entre los datos (p. ej. fila ${vacias[0]}).`);

    const conProblemas = servicios.filter((s) => s.problemas.length);
    if (conProblemas.length) {
      avisos.push(
        `${conProblemas.length} filas tienen datos que no se pudieron interpretar. Ejemplos: ` +
          conProblemas
            .slice(0, 5)
            .map((s) => `fila ${s.fila}: ${s.problemas.join(", ")}`)
            .join(" | "),
      );
    }
    if (!(await this.columnaLiquidadoLista())) avisos.push('Falta preparar la columna O "Liquidado" (usa "Preparar hoja").');
    if (!pestanas.includes(this.op.pestanaClientes)) avisos.push(`Falta la pestaña ${this.op.pestanaClientes}.`);
    if (!pestanas.includes(this.op.pestanaColaboradores))
      avisos.push(`Falta la pestaña ${this.op.pestanaColaboradores}.`);

    const numeros = servicios.map((s) => s.no).filter((n): n is number => n !== null);
    const oLista = await this.columnaLiquidadoLista();
    const valoresEnO = oLista ? 0 : crudas.filter((f) => !vacio(f[COL.O])).length;

    return {
      titulo,
      pestanas,
      encabezados: encabezados.map((f) => f.map((v) => String(v ?? ""))),
      filasConDatos: servicios.length,
      ultimaFila: servicios.at(-1)?.fila ?? null,
      ultimoNo: numeros.length ? Math.max(...numeros) : null,
      pendientesDeLiquidar: servicios.filter((s) => !s.liquidado).length,
      columnaOLista: oLista,
      valoresErroneosEnO: valoresEnO,
      formato,
      avisos,
    };
  }
}

/** Convierte una fila cruda de la hoja en un Servicio. */
export function interpretarFila(f: Celda[], fila: number): Servicio {
  const problemas: string[] = [];
  const txt = (i: number) => sanear(f[i], 500);
  const pesos = (i: number, nombre: string) => {
    const n = aPesos(f[i]);
    if (n === null) {
      problemas.push(`${nombre} "${String(f[i])}" no es un valor`);
      return 0;
    }
    return n;
  };
  const fecha = aIso(f[COL.A]);
  if (!fecha) problemas.push(`fecha "${String(f[COL.A] ?? "")}" no válida`);
  const noCrudo = f[COL.B];
  const no = vacio(noCrudo) ? null : aPesos(noCrudo);

  const s: Servicio = {
    fila,
    fecha,
    no: no && no > 0 ? no : null,
    cliente: txt(COL.C),
    recogida: txt(COL.D),
    entrega: txt(COL.E),
    parqueadero: /^S[IÍ]$/i.test(txt(COL.F)) ? 0 : pesos(COL.F, "Parqueadero"),
    efectivo: pesos(COL.G, "Efectivo"),
    transferencia: pesos(COL.H, "Transferencia"),
    debe: pesos(COL.I, "Debe"),
    recaudo: pesos(COL.J, "Pago en favor del cliente"),
    pagoColaborador: pesos(COL.L, "Pago al colaborador"),
    colaborador: txt(COL.M),
    liquidado: vacio(f[COL.O]) ? "" : String(f[COL.O]),
    problemas,
  };
  if ([s.efectivo, s.transferencia, s.debe].filter((v) => v > 0).length > 1) {
    problemas.push("tiene valor en más de una columna de pago (G/H/I)");
  }
  return s;
}


/** Siguiente No.: el mayor de la columna B más 1. */
export function siguienteNo(filas: Celda[][]): number {
  let max = 0;
  for (const f of filas) {
    const n = vacio(f[COL.B]) ? null : aPesos(f[COL.B]);
    if (n !== null && n > max) max = n;
  }
  return max + 1;
}

/**
 * Fila donde va un servicio para que la hoja quede en orden de fecha:
 * justo después del último servicio con fecha igual o anterior.
 * null = al final (lo normal: la fecha es la más reciente).
 */
export function posicionPorFecha(filas: Celda[][], fecha: string): number | null {
  let hayPosteriores = false;
  for (let i = filas.length - 1; i >= 0; i--) {
    const f = aIso(filas[i]?.[COL.A] ?? null);
    if (!f) continue;
    if (f <= fecha) return hayPosteriores ? PRIMERA_FILA_DATOS + i + 1 : null;
    hayPosteriores = true;
  }
  return hayPosteriores ? PRIMERA_FILA_DATOS : null;
}
