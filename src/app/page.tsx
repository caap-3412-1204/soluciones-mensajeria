import Link from "next/link";

export default function Inicio() {
  return (
    <>
      <h1>Mensajería</h1>
      <div className="tarjeta">
        <h2>Etapa 1: conexión con la hoja</h2>
        <p>
          Revisa en <Link href="/diagnostico">Diagnóstico</Link> que la app lee bien la hoja y
          prepara las pestañas nuevas.
        </p>
        <p className="suave">Las pantallas de Nuevo servicio y Liquidación llegan en las etapas 2 y 3.</p>
      </div>
    </>
  );
}
