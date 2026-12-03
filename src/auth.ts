import NextAuth from "next-auth";
import Google from "next-auth/providers/google";
import { estaAutorizado } from "@/lib/autorizados";

/**
 * Login con Google (Auth.js). Lee AUTH_SECRET, AUTH_GOOGLE_ID y
 * AUTH_GOOGLE_SECRET de las variables de entorno.
 * Solo entran los correos de CORREOS_AUTORIZADOS, y el correo debe estar
 * verificado por Google.
 */
export const { handlers, auth, signIn, signOut } = NextAuth({
  providers: [Google],
  trustHost: true,
  session: { strategy: "jwt", maxAge: 7 * 24 * 60 * 60 },
  pages: { signIn: "/ingresar", error: "/ingresar" },
  callbacks: {
    signIn({ profile }) {
      return Boolean(profile?.email_verified) && estaAutorizado(profile?.email);
    },
  },
});
