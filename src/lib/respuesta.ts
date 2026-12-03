import "server-only";
import { NextResponse } from "next/server";
import { config, ErrorApp } from "./config";
import { ErrorNegocio } from "./hoja/repositorio";

/**
 * Envuelve un manejador de API: convierte errores en mensajes claros en
 * español y evita que detalles internos o datos personales lleguen a los logs.
 */
export async function responder<T>(fn: () => Promise<T>): Promise<NextResponse> {
  try {
    return NextResponse.json(await fn());
  } catch (e) {
    const { mensaje, estado } = traducirError(e);
    // Solo se registra el mensaje: nunca el cuerpo de la petición.
    console.error(`[api] ${estado}: ${mensaje}`);
    return NextResponse.json({ error: mensaje }, { status: estado });
  }
}

function traducirError(e: unknown): { mensaje: string; estado: number } {
  if (e instanceof ErrorApp) return { mensaje: e.message, estado: e.estado };
  if (e instanceof ErrorNegocio) return { mensaje: e.message, estado: 409 };
  const g = e as { code?: number; status?: number; message?: string };
  const codigo = Number(g?.code ?? g?.status);
  if (codigo === 403) {
    return {
      mensaje:
        "Google negó el acceso a la hoja. Compártela como Editor con " +
        (config.google.correoCuentaServicio || "el correo de la cuenta de servicio") +
        " y verifica que la Google Sheets API esté activada.",
      estado: 502,
    };
  }
  if (codigo === 404) return { mensaje: "No se encontró la hoja. Revisa GOOGLE_SHEET_ID.", estado: 502 };
  if (codigo === 429) return { mensaje: "Google está limitando las consultas. Intenta en un minuto.", estado: 503 };
  if (/invalid_grant|DECODER|PEM|private key/i.test(g?.message ?? "")) {
    return { mensaje: "La llave de la cuenta de servicio no es válida. Revisa GOOGLE_PRIVATE_KEY.", estado: 500 };
  }
  if (e instanceof Error && /cambió|No existe la pestaña/.test(e.message)) {
    return { mensaje: e.message, estado: 409 };
  }
  return { mensaje: "Error inesperado. Intenta de nuevo.", estado: 500 };
}
