import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { estaAutorizado, loginConfigurado } from "@/lib/autorizados";

/**
 * Se ejecuta antes de cada página y API: sin sesión válida de un correo
 * autorizado, las páginas redirigen a /ingresar y las API responden 401.
 */
export const proxy = auth((req) => {
  // Desarrollo local en modo demo sin login configurado: acceso libre.
  if (!loginConfigurado() && process.env.MODO_DEMO === "si" && process.env.NODE_ENV !== "production") {
    return NextResponse.next();
  }
  if (req.auth?.user && estaAutorizado(req.auth.user.email)) return NextResponse.next();
  if (req.nextUrl.pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "Sesión no válida. Vuelve a ingresar." }, { status: 401 });
  }
  return NextResponse.redirect(new URL("/ingresar", req.nextUrl.origin));
});

export const config = {
  // Todo excepto el login, los archivos internos de Next y el ícono.
  matcher: ["/((?!api/auth|ingresar|_next/static|_next/image|favicon.ico).*)"],
};
