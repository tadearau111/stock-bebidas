import { describe, expect, it } from 'vitest'
import { resumirAdministracion, type ItemAdministracion } from './administracion'
import { CAJA_VACIA } from './caja'

const item = (id: string, tipo: 'ingreso' | 'egreso', concepto: string, monto: number, forma_pago: 'efectivo' | 'transferencia'): ItemAdministracion => ({
  id,
  tipo,
  concepto,
  detalle: null,
  monto,
  forma_pago,
  hora: `2026-11-20T0${id.length}:00:00Z`,
})

describe('Administración del evento', () => {
  const r = resumirAdministracion({
    caja: { ...CAJA_VACIA, efectivo_real: 400_000, cierre_lotes: 600_000, boleteria_efectivo: 50_000, boleteria_lotes: 0 },
    totalGastos: 8_500,
    bebidaCobrada: 169_500,
    precioBebida: 'precio costo',
    items: [
      item('a', 'egreso', 'Alquiler', 300_000, 'transferencia'),
      item('bb', 'egreso', 'Seguridad', 120_000, 'efectivo'),
      item('ccc', 'ingreso', 'Seña', 200_000, 'transferencia'),
    ],
  })
  it('trae solos los ingresos de la Caja (sin los que están en 0)', () => {
    expect(r.ingresos.filter((f) => f.origen === 'auto').map((f) => [f.concepto, f.monto, f.forma])).toEqual([
      ['Barras · efectivo', 400_000, 'efectivo'],
      ['Barras · tarjetas (cierre de lotes)', 600_000, 'tarjeta'],
      ['Boletería · efectivo', 50_000, 'efectivo'],
      ['Bebida consumida (se cobra a quien alquiló, a precio costo)', 169_500, null],
    ])
  })
  it('egresos: gastos de la noche y los cargados a mano (la bebida es un ingreso)', () => {
    expect(r.egresos.map((f) => [f.concepto, f.monto])).toEqual([
      ['Gastos de la noche (Caja)', 8_500],
      ['Alquiler', 300_000],
      ['Seguridad', 120_000],
    ])
  })
  it('resultado = ingresos − egresos', () => {
    expect(r.totalIngresos).toBe(1_250_000 + 169_500)
    expect(r.totalEgresos).toBe(428_500)
    expect(r.resultado).toBe(1_419_500 - 428_500)
  })
  it('totales por forma de pago', () => {
    expect(r.porForma.efectivo).toEqual({ ingresos: 450_000, egresos: 128_500 })
    expect(r.porForma.tarjeta).toEqual({ ingresos: 600_000, egresos: 0 })
    expect(r.porForma.transferencia).toEqual({ ingresos: 200_000, egresos: 300_000 })
  })
  it('sin nada cargado da todo en 0', () => {
    const v = resumirAdministracion({ caja: CAJA_VACIA, totalGastos: 0, bebidaCobrada: null, items: [] })
    expect([v.ingresos.length, v.egresos.length, v.resultado]).toEqual([0, 0, 0])
  })
})
