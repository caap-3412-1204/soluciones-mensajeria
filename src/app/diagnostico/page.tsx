"use client";

import { useCallback, useEffect, useState } from "react";

type Diagnostico = {
  titulo: string;
  pestanas: string[];
  encabezados?: string[][];
  filasConDatos?: number;
  ultimaFila?: number | null;
  ultimoNo?: number | null;
  pendientesDeLiquidar?: number;
  formato?: { fecha: string; no: string; montos: Record<string, string> };
  avisos: string[];
  modoDemo: boolean;
  esHojaOriginal: boolean;
  cuentaServicio: string | null;
};

export default function PaginaDiagnostico() {
  const [d, setD] = useState<Diagnostico | null>(null);
  const [error, setError] = useState("");
  const [cargando, setCargando] = useState(true);
  const [acciones, setAcciones] = useState<string[]>([]);

  const cargar = useCallback(async () => {
    setCargando(true);
    setError("");
    try {
      const r = await fetch("/api/diagnostico", { cache: "no-store" });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error);
      setD(j);
    } catch (e) {
      setError((e as Error).message || "No se pudo conectar.");
    } finally {
      setCargando(false);
    }
  }, []);

  useEffect(() => {
    cargar();
  }, [cargar]);

  async function preparar() {
    if (!confirm("Se agregará la columna O \"Liquidado\" y las pestañas CLIENTES y COLABORADORES si no existen. ¿Continuar?")) return;
    setError("");
    const r = await fetch("/api/preparar", { method: "POST" });
    const j = await r.json();
    if (!r.ok) return setError(j.error);
    setAcciones(j.acciones);
    cargar();
  }

  const etiqueta = (v: string) => (v === "numero" || v === "serial" ? "número" : "texto");

  return (
    <>
      <h1>Diagnóstico de la hoja</h1>
      {cargando && <p>Conectando con la hoja…</p>}
      {error && <div className="error">{error}</div>}
      {acciones.length > 0 && (
        <div className="ok">
          <ul>{acciones.map((a) => <li key={a}>{a}</li>)}</ul>
        </div>
      )}
      {d && (
        <>
          {d.modoDemo && <div className="aviso">Modo DEMO: se usa una hoja simulada con datos ficticios.</div>}
          {d.esHojaOriginal && <div className="aviso">Atención: la app apunta a la hoja ORIGINAL.</div>}
          <div className="tarjeta">
            <h2>Conexión</h2>
            <table>
              <tbody>
                <tr><th>Documento</th><td>{d.titulo}</td></tr>
                <tr><th>Pestañas</th><td>{d.pestanas.join(", ")}</td></tr>
                {d.cuentaServicio && <tr><th>Cuenta de servicio</th><td>{d.cuentaServicio}</td></tr>}
                <tr><th>Servicios registrados</th><td>{d.filasConDatos ?? "-"}</td></tr>
                <tr><th>Último No.</th><td>{d.ultimoNo ?? "-"} (fila {d.ultimaFila ?? "-"})</td></tr>
                <tr><th>Pendientes por liquidar</th><td>{d.pendientesDeLiquidar ?? "-"}</td></tr>
              </tbody>
            </table>
          </div>
          {d.formato && (
            <div className="tarjeta">
              <h2>Formato detectado</h2>
              <p className="suave">La app escribe las filas nuevas con este mismo formato.</p>
              <table>
                <tbody>
                  <tr><th>Fecha (A)</th><td>{d.formato.fecha === "serial" ? "fecha de Sheets" : "texto dd-mm-aaaa"}</td></tr>
                  <tr><th>No. (B)</th><td>{etiqueta(d.formato.no)}</td></tr>
                  {Object.entries(d.formato.montos).map(([c, v]) => (
                    <tr key={c}><th>Columna {c}</th><td>{etiqueta(v)}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="tarjeta">
            <h2>Avisos</h2>
            {d.avisos.length === 0 ? <p>Sin avisos. Todo en orden.</p> : (
              <ul>{d.avisos.map((a) => <li key={a}>{a}</li>)}</ul>
            )}
            <button onClick={preparar}>Preparar hoja</button>{" "}
            <button className="secundario" onClick={cargar}>Actualizar</button>
          </div>
        </>
      )}
    </>
  );
}
