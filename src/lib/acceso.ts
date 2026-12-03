import "server-only";
import { config, ErrorApp } from "./config";

/**
 * Verifica que quien llama pueda usar la app.
 * Etapa 4 reemplaza esto por el login con Google + lista de correos autorizados.
 * Mientras tanto, en producción solo se permite el modo demo (datos ficticios).
 */
export async function exigirAcceso(): Promise<{ correo: string }> {
  if (process.env.NODE_ENV === "production" && !config.modoDemo) {
    throw new ErrorApp("El inicio de sesión aún no está configurado.", 401);
  }
  return { correo: "desarrollo@local" };
}
