import "server-only";

/**
 * Configuración leída de variables de entorno. Solo se usa en el servidor:
 * nada de esto llega al navegador.
 */

function texto(nombre: string, porDefecto = ""): string {
  return (process.env[nombre] ?? porDefecto).trim();
}

function siNo(nombre: string): boolean {
  return ["si", "sí", "true", "1"].includes(texto(nombre).toLowerCase());
}

export const config = {
  nombreEmpresa: texto("NOMBRE_EMPRESA", "SOLUCIONES"),
  zonaHoraria: texto("ZONA_HORARIA", "America/Bogota"),

  /** Modo demo: usa una hoja simulada en memoria, sin Google. */
  modoDemo: siNo("MODO_DEMO"),

  hoja: {
    id: texto("GOOGLE_SHEET_ID"),
    /** ID de la hoja ORIGINAL. Si coincide con GOOGLE_SHEET_ID, se bloquea la escritura. */
    idOriginal: texto("GOOGLE_SHEET_ID_ORIGINAL"),
    confirmoUsarOriginal: siNo("CONFIRMO_USAR_HOJA_ORIGINAL"),
    pestanaServicios: texto("PESTANA_SERVICIOS", "SERVICIO MENSAJERIA"),
    pestanaClientes: texto("PESTANA_CLIENTES", "CLIENTES"),
    pestanaColaboradores: texto("PESTANA_COLABORADORES", "COLABORADORES"),
  },

  google: {
    correoCuentaServicio: texto("GOOGLE_SERVICE_ACCOUNT_EMAIL"),
    // En Netlify/Vercel la llave suele quedar con "\n" literales.
    llavePrivada: texto("GOOGLE_PRIVATE_KEY").replace(/\\n/g, "\n"),
  },

  colaboradoresIniciales: texto(
    "COLABORADORES_INICIALES",
    "BARBARA,ENRIQUE,ANDRES,EMMANUEL",
  )
    .split(",")
    .map((s) => s.trim().toUpperCase())
    .filter(Boolean),
};

/** Error de configuración o de reglas de negocio con mensaje apto para el usuario. */
export class ErrorApp extends Error {
  constructor(
    mensaje: string,
    public estado = 400,
  ) {
    super(mensaje);
  }
}

/** Lanza un error si la app está apuntando a la hoja original sin confirmación. */
export function verificarPermisoEscritura(): void {
  const { id, idOriginal, confirmoUsarOriginal } = config.hoja;
  if (idOriginal && id === idOriginal && !confirmoUsarOriginal) {
    throw new ErrorApp(
      "La app está configurada con la hoja ORIGINAL y no hay confirmación " +
        "(CONFIRMO_USAR_HOJA_ORIGINAL=si). No se escribió nada.",
      403,
    );
  }
}
