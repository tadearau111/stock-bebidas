// Administración del evento: planilla de ventas y costos reales, TODO A MANO.
// Se cargan datos que no están en ninguna otra parte. Es solo un resumen:
// no toca la caja fuerte, la caja del evento ni el stock.
//
// Cada fila: concepto, cantidad x precio = total, y forma de pago.
// Resultado = total ventas − total costos.

export type FormaPago = 'efectivo' | 'posnet' | 'transferencia'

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
  forma_pago: FormaPago
  hora: string
  autor?: { nombre: string } | null
}

export interface ResumenAdministracion {
  ventas: ItemAdministracion[]
  costos: ItemAdministracion[]
  totalVentas: number
  totalCostos: number
  resultado: number
  /** Por forma de pago: lo que entró y lo que salió */
  porForma: Record<FormaPago, { ventas: number; costos: number }>
}

export const FORMAS_PAGO: FormaPago[] = ['efectivo', 'posnet', 'transferencia']
export const NOMBRE_FORMA: Record<FormaPago, string> = { efectivo: 'Efectivo', posnet: 'Posnet', transferencia: 'Transferencia' }

const centavos = (v: number) => Math.round(v * 100) / 100

/** Total de una fila: cantidad x precio. */
export const totalFila = (cantidad: number, precio: number) => centavos(cantidad * precio)

export function resumirAdministracion(items: ItemAdministracion[]): ResumenAdministracion {
  const orden = [...items].sort((a, b) => a.hora.localeCompare(b.hora))
  const ventas = orden.filter((i) => i.tipo === 'ingreso')
  const costos = orden.filter((i) => i.tipo === 'egreso')
  const suma = (xs: ItemAdministracion[]) => centavos(xs.reduce((t, x) => t + Number(x.monto), 0))
  const porForma = {} as ResumenAdministracion['porForma']
  for (const f of FORMAS_PAGO) porForma[f] = { ventas: suma(ventas.filter((x) => x.forma_pago === f)), costos: suma(costos.filter((x) => x.forma_pago === f)) }
  const totalVentas = suma(ventas)
  const totalCostos = suma(costos)
  return { ventas, costos, totalVentas, totalCostos, resultado: centavos(totalVentas - totalCostos), porForma }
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
