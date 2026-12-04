"use client";

import { useEffect, useState } from "react";
import { buscarParecido } from "@/lib/similitud";

type Cliente = { nombre: string; recogida: string };
type Catalogos = { clientes: Cliente[]; colaboradores: string[]; hoy: string; iaConfigurada: boolean };
type Metodo = "EFECTIVO" | "TRANSFERENCIA" | "DEBE";

type Mensaje = { id: string; cliente: string; colaborador: string; texto: string };

type Borrador = {
  id: number;
  grupo: string;
  fecha: string;
  cliente: string;
  recogida: string;
  entrega: string;
  /** Valor del parqueadero (columna F). 0 = no hubo; null = falta escribirlo. */
  parqueadero: number | null;
  valor: number | null;
  metodo: Metodo;
  recaudo: number | null;
  pagoColaborador: number | null;
  colaborador: string;
  estado: "editando" | "guardando" | "guardado" | "error";
  no?: number;
  error?: string;
};

/** Cliente detectado en un mensaje que no está en CLIENTES. */
type Sugerencia = { grupo: string; nombre: string; recogida: string; ids: number[]; parecidos: string[] };

type EnvioIA = {
  cliente: string | null;
  fecha: string | null;
  parqueadero: number | null;
  entrega: string | null;
  recogida: string | null;
  recaudo: number | null;
  envio: number | null;
};
type ResultadoIA = { id: string; negocio: string | null; envios: EnvioIA[]; fuente: string; avisos: string[] };

let siguienteId = 1;
const nuevoMensaje = (cliente = "", colaborador = ""): Mensaje => ({
  id: String(siguienteId++),
  cliente,
  colaborador,
  texto: "",
});

const miles = (n: number) => n.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".");
const clave = (s: string) =>
  s
    .normalize("NFD")
    .split("")
    .filter((c) => c.charCodeAt(0) < 128) // quita tildes
    .join("")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");

/** Campo de pesos: se escribe 12000 o 12.000 y se muestra 12.000. Vacío = null. */
function CampoPesos(props: { valor: number | null; onChange: (n: number | null) => void; requerido?: boolean }) {
  return (
    <input
      type="text"
      inputMode="numeric"
      className={props.requerido && props.valor === null ? "falta" : ""}
      value={props.valor === null ? "" : miles(props.valor)}
      placeholder="$"
      onChange={(e) => {
        const d = e.target.value.replace(/\D/g, "").slice(0, 9);
        props.onChange(d === "" ? null : parseInt(d, 10));
      }}
    />
  );
}

/** Mini formulario para crear un cliente en la pestaña CLIENTES. */
function FormClienteNuevo(props: {
  clientes: Cliente[];
  nombreInicial: string;
  recogidaInicial: string;
  texto: string;
  onCreado: (c: Cliente) => void;
  onCancelar: () => void;
}) {
  const [nombre, setNombre] = useState(props.nombreInicial);
  const [recogida, setRecogida] = useState(props.recogidaInicial);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState("");
  const parecidos = buscarParecido(props.clientes, nombre).parecidos.map((c) => c.nombre);

  async function crear() {
    setGuardando(true);
    setError("");
    try {
      const r = await fetch("/api/clientes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nombre, recogida }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error);
      props.onCreado({ nombre: j.nombre, recogida: j.recogida });
    } catch (e) {
      setError((e as Error).message || "No se pudo crear el cliente.");
    } finally {
      setGuardando(false);
    }
  }

  return (
    <div className="cliente-nuevo">
      <p>{props.texto}</p>
      <div className="rejilla">
        <label>
          Nombre del cliente
          <input value={nombre} onChange={(e) => setNombre(e.target.value)} />
        </label>
        <label>
          Recogida habitual
          <input value={recogida} placeholder="Cr 70 No 45-10 Laureles Medellín" onChange={(e) => setRecogida(e.target.value)} />
        </label>
      </div>
      {parecidos.length > 0 && (
        <div className="aviso">
          Ya existe un cliente parecido: <b>{parecidos.join(", ")}</b>. Revisa que no sea el mismo antes de crearlo.
        </div>
      )}
      {error && <div className="error">{error}</div>}
      <div className="acciones">
        <button onClick={crear} disabled={guardando || nombre.trim().length < 2}>
          {guardando ? "Creando…" : "Crear cliente y usarlo"}
        </button>
        <button className="secundario" onClick={props.onCancelar}>Cancelar</button>
      </div>
    </div>
  );
}

export default function NuevoServicio() {
  const [cat, setCat] = useState<Catalogos | null>(null);
  const [error, setError] = useState("");
  const [mensajes, setMensajes] = useState<Mensaje[]>([nuevoMensaje()]);
  const [creandoClienteEn, setCreandoClienteEn] = useState<string | null>(null);
  const [leyendo, setLeyendo] = useState(false);
  const [avisos, setAvisos] = useState<string[]>([]);
  const [consumo, setConsumo] = useState<{ entrada: number; salida: number } | null>(null);
  const [sugerencias, setSugerencias] = useState<Sugerencia[]>([]);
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

  function agregarClienteAlCatalogo(c: Cliente) {
    setCat((x) => (x && !x.clientes.some((y) => y.nombre === c.nombre) ? { ...x, clientes: [...x.clientes, c] } : x));
  }

  function cambiarMensaje(id: string, cambios: Partial<Mensaje>) {
    setMensajes((l) => l.map((m) => (m.id === id ? { ...m, ...cambios } : m)));
  }

  function nuevoBorrador(grupo: string, parcial: Partial<Borrador> = {}): Borrador {
    return {
      id: siguienteId++,
      grupo,
      fecha: cat?.hoy ?? "",
      cliente: "",
      recogida: "",
      entrega: "",
      parqueadero: 0,
      valor: null,
      metodo: "DEBE",
      recaudo: null,
      pagoColaborador: null,
      colaborador: "",
      estado: "editando",
      ...parcial,
    };
  }

  const conTexto = mensajes.filter((m) => m.texto.trim());

  async function leerMensajes() {
    if (!cat) return;
    setError("");
    setAvisos([]);
    setLeyendo(true);
    try {
      const r = await fetch("/api/extraer", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mensajes: conTexto.map((m) => ({ id: m.id, texto: m.texto })) }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error);
      setConsumo(j.consumo);

      const nuevos: Borrador[] = [];
      const sugs: Sugerencia[] = [];
      const av: string[] = [...(j.avisos ?? [])];
      (j.mensajes as ResultadoIA[]).forEach((res) => {
        const m = conTexto.find((x) => x.id === res.id);
        if (!m) return;
        const n = mensajes.indexOf(m) + 1;
        const grupo = `Mensaje ${n}`;
        res.avisos.forEach((a) => av.push(`${grupo}: ${a}`));

        // Cliente del mensaje: el elegido en pantalla, o el negocio detectado.
        const delMensaje = m.cliente || buscarParecido(cat.clientes, res.negocio).cliente?.nombre || "";
        if (!m.cliente && delMensaje) av.push(`${grupo}: se detectó el cliente ${delMensaje}.`);

        res.envios.forEach((e, k) => {
          // Cada envío puede traer su propio cliente ("Cliente X ...").
          const nombreLeido = m.cliente ? null : e.cliente ?? (delMensaje ? null : res.negocio);
          const coincidencia = buscarParecido(cat.clientes, nombreLeido);
          const existente = coincidencia.cliente;
          const cliente = m.cliente || existente?.nombre || (e.cliente ? "" : delMensaje);
          const b = nuevoBorrador(grupo, {
            cliente,
            colaborador: m.colaborador,
            // Sin fecha en el mensaje no se inventa: queda vacía para escribirla.
            fecha: e.fecha ?? "",
            parqueadero: e.parqueadero,
            recogida: e.recogida ?? recogidaHabitual(cliente),
            entrega: e.entrega ?? "",
            recaudo: e.recaudo,
            valor: e.envio,
          });
          nuevos.push(b);
          if (existente && nombreLeido && !coincidencia.exacto) {
            av.push(`${grupo}, envío ${k + 1}: se usó el cliente ${existente.nombre} (en el mensaje dice «${nombreLeido.trim()}»).`);
          }
          if (!cliente && nombreLeido) {
            const s = sugs.find((x) => x.grupo === grupo && clave(x.nombre) === clave(nombreLeido));
            if (s) s.ids.push(b.id);
            else
              sugs.push({
                grupo,
                nombre: nombreLeido.trim().toUpperCase(),
                recogida: e.recogida ?? "",
                ids: [b.id],
                parecidos: coincidencia.parecidos.map((c) => c.nombre),
              });
          }
          if (!cliente && !nombreLeido) av.push(`${grupo}, envío ${k + 1}: elige el cliente.`);
          if (!e.fecha) av.push(`${grupo}, envío ${k + 1}: el mensaje no dice la fecha; escríbela.`);
        });
      });
      setAvisos(av);
      setSugerencias((s) => [...s, ...sugs]);
      setBorradores((b) => [...b.filter((x) => x.estado !== "guardado"), ...nuevos]);
      // Los mensajes se borran de la pantalla: no hace falta conservarlos.
      setMensajes([nuevoMensaje()]);
    } catch (e) {
      setError((e as Error).message || "No se pudieron leer los mensajes.");
    } finally {
      setLeyendo(false);
    }
  }

  function usarClienteNuevo(s: Sugerencia, c: Cliente) {
    agregarClienteAlCatalogo(c);
    setBorradores((l) =>
      l.map((b) =>
        s.ids.includes(b.id) && !b.cliente ? { ...b, cliente: c.nombre, recogida: b.recogida || c.recogida } : b,
      ),
    );
    setSugerencias((l) => l.filter((x) => x !== s));
  }

  function cambiar(id: number, cambios: Partial<Borrador>) {
    setBorradores((lista) =>
      lista.map((b) => (b.id === id ? { ...b, ...cambios, estado: b.estado === "error" ? "editando" : b.estado } : b)),
    );
  }

  function faltantes(b: Borrador): string[] {
    const f: string[] = [];
    if (!b.fecha) f.push("Fecha");
    if (!b.cliente) f.push("Cliente");
    if (!b.recogida.trim()) f.push("Recogida");
    if (!b.entrega.trim()) f.push("Entrega");
    if (!b.valor) f.push("Valor del envío");
    if (b.parqueadero === null) f.push("Parqueadero (0 si no hay)");
    if (b.recaudo === null) f.push("Recaudo (0 si no hay)");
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
    // Uno por uno y en orden de fecha, para que los No. queden consecutivos.
    // Si uno tiene datos incompletos se salta y se sigue con los demás.
    const porGuardar = borradores
      .filter((x) => x.estado === "editando" || x.estado === "error")
      .map((b, i) => ({ b, i }))
      .sort((x, y) => (x.b.fecha || "9999").localeCompare(y.b.fecha || "9999") || x.i - y.i)
      .map((x) => x.b);
    for (const b of porGuardar) {
      await guardar(b);
    }
  }

  const pendientes = borradores.filter((b) => b.estado !== "guardado");
  const grupos = [...new Set(borradores.map((b) => b.grupo))];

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

      {mensajes.map((m, i) => (
        <div key={m.id} className="tarjeta">
          <div className="titulo-envio">
            <strong>Mensaje {i + 1}</strong>
            {mensajes.length > 1 && (
              <button className="secundario chico" onClick={() => setMensajes((l) => l.filter((x) => x.id !== m.id))}>
                Quitar
              </button>
            )}
          </div>
          <div className="rejilla">
            <label>
              Cliente
              <select value={m.cliente} onChange={(e) => cambiarMensaje(m.id, { cliente: e.target.value })}>
                <option value="">Detectar del mensaje</option>
                {cat.clientes.map((c) => (
                  <option key={c.nombre} value={c.nombre}>{c.nombre}</option>
                ))}
              </select>
              <button className="enlace" type="button" onClick={() => setCreandoClienteEn(m.id)}>
                + Cliente nuevo
              </button>
            </label>
            <label>
              Colaborador
              <select value={m.colaborador} onChange={(e) => cambiarMensaje(m.id, { colaborador: e.target.value })}>
                <option value="">Sin asignar (opcional)</option>
                {cat.colaboradores.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </label>
          </div>
          {creandoClienteEn === m.id && (
            <FormClienteNuevo
              clientes={cat.clientes}
              nombreInicial=""
              recogidaInicial=""
              texto="Se agregará a la pestaña CLIENTES."
              onCancelar={() => setCreandoClienteEn(null)}
              onCreado={(c) => {
                agregarClienteAlCatalogo(c);
                cambiarMensaje(m.id, { cliente: c.nombre });
                setCreandoClienteEn(null);
              }}
            />
          )}
          <textarea
            rows={5}
            value={m.texto}
            onChange={(e) => cambiarMensaje(m.id, { texto: e.target.value })}
            placeholder="Pega aquí el mensaje de WhatsApp. Puede traer varios envíos."
          />
          <button
            className="secundario chico"
            style={{ marginTop: "0.5rem" }}
            onClick={() =>
              setBorradores((b) => [
                ...b.filter((x) => x.estado !== "guardado"),
                nuevoBorrador(`Manual`, { cliente: m.cliente, colaborador: m.colaborador, recogida: recogidaHabitual(m.cliente) }),
              ])
            }
          >
            Crear servicio manualmente
          </button>
        </div>
      ))}

      <div className="acciones" style={{ marginBottom: "1rem" }}>
        <button
          className="secundario"
          disabled={mensajes.length >= 10}
          onClick={() => setMensajes((l) => [...l, nuevoMensaje()])}
        >
          + Agregar otro mensaje
        </button>
        <button disabled={conTexto.length === 0 || leyendo} onClick={leerMensajes}>
          {leyendo
            ? "Leyendo…"
            : conTexto.length > 1
              ? `Leer los ${conTexto.length} mensajes`
              : "Leer mensaje"}
        </button>
      </div>
      <p className="suave">
        Todos los mensajes se leen en una sola consulta. Cédulas, celulares y correos se quitan antes y no se guardan.
        {!cat.iaConfigurada && " La IA no está configurada: solo se leerán los valores."}
      </p>

      {avisos.length > 0 && (
        <div className="aviso">
          <ul>{avisos.map((a, i) => <li key={i}>{a}</li>)}</ul>
          {consumo && (
            <p className="suave">Consumo de esta lectura: {consumo.entrada + consumo.salida} tokens.</p>
          )}
        </div>
      )}
      {avisos.length === 0 && consumo && (
        <p className="suave">Consumo de esta lectura: {consumo.entrada + consumo.salida} tokens.</p>
      )}

      {sugerencias.map((s) => (
        <div key={s.grupo + s.nombre + s.ids[0]} className="tarjeta">
          {s.parecidos.length > 0 && (
            <div className="acciones" style={{ marginBottom: "0.5rem" }}>
              <span>¿Es uno de estos?</span>
              {s.parecidos.map((p) => (
                <button
                  key={p}
                  className="secundario chico"
                  onClick={() => usarClienteNuevo(s, cat.clientes.find((c) => c.nombre === p)!)}
                >
                  Usar {p}
                </button>
              ))}
            </div>
          )}
          <FormClienteNuevo
            clientes={cat.clientes}
            nombreInicial={s.nombre}
            recogidaInicial={s.recogida}
            texto={`${s.grupo}: ${s.ids.length > 1 ? `${s.ids.length} envíos parecen` : "un envío parece"} ser de «${s.nombre}», que no está en CLIENTES.`}
            onCancelar={() => setSugerencias((l) => l.filter((x) => x !== s))}
            onCreado={(c) => usarClienteNuevo(s, c)}
          />
        </div>
      ))}

      {borradores.length > 0 && <h2>Revisión</h2>}
      {grupos.map((g) => (
        <section key={g}>
          <h3 className="grupo">{g}</h3>
          {borradores
            .filter((b) => b.grupo === g)
            .map((b, i) => {
              const guardado = b.estado === "guardado";
              const bloqueado = guardado || b.estado === "guardando";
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
                          className={!b.cliente ? "falta" : ""}
                          value={b.cliente}
                          onChange={(e) =>
                            cambiar(b.id, { cliente: e.target.value, recogida: recogidaHabitual(e.target.value) })
                          }
                        >
                          <option value="">Elegir…</option>
                          {cat.clientes.map((c) => (
                            <option key={c.nombre} value={c.nombre}>{c.nombre}</option>
                          ))}
                        </select>
                      </label>
                      <label className="ancho">
                        Recogida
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
                        <CampoPesos requerido valor={b.parqueadero} onChange={(n) => cambiar(b.id, { parqueadero: n })} />
                        <small>0 si no hay. Se escribe en la columna F.</small>
                      </label>
                      <label>
                        Valor del envío
                        <CampoPesos requerido valor={b.valor} onChange={(n) => cambiar(b.id, { valor: n })} />
                        <small>Sin el parqueadero.</small>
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
                        <select
                          value={b.colaborador}
                          onChange={(e) => cambiar(b.id, { colaborador: e.target.value })}
                        >
                          <option value="">Sin asignar</option>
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
        </section>
      ))}
      {pendientes.length > 1 && (
        <button onClick={guardarTodos}>Guardar los {pendientes.length} servicios</button>
      )}
    </>
  );
}
