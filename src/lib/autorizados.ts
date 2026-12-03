/** Lista de correos autorizados (variable CORREOS_AUTORIZADOS, separados por coma). */
export function correosAutorizados(): string[] {
  return (process.env.CORREOS_AUTORIZADOS ?? "")
    .split(/[,;\s]+/)
    .map((c) => c.trim().toLowerCase())
    .filter(Boolean);
}

export function estaAutorizado(correo: string | null | undefined): boolean {
  if (!correo) return false;
  return correosAutorizados().includes(correo.trim().toLowerCase());
}

/** El login está configurado si existen las tres variables de Google/Auth.js. */
export function loginConfigurado(): boolean {
  return Boolean(process.env.AUTH_SECRET && process.env.AUTH_GOOGLE_ID && process.env.AUTH_GOOGLE_SECRET);
}
