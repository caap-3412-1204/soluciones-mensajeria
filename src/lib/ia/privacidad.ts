/**
 * Quita datos personales del cliente final ANTES de enviar el mensaje a la IA:
 * correos, celulares, cédulas y las líneas que los rotulan.
 * El mensaje original nunca se guarda ni se registra en logs.
 */

const CORREO = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
// Líneas con rótulo de dato personal: "Cédula: 123", "CC 123", "Cel: 300...", "Correo: ..."
const ROTULO = /^\s*(c[ée]dula|c\.?\s?c\.?|nit|documento|identificaci[oó]n|tel[ée]fono|tel|cel(ular)?|whats?app|correo|e-?mail|email)\b.*$/gim;
// Celulares colombianos: 3xx xxx xxxx, con o sin +57 y separadores
const CELULAR = /(\+?57[\s-]?)?\b3\d{2}[\s.-]?\d{3}[\s.-]?\d{4}\b/g;
// Secuencias largas de dígitos (cédulas, teléfonos) que no son dinero: 8 o más dígitos,
// con o sin puntos/espacios, y sin "$" adelante.
const NUMERO_LARGO = /(?<![$\d.,])\b\d{1,3}(?:[.\s]?\d{3}){2,3}\b(?![.,]?\d)/g;

export function limpiarDatosPersonales(texto: string): string {
  return texto
    .replace(CORREO, "[correo]")
    .replace(ROTULO, "[dato personal]")
    .replace(CELULAR, "[celular]")
    .replace(NUMERO_LARGO, (m) => (m.replace(/\D/g, "").length >= 8 ? "[número]" : m))
    .slice(0, 4000);
}
