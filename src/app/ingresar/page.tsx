import { signIn } from "@/auth";

export default async function Ingresar({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  return (
    <div className="tarjeta" style={{ maxWidth: 420, margin: "2rem auto", textAlign: "center" }}>
      <h1>Ingresar</h1>
      {error && (
        <div className="error">
          {error === "AccessDenied"
            ? "Tu correo no está autorizado para usar la app. Pide que lo agreguen a la lista."
            : "No se pudo iniciar sesión. Intenta de nuevo."}
        </div>
      )}
      <form
        action={async () => {
          "use server";
          await signIn("google", { redirectTo: "/" });
        }}
      >
        <button type="submit">Ingresar con Google</button>
      </form>
      <p className="suave">Solo para personal autorizado.</p>
    </div>
  );
}
