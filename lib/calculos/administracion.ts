// Administración del evento: planilla de ventas y costos reales, TODO A MANO.
// Se cargan datos que no están en ninguna otra parte. Es solo un resumen:
// no toca la caja fuerte, la caja del evento ni el stock.
//
// Cada fila: concepto y cantidad x precio = total. La forma de pago es opcional
// (solo si se quiere aclarar).

export type FormaPago = 'efectivo' | 'posnet' | 'transferencia'
export const FORMAS_PAGO: FormaPago[] = ['efectivo', 'posnet', 'transferencia']
export const NOMBRE_FORMA: Record<FormaPago, string> = { efectivo: 'Efectivo', posnet: 'Posnet', transferencia: 'Transferencia' }
// Resultado = total ventas − total costos.

export interface ItemAdministracion {
  id: string
  /** ingreso = venta · egreso = costo */
  tipo: 'ingreso' | 'egreso'
  concepto: string
  detalle: string | null
  cantidad: number
  precio: number
  /** cantidad x precio (lo calcula la base) */
  monto: number
  /** Opcional: solo si se quiere aclarar cómo se pagó */
  forma_pago?: FormaPago | null
  hora: string
  autor?: { nombre: string } | null
}

export interface ResumenAdministracion {
  ventas: ItemAdministracion[]
  costos: ItemAdministracion[]
  totalVentas: number
  totalCostos: number
  resultado: number
}

const centavos = (v: number) => Math.round(v * 100) / 100

/** Total de una fila: cantidad x precio. */
export const totalFila = (cantidad: number, precio: number) => centavos(cantidad * precio)

export function resumirAdministracion(items: ItemAdministracion[]): ResumenAdministracion {
  const orden = [...items].sort((a, b) => a.hora.localeCompare(b.hora))
  const ventas = orden.filter((i) => i.tipo === 'ingreso')
  const costos = orden.filter((i) => i.tipo === 'egreso')
  const suma = (xs: ItemAdministracion[]) => centavos(xs.reduce((t, x) => t + Number(x.monto), 0))
  const totalVentas = suma(ventas)
  const totalCostos = suma(costos)
  return { ventas, costos, totalVentas, totalCostos, resultado: centavos(totalVentas - totalCostos) }
}

/** Conceptos sugeridos al cargar (los de las planillas; se puede escribir cualquier otro). */
export const CONCEPTOS = {
  ingreso: ['Alquiler', 'Anticipadas', 'Boletería', 'Boletería posnet', 'Barras efectivo', 'Barras posnet', 'Bebida', 'Seña'],
  egreso: [
    'Bebida',
    'Empleados',
    'Técnica',
    'Encargada',
    'Seguridad',
    'Gastos noche',
    'DJ principal',
    'DJs locales',
    'Viáticos DJs',
    'Estructura + sonido',
    'Consola DJ',
    'Fotos y video',
    'Diseño flyers',
    'Movida electrónica',
    'QR ticket',
    'Multa horario',
    'Costo posnet',
    'Costo facturación',
  ],
}

// ------------------------------------------------------------------ Reparto del resultado

export interface Reparto {
  /** Lo que nos corresponde, en % (ej. 50) */
  porcentaje: number
  otra_parte: string | null
}

/**
 * Divide el resultado: nuestra parte = resultado x porcentaje; la otra parte, el resto
 * (así las dos suman exacto el resultado). Si el resultado es negativo, son las pérdidas a cubrir.
 */
export function repartir(resultado: number, porcentaje: number): { nuestro: number; otro: number; porcentajeOtro: number } {
  const nuestro = centavos((resultado * porcentaje) / 100)
  return { nuestro, otro: centavos(resultado - nuestro), porcentajeOtro: centavos(100 - porcentaje) }
}
