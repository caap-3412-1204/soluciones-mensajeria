import Link from "next/link";

export default function Inicio() {
  return (
    <>
      <h1>Mensajería</h1>
      <div className="tarjeta">
        <h2>
          <Link href="/nuevo">Nuevo servicio</Link>
        </h2>
        <p>Pega el mensaje de WhatsApp del cliente, revisa los datos y guárdalos en la hoja.</p>
      </div>
      <div className="tarjeta">
        <h2>Liquidación</h2>
        <p className="suave">Próximamente: texto de cobro por cliente listo para WhatsApp.</p>
      </div>
      <div className="tarjeta">
        <h2>
          <Link href="/diagnostico">Diagnóstico</Link>
        </h2>
        <p>Estado de la conexión con la hoja y preparación de pestañas.</p>
      </div>
    </>
  );
}
