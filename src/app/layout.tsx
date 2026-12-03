import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";

const empresa = process.env.NOMBRE_EMPRESA || "SOLUCIONES";

export const metadata: Metadata = {
  title: `${empresa} · Mensajería`,
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es">
      <body>
        <header className="barra">
          <strong>{empresa}</strong>
          <Link href="/">Inicio</Link>
          <Link href="/diagnostico">Diagnóstico</Link>
        </header>
        <main>{children}</main>
      </body>
    </html>
  );
}
