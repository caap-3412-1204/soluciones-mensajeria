# SU MENSAJERIA · Servicios y liquidaciones

App web para registrar en Google Sheets los servicios de mensajería que llegan por WhatsApp y generar el texto de liquidación de cada cliente.

Dirección: https://soluciones-mensajeria.netlify.app

## Cómo funciona

```
Empleado (navegador) ──login con Google──▶ App (Netlify)
                                             ├─ Google Sheets (cuenta de servicio)
                                             └─ Gemini (lee los mensajes)
```

- **Login:** solo entran los correos de `CORREOS_AUTORIZADOS`, verificados por Google. La sesión se revisa en el servidor, en cada página y en cada consulta.
- **Hoja:** la app lee y escribe la pestaña `SERVICIO MENSAJERIA` (columnas A a N, más O "Liquidado") y lee `CLIENTES` y `COLABORADORES`. Escribe con el mismo formato de las filas existentes. Nunca toca K (Préstamo al cliente) ni N (Pagado al colaborador).
- **Consecutivo:** primero agrega la fila y luego calcula el No. según su posición. Si dos personas guardan al mismo tiempo, no se repite el número.
- **IA:** antes de enviar el mensaje a Gemini, la app quita cédulas, celulares y correos. Si la IA devuelve un valor que no aparece escrito en el mensaje, la app lo descarta. Si Gemini no está disponible, unas reglas simples leen los valores y la dirección se escribe a mano. Los mensajes no se guardan.
- **Claves:** todas están en las variables de entorno de Netlify. Ninguna está en el código ni llega al navegador.

## Cómo se usa

**Nuevo servicio**
1. Elige el cliente y el colaborador.
2. Pega el mensaje de WhatsApp y dale **Leer mensaje**. Si no hay mensaje, usa **Crear manualmente**.
3. Revisa cada envío. Todos los campos se pueden editar y los obligatorios vacíos se ven en amarillo.
4. Dale **Guardar**. Cada servicio muestra el No. que le asignó la hoja.

**Liquidación**
1. Elige el cliente y, si quieres, un rango de fechas. Sin rango se toman todos los pendientes (columna O vacía).
2. Dale **Generar liquidación** y luego **Copiar** para pegar el texto en WhatsApp.
3. Cuando el cobro quede cerrado, dale **Marcar como liquidado**. Escribe la fecha de hoy en la columna O.
4. Si sale un aviso (por ejemplo, el cliente queda debiendo o hay valores que no se pudieron leer), revísalo antes de enviar.

**Diagnóstico**
Muestra el estado de la conexión, el último No., el formato detectado y avisos. **Preparar hoja** se usa una sola vez por hoja: pone el encabezado "Liquidado" en la columna O, marca como `HISTÓRICO` lo anterior a la fecha de corte y crea las pestañas `CLIENTES` y `COLABORADORES`.

**Tareas en la hoja**
- **Agregar un cliente:** escribe una fila nueva en la pestaña `CLIENTES` (nombre y recogida habitual).
- **Agregar un colaborador:** escribe una fila nueva en la pestaña `COLABORADORES`.
- **Dar acceso a un empleado:** agrega su correo en `CORREOS_AUTORIZADOS` y vuelve a publicar.

## Cómo se configura

Las variables están en Netlify, en **Manage → Keys and secrets**. Después de cambiar una, hay que volver a publicar: con un cambio en GitHub o con **Retry deploy** en el último deploy.

| Variable | Para qué |
|---|---|
| `NOMBRE_EMPRESA` | Nombre que aparece en la app y en la liquidación |
| `GOOGLE_SHEET_ID` | ID de la hoja con la que trabaja la app |
| `GOOGLE_SHEET_ID_ORIGINAL` | ID de la hoja original. Si coincide con la anterior, la app no escribe a menos que `CONFIRMO_USAR_HOJA_ORIGINAL=si` |
| `GOOGLE_SERVICE_ACCOUNT_EMAIL`, `GOOGLE_PRIVATE_KEY` | Cuenta de servicio, sacadas del archivo JSON de Google Cloud |
| `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET`, `AUTH_SECRET` | Login con Google |
| `CORREOS_AUTORIZADOS` | Correos que pueden entrar, separados por coma |
| `GEMINI_API_KEY` | Clave de Google AI Studio |
| `GEMINI_MODELO` | Opcional. Por defecto `gemini-flash-lite-latest` |

Las variables opcionales y sus valores por defecto están en `.env.example`.

**Servicios gratuitos que usa**
- **Netlify:** el plan gratis trae créditos mensuales y cada publicación los consume.
- **Google Cloud:** Sheets API y login, sin costo.
- **Gemini:** capa gratuita de Google AI Studio, con límite de consultas diarias. Si se agota, la app sigue funcionando con las reglas simples.

**Desarrollo local:** `npm install`, crear `.env.local` con `MODO_DEMO=si` (hoja simulada con datos ficticios) y `npm run dev`. Las pruebas se corren con `npm test`.

## Preparado para después

- **PDF de la liquidación:** `generarLiquidacion` (`src/lib/liquidacion.ts`) ya devuelve las líneas y los totales por separado.
- **Pagos a colaboradores:** la columna L (Pago al colaborador) ya se lee en `src/lib/hoja/repositorio.ts`; faltaría leer N.
- **Lectura automática de WhatsApp:** `extraerEnvios` (`src/lib/ia/extraer.ts`) recibe texto, sin importar de dónde venga.
