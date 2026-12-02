// Administración del evento: resumen de ingresos y egresos.
// Es solo informativo: no toca la caja fuerte, la caja del evento ni el stock.
//
// Automático (lo que la app ya sabe):
//   Ingresos: barras, boletería y guardarropas (efectivo y tarjetas, de la Caja) y la bebida
//             consumida, que se le cobra a quien alquiló (a precio según el tipo de barra)
//   Egresos:  gastos de la noche (efectivo)
// A mano: otros ingresos (alquiler del salón, señas…) y egresos (seguridad, extras…) con forma de pago.

import type { DatosCaja } from './caja'

export type FormaPago = 'efectivo' | 'tarjeta' | 'transferencia'

export interface ItemAdministracion {
  id: string
  tipo: 'ingreso' | 'egreso'
  concepto: string
  detalle: string | null
  monto: number
  forma_pago: 'efectivo' | 'transferencia'
  hora: string
  autor?: { nombre: string } | null
}

export interface FilaAdministracion {
  origen: 'auto' | 'manual'
  tipo: 'ingreso' | 'egreso'
  concepto: string
  detalle: string | null
  monto: number
  /** null: no aplica (ej: costo de bebida, que sale del depósito) */
  forma: FormaPago | null
  item?: ItemAdministracion
}

export interface ResumenAdministracion {
  ingresos: FilaAdministracion[]
  egresos: FilaAdministracion[]
  totalIngresos: number
  totalEgresos: number
  resultado: number
  /** Por forma de pago: lo que entró y lo que salió */
  porForma: Record<FormaPago, { ingresos: number; egresos: number }>
}

const centavos = (v: number) => Math.round(v * 100) / 100
const n = (v: number | null | undefined) => (v == null || Number.isNaN(Number(v)) ? 0 : Number(v))

export function resumirAdministracion(datos: {
  caja: DatosCaja
  totalGastos: number
  /** Bebida consumida que se le cobra a quien alquiló (null si no se puede calcular) */
  bebidaCobrada: number | null
  /** "precio costo" o "precio mayorista" (según el tipo de barra), para el texto */
  precioBebida?: string
  items: ItemAdministracion[]
}): ResumenAdministracion {
  const { caja: c } = datos
  const auto = (tipo: 'ingreso' | 'egreso', concepto: string, monto: number | null, forma: FormaPago | null): FilaAdministracion[] =>
    n(monto) > 0 ? [{ origen: 'auto', tipo, concepto, detalle: null, monto: centavos(n(monto)), forma }] : []

  const manuales = [...datos.items]
    .sort((a, b) => a.hora.localeCompare(b.hora))
    .map(
      (i): FilaAdministracion => ({
        origen: 'manual',
        tipo: i.tipo,
        concepto: i.concepto,
        detalle: i.detalle,
        monto: centavos(n(i.monto)),
        forma: i.forma_pago,
        item: i,
      }),
    )

  const ingresos = [
    ...auto('ingreso', 'Barras · efectivo', c.efectivo_real, 'efectivo'),
    ...auto('ingreso', 'Barras · tarjetas (cierre de lotes)', c.cierre_lotes, 'tarjeta'),
    ...auto('ingreso', 'Boletería · efectivo', c.boleteria_efectivo, 'efectivo'),
    ...auto('ingreso', 'Boletería · tarjetas', c.boleteria_lotes, 'tarjeta'),
    ...auto('ingreso', 'Guardarropas · efectivo', c.guardarropas_efectivo, 'efectivo'),
    ...auto('ingreso', 'Guardarropas · tarjetas', c.guardarropas_lotes, 'tarjeta'),
    ...auto('ingreso', `Bebida consumida (se cobra a quien alquiló, a ${datos.precioBebida ?? 'precio costo'})`, datos.bebidaCobrada, null),
    ...manuales.filter((m) => m.tipo === 'ingreso'),
  ]
  const egresos = [
    ...auto('egreso', 'Gastos de la noche (Caja)', datos.totalGastos, 'efectivo'),
    ...manuales.filter((m) => m.tipo === 'egreso'),
  ]

  const suma = (fs: FilaAdministracion[]) => centavos(fs.reduce((t, f) => t + f.monto, 0))
  const porForma = {} as ResumenAdministracion['porForma']
  for (const forma of ['efectivo', 'tarjeta', 'transferencia'] as const) {
    porForma[forma] = { ingresos: suma(ingresos.filter((f) => f.forma === forma)), egresos: suma(egresos.filter((f) => f.forma === forma)) }
  }
  const totalIngresos = suma(ingresos)
  const totalEgresos = suma(egresos)
  return { ingresos, egresos, totalIngresos, totalEgresos, resultado: centavos(totalIngresos - totalEgresos), porForma }
}

/** Conceptos sugeridos al cargar (se puede escribir cualquier otro). */
export const CONCEPTOS = {
  egreso: ['Seguridad', 'Compra de bebida', 'Limpieza', 'Personal', 'DJ / sonido', 'Decoración', 'Otros gastos'],
  ingreso: ['Alquiler del salón', 'Seña', 'Cobro al cliente', 'Otros ingresos'],
}
