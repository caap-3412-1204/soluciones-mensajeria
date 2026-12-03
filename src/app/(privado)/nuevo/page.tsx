"use client";

import { useEffect, useState } from "react";

type Cliente = { nombre: string; recogida: string };
type Catalogos = { clientes: Cliente[]; colaboradores: string[]; hoy: string; iaConfigurada: boolean };
type Metodo = "EFECTIVO" | "TRANSFERENCIA" | "DEBE";

type Borrador = {
  id: number;
  fecha: string;
  cliente: string;
  recogida: string;
  entrega: string;
  parqueadero: "SI" | "NO";
  valor: number | null;
  metodo: Metodo;
  recaudo: number | null;
  pagoColaborador: number | null;
  colaborador: string;
  estado: "editando" | "guardando" | "guardado" | "error";
  no?: number;
  error?: string;
};

let siguienteId = 1;

const miles = (n: number) => n.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".");

/** Campo de pesos: se escribe 12000 o 12.000 y se muestra 12.000. Vacío = null. */
function CampoPesos(props: {
  valor: number | null;
  onChange: (n: number | null) => void;
  requerido?: boolean;
  deshabilitado?: boolean;
}) {
  return (
    <input
      type="text"
      inputMode="numeric"
      className={props.requerido && props.valor === null ? "falta" : ""}
      value={props.valor === null ? "" : miles(props.valor)}
      disabled={props.deshabilitado}
      placeholder="$"
      onChange={(e) => {
        const d = e.target.value.replace(/\D/g, "").slice(0, 9);
        props.onChange(d === "" ? null : parseInt(d, 10));
      }}
    />
  );
}

export default function NuevoServicio() {
  const [cat, setCat] = useState<Catalogos | null>(null);
  const [error, setError] = useState("");
  const [cliente, setCliente] = useState("");
  const [colaborador, setColaborador] = useState("");
  const [mensaje, setMensaje] = useState("");
  const [leyendo, setLeyendo] = useState(false);
  const [avisos, setAvisos] = useState<string[]>([]);
  const [borradores, setBorradores] = useState<Borrador[]>([]);

  useEffect(() => {
    fetch("/api/catalogos", { cache: "no-store" })
      .then(async (r) => {
        const j = await r.json();
        if (!r.ok) throw new Error(j.error);
        setCat(j);
      })
      .catch((e) => setError(e.message || "No se pudieron cargar los clientes."));
  }, []);

  const recogidaHabitual = (nombre: string) => cat?.clientes.find((c) => c.nombre === nombre)?.recogida ?? "";

  function nuevoBorrador(parcial: Partial<Borrador> = {}): Borrador {
    return {
      id: siguienteId++,
      fecha: cat?.hoy ?? "",
      cliente,
      recogida: recogidaHabitual(cliente),
      entrega: "",
      parqueadero: "NO",
      valor: null,
      metodo: "DEBE",
      recaudo: null,
      pagoColaborador: null,
      colaborador,
      estado: "editando",
      ...parcial,
    };
  }

  async function leerMensaje() {
    setError("");
    setAvisos([]);
    setLeyendo(true);
    try {
      const r = await fetch("/api/extraer", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mensaje }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error);
      setAvisos(j.avisos ?? []);
      const nuevos = (j.envios as { entrega: string | null; recaudo: number | null; envio: number | null }[]).map(
        (e) => nuevoBorrador({ entrega: e.entrega ?? "", recaudo: e.recaudo, valor: e.envio }),
      );
      setBorradores((b) => [...b.filter((x) => x.estado !== "guardado"), ...nuevos]);
      // El mensaje se borra de la pantalla: no hace falta conservarlo.
      setMensaje("");
    } catch (e) {
      setError((e as Error).message || "No se pudo leer el mensaje.");
    } finally {
      setLeyendo(false);
    }
  }

  function cambiar(id: number, cambios: Partial<Borrador>) {
    setBorradores((lista) => lista.map((b) => (b.id === id ? { ...b, ...cambios, estado: b.estado === "error" ? "editando" : b.estado } : b)));
  }

  function faltantes(b: Borrador): string[] {
    const f: string[] = [];
    if (!b.fecha) f.push("Fecha");
    if (!b.cliente) f.push("Cliente");
    if (!b.recogida.trim()) f.push("Recogida");
    if (!b.entrega.trim()) f.push("Entrega");
    if (!b.valor) f.push("Valor del servicio");
    if (b.recaudo === null) f.push("Recaudo (0 si no hay)");
    if (!b.colaborador) f.push("Colaborador");
    return f;
  }

  async function guardar(b: Borrador): Promise<boolean> {
    const f = faltantes(b);
    if (f.length) {
      setBorradores((l) => l.map((x) => (x.id === b.id ? { ...x, estado: "error", error: `Falta: ${f.join(", ")}` } : x)));
      return false;
    }
    setBorradores((l) => l.map((x) => (x.id === b.id ? { ...x, estado: "guardando", error: undefined } : x)));
    try {
      const r = await fetch("/api/servicios", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fecha: b.fecha,
          cliente: b.cliente,
          recogida: b.recogida,
          entrega: b.entrega,
          parqueadero: b.parqueadero,
          valor: b.valor,
          metodo: b.metodo,
          recaudo: b.recaudo,
          pagoColaborador: b.pagoColaborador,
          colaborador: b.colaborador,
        }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error);
      setBorradores((l) => l.map((x) => (x.id === b.id ? { ...x, estado: "guardado", no: j.no } : x)));
      return true;
    } catch (e) {
      setBorradores((l) =>
        l.map((x) => (x.id === b.id ? { ...x, estado: "error", error: (e as Error).message || "No se pudo guardar." } : x)),
      );
      return false;
    }
  }

  async function guardarTodos() {
    // Uno por uno, en orden, para que los No. queden consecutivos.
    for (const b of borradores.filter((x) => x.estado === "editando" || x.estado === "error")) {
      if (!(await guardar(b))) break;
    }
  }

  const pendientes = borradores.filter((b) => b.estado !== "guardado");

  if (!cat) {
    return (
      <>
        <h1>Nuevo servicio</h1>
        {error ? <div className="error">{error}</div> : <p>Cargando…</p>}
      </>
    );
  }

  return (
    <>
      <h1>Nuevo servicio</h1>
      {error && <div className="error">{error}</div>}
      {cat.clientes.length === 0 && (
        <div className="aviso">No hay clientes. Crea la pestaña CLIENTES con &quot;Preparar hoja&quot; en Diagnóstico.</div>
      )}

      <div className="tarjeta">
        <h2>1. Cliente y colaborador</h2>
        <div className="rejilla">
          <label>
            Cliente
            <select value={cliente} onChange={(e) => setCliente(e.target.value)}>
              <option value="">Elegir…</option>
              {cat.clientes.map((c) => (
                <option key={c.nombre} value={c.nombre}>{c.nombre}</option>
              ))}
            </select>
          </label>
          <label>
            Colaborador
            <select value={colaborador} onChange={(e) => setColaborador(e.target.value)}>
              <option value="">Elegir…</option>
              {cat.colaboradores.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </label>
        </div>
        {cliente && (
          <p className="suave">Recogida habitual: {recogidaHabitual(cliente) || "(sin definir en CLIENTES)"}</p>
        )}
      </div>

      <div className="tarjeta">
        <h2>2. Mensaje de WhatsApp</h2>
        <textarea
          rows={7}
          value={mensaje}
          onChange={(e) => setMensaje(e.target.value)}
          placeholder="Pega aquí el mensaje del cliente. Puede traer varios envíos."
        />
        <p className="suave">
          Cédulas, celulares y correos se quitan antes de leer el mensaje y no se guardan.
          {!cat.iaConfigurada && " La IA no está configurada: solo se leerán los valores."}
        </p>
        <div className="acciones">
          <button disabled={!cliente || !colaborador || !mensaje.trim() || leyendo} onClick={leerMensaje}>
            {leyendo ? "Leyendo…" : "Leer mensaje"}
          </button>
          <button
            className="secundario"
            disabled={!cliente || !colaborador}
            onClick={() => setBorradores((b) => [...b.filter((x) => x.estado !== "guardado"), nuevoBorrador()])}
          >
            Crear manualmente
          </button>
        </div>
        {(!cliente || !colaborador) && <p className="suave">Primero elige cliente y colaborador.</p>}
      </div>

      {avisos.length > 0 && (
        <div className="aviso">
          <ul>{avisos.map((a) => <li key={a}>{a}</li>)}</ul>
        </div>
      )}

      {borradores.length > 0 && <h2>3. Revisión</h2>}
      {borradores.map((b, i) => {
        const guardado = b.estado === "guardado";
        const bloqueado = guardado || b.estado === "guardando";
        const habitual = recogidaHabitual(b.cliente);
        return (
          <div key={b.id} className={`tarjeta ${guardado ? "guardado" : ""}`}>
            <div className="titulo-envio">
              <strong>Envío {i + 1}</strong>
              {guardado && <span className="ok-chip">Guardado · No. {b.no}</span>}
              {!bloqueado && (
                <button className="secundario chico" onClick={() => setBorradores((l) => l.filter((x) => x.id !== b.id))}>
                  Quitar
                </button>
              )}
            </div>
            <fieldset disabled={bloqueado}>
              <div className="rejilla">
                <label>
                  Fecha
                  <input type="date" value={b.fecha} onChange={(e) => cambiar(b.id, { fecha: e.target.value })} />
                </label>
                <label>
                  Cliente
                  <select
                    value={b.cliente}
                    onChange={(e) => cambiar(b.id, { cliente: e.target.value, recogida: recogidaHabitual(e.target.value) })}
                  >
                    {cat.clientes.map((c) => (
                      <option key={c.nombre} value={c.nombre}>{c.nombre}</option>
                    ))}
                  </select>
                </label>
                <label className="ancho">
                  Recogida {habitual && b.recogida !== habitual && <span className="etiqueta">distinta a la habitual</span>}
                  <input
                    className={!b.recogida.trim() ? "falta" : ""}
                    value={b.recogida}
                    onChange={(e) => cambiar(b.id, { recogida: e.target.value })}
                  />
                </label>
                <label className="ancho">
                  Entrega
                  <input
                    className={!b.entrega.trim() ? "falta" : ""}
                    value={b.entrega}
                    placeholder="Cr 36 No 65B-39 Int 201 Villa Hermosa Medellín"
                    onChange={(e) => cambiar(b.id, { entrega: e.target.value })}
                  />
                </label>
                <label>
                  Parqueadero
                  <select value={b.parqueadero} onChange={(e) => cambiar(b.id, { parqueadero: e.target.value as "SI" | "NO" })}>
                    <option value="NO">NO</option>
                    <option value="SI">SI</option>
                  </select>
                </label>
                <label>
                  Valor del servicio
                  <CampoPesos requerido valor={b.valor} onChange={(n) => cambiar(b.id, { valor: n })} />
                  <small>Incluye el parqueadero.</small>
                </label>
                <label>
                  Método de pago
                  <select value={b.metodo} onChange={(e) => cambiar(b.id, { metodo: e.target.value as Metodo })}>
                    <option value="DEBE">Debe</option>
                    <option value="EFECTIVO">Efectivo</option>
                    <option value="TRANSFERENCIA">Transferencia</option>
                  </select>
                </label>
                <label>
                  Recaudo (contraentrega)
                  <CampoPesos requerido valor={b.recaudo} onChange={(n) => cambiar(b.id, { recaudo: n })} />
                  <small>0 si no hay que cobrar nada.</small>
                </label>
                <label>
                  Pago al colaborador
                  <CampoPesos valor={b.pagoColaborador} onChange={(n) => cambiar(b.id, { pagoColaborador: n })} />
                </label>
                <label>
                  Colaborador
                  <select value={b.colaborador} onChange={(e) => cambiar(b.id, { colaborador: e.target.value })}>
                    {cat.colaboradores.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </label>
              </div>
            </fieldset>
            {b.error && <div className="error">{b.error}</div>}
            {!guardado && (
              <button onClick={() => guardar(b)} disabled={b.estado === "guardando"}>
                {b.estado === "guardando" ? "Guardando…" : "Guardar este servicio"}
              </button>
            )}
          </div>
        );
      })}
      {pendientes.length > 1 && (
        <button onClick={guardarTodos}>Guardar los {pendientes.length} servicios</button>
      )}
    </>
  );
}
