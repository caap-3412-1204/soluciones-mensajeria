import type { Celda } from "../formato";

/**
 * Datos ficticios para el modo demo (MODO_DEMO=si). Incluye las tres filas
 * de la liquidación de ejemplo de COLSPORTS.
 */
const RECOGIDA_COLSPORTS = "Cl 10 No 43D-20 El Poblado Medellín";

export const DATOS_DEMO: Record<string, Celda[][]> = {
  "SERVICIO MENSAJERIA": [
    ["SERVICIO DE MENSAJERIA"],
    ["Fecha", "No.", "Cliente", "Dirección de recogida", "Dirección de entrega", "Parqueadero",
     "Efectivo", "Transferencia", "Debe", "Pago en favor del cliente", "Préstamo al cliente",
     "Pago al colaborador", "Colaborador", "Pagado al colaborador"],
    ["30-11-2026", 1, "COLSPORTS", RECOGIDA_COLSPORTS, "Cr 36 No 65B-39 Int 201 Villa Hermosa Medellín", "NO", 0, 0, 12000, "NO", "", 8000, "BARBARA", ""],
    ["30-11-2026", 2, "COLSPORTS", RECOGIDA_COLSPORTS, "Cl 39 No 50A-97 San Isidro Itagüí", "NO", 0, 14000, 0, 136000, "", 9000, "ENRIQUE", ""],
    ["01-12-2026", 3, "PANADERIA LA 70", "Cr 70 No 45-10 Laureles Medellín", "Cl 50 No 80-15 Calasanz Medellín", "SI", 10000, 0, 0, "NO", "", 7000, "ANDRES", ""],
    ["02-12-2026", 4, "COLSPORTS", "Cl 72 No 44A-40 La Esmeralda Itagüí", "Cr 83 No 43-14 La América", "NO", 0, 0, 12000, "NO", "", 8000, "EMMANUEL", ""],
  ],
};
