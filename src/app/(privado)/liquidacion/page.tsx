"use client";

import { useEffect, useState } from "react";

type Cliente = { nombre: string; recogida: string };
type Fila = { fila: number; no: number | null; cliente: string };
type Resultado = {
  vacio: boolean;
  mensaje?: string;
  texto: string;
  caso: "SIN_RECAUDO" | "DEVOLVER_AL_CLIENTE" | "CLIENTE_DEBE";
  cantidad: number;
  totalDomicilios: number;
  totalParqueaderos: number;
  recaudoTotal: number;
  saldo: number;
  avisos: string[];
  filas: Fila[];
};

const miles = (n: number) => n.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".");

export default function Liquidacion() {
  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [cliente, setCliente] = useState("");
  const [desde, setDesde] = useState("");
  const [hasta, setHasta] = useState("");
  const [res, setRes] = useState<Resultado | null>(null);
  const [error, setError] = useState("");
  const [ok, setOk] = useState("");
  const [cargando, setCargando] = useState(false);
  const [marcando, setMarcando] = useState(false);
  const [copiado, setCopiado] = useState(false);

  useEffect(() => {
    fetch("/api/catalogos", { cache: "no-store" })
      .then(async (r) => {
        const j = await r.json();
        if (!r.ok) throw new Error(j.error);
        setClientes(j.clientes);
      })
      .catch((e) => setError(e.message || "No se pudieron cargar los clientes."));
  }, []);

  async function generar() {
    setError("");
    setOk("");
    setRes(null);
    setCopiado(false);
    setCargando(true);
    try {
      const r = await fetch("/api/liquidacion", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cliente, desde: desde || undefined, hasta: hasta || undefined }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error);
      setRes(j);
    } catch (e) {
      setError((e as Error).message || "No se pudo generar la liquidación.");
    } finally {
      setCargando(false);
    }
  }

  async function copiar() {
    if (!res) return;
    try {
      await navigator.clipboard.writeText(res.texto);
    } catch {
      // Respaldo para navegadores que no permiten el portapapeles
      const t = document.getElementById("texto-liquidacion") as HTMLTextAreaElement | null;
      t?.select();
      document.execCommand("copy");
    }
    setCopiado(true);
    setTimeout(() => setCopiado(false), 2500);
  }

  async function marcar() {
    if (!res) return;
    const texto =
      `Se marcarán como LIQUIDADOS ${res.cantidad} servicios de ${cliente} con la fecha de hoy.\n\n` +
      "Ya no volverán a salir en liquidaciones. ¿Continuar?";
    if (!confirm(texto)) return;
    setMarcando(true);
    setError("");
    try {
      const r = await fetch("/api/liquidacion/marcar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ filas: res.filas }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error);
      setOk(`Se marcaron ${j.marcadas} servicios como liquidados (${j.fecha.split("-").reverse().join("-")}).`);
      setRes(null);
    } catch (e) {
      setError((e as Error).message || "No se pudo marcar.");
    } finally {
      setMarcando(false);
    }
  }

  return (
    <>
      <h1>Liquidación</h1>
      {error && <div className="error">{error}</div>}
      {ok && <div className="ok">{ok}</div>}

      <div className="tarjeta">
        <div className="rejilla">
          <label className="ancho">
            Cliente
            <select value={cliente} onChange={(e) => { setCliente(e.target.value); setRes(null); }}>
              <option value="">Elegir…</option>
              {clientes.map((c) => (
                <option key={c.nombre} value={c.nombre}>{c.nombre}</option>
              ))}
            </select>
          </label>
          <label>
            Desde (opcional)
            <input type="date" value={desde} onChange={(e) => { setDesde(e.target.value); setRes(null); }} />
          </label>
          <label>
            Hasta (opcional)
            <input type="date" value={hasta} onChange={(e) => { setHasta(e.target.value); setRes(null); }} />
          </label>
        </div>
        <p className="suave">Sin fechas se incluyen todos los servicios pendientes del cliente.</p>
        <button onClick={generar} disabled={!cliente || cargando}>
          {cargando ? "Generando…" : "Generar liquidación"}
        </button>
      </div>

      {res?.vacio && <div className="aviso">{res.mensaje}</div>}

      {res && !res.vacio && (
        <>
          {res.avisos.length > 0 && (
            <div className={res.caso === "CLIENTE_DEBE" ? "error" : "aviso"}>
              <strong>Revisar antes de enviar:</strong>
              <ul>{res.avisos.map((a) => <li key={a}>{a}</li>)}</ul>
            </div>
          )}
          <div className="tarjeta">
            <div className="resumen">
              <span><b>{res.cantidad}</b> servicios</span>
              <span>Domicilios <b>${miles(res.totalDomicilios)}</b></span>
              {res.totalParqueaderos > 0 && <span>Parqueaderos <b>${miles(res.totalParqueaderos)}</b></span>}
              {res.recaudoTotal > 0 && <span>Recaudado <b>${miles(res.recaudoTotal)}</b></span>}
              <span>
                {res.caso === "DEVOLVER_AL_CLIENTE" ? "Devolver al cliente" : res.caso === "CLIENTE_DEBE" ? "Cliente debe" : "A cobrar"}{" "}
                <b>${miles(res.saldo)}</b>
              </span>
            </div>
            <textarea id="texto-liquidacion" readOnly rows={Math.min(40, res.texto.split("\n").length * 2)} value={res.texto} className="texto-liquidacion" />
            <div className="acciones">
              <button onClick={copiar}>{copiado ? "¡Copiado!" : "Copiar"}</button>
              <button className="secundario" onClick={marcar} disabled={marcando}>
                {marcando ? "Marcando…" : "Marcar como liquidado"}
              </button>
            </div>
            <p className="suave">
              Copia el texto y envíalo por WhatsApp. Marca como liquidado solo cuando el cobro quede cerrado.
            </p>
          </div>
        </>
      )}
    </>
  );
}
