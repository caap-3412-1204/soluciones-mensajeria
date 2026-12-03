import "server-only";
import { auth } from "@/auth";
import { estaAutorizado, loginConfigurado } from "./autorizados";
import { config, ErrorApp } from "./config";

/**
 * Verificación dentro de cada API (las páginas la hacen en app/(privado)/layout.tsx): exige sesión
 * de un correo autorizado. Así, quitar un correo de CORREOS_AUTORIZADOS le
 * corta el acceso de inmediato.
 */
export async function exigirAcceso(): Promise<{ correo: string }> {
  if (!loginConfigurado()) {
    if (config.modoDemo && process.env.NODE_ENV !== "production") return { correo: "demo@local" };
    throw new ErrorApp("El inicio de sesión no está configurado (faltan AUTH_SECRET / AUTH_GOOGLE_ID / AUTH_GOOGLE_SECRET).", 500);
  }
  const sesion = await auth();
  const correo = sesion?.user?.email;
  if (!correo || !estaAutorizado(correo)) throw new ErrorApp("Sesión no válida. Vuelve a ingresar.", 401);
  return { correo };
}
