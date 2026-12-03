import type { Metadata } from "next";
import Link from "next/link";
import { auth, signOut } from "@/auth";
import { loginConfigurado } from "@/lib/autorizados";
import "./globals.css";

const empresa = process.env.NOMBRE_EMPRESA || "SOLUCIONES";

export const metadata: Metadata = {
  title: `${empresa} · Mensajería`,
  robots: { index: false, follow: false },
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const sesion = loginConfigurado() ? await auth() : null;
  const correo = sesion?.user?.email;
  return (
    <html lang="es">
      <body>
        <header className="barra">
          <strong>{empresa}</strong>
          {(correo || !loginConfigurado()) && (
            <>
              <Link href="/nuevo">Nuevo servicio</Link>
              <Link href="/liquidacion">Liquidación</Link>
              <Link href="/diagnostico">Diagnóstico</Link>
            </>
          )}
          {correo && (
            <form
              action={async () => {
                "use server";
                await signOut({ redirectTo: "/ingresar" });
              }}
            >
              <span className="correo">{correo}</span>{" "}
              <button type="submit" className="salir">Salir</button>
            </form>
          )}
        </header>
        <main>{children}</main>
      </body>
    </html>
  );
}
