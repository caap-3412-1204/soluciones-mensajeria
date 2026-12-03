import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { estaAutorizado, loginConfigurado } from "@/lib/autorizados";

// Siempre se evalúa en el servidor, en cada visita.
export const dynamic = "force-dynamic";

/**
 * Todas las páginas dentro de (privado) exigen sesión de un correo autorizado.
 * La verificación se hace aquí, en el servidor, y otra vez en cada API
 * (lib/acceso.ts).
 */
export default async function LayoutPrivado({ children }: { children: React.ReactNode }) {
  if (!loginConfigurado()) {
    if (process.env.MODO_DEMO === "si" && process.env.NODE_ENV !== "production") return children;
    redirect("/ingresar");
  }
  const sesion = await auth();
  if (!sesion?.user || !estaAutorizado(sesion.user.email)) redirect("/ingresar");
  return children;
}
