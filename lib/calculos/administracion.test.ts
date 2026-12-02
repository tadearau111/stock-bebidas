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
    costoBebida: 169_500,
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
    ])
  })
  it('egresos: costo de bebida, gastos de la noche y los cargados a mano', () => {
    expect(r.egresos.map((f) => [f.concepto, f.monto])).toEqual([
      ['Costo de la bebida consumida (a precio de costo)', 169_500],
      ['Gastos de la noche (Caja)', 8_500],
      ['Alquiler', 300_000],
      ['Seguridad', 120_000],
    ])
  })
  it('resultado = ingresos − egresos', () => {
    expect(r.totalIngresos).toBe(1_250_000)
    expect(r.totalEgresos).toBe(598_000)
    expect(r.resultado).toBe(652_000)
  })
  it('totales por forma de pago', () => {
    expect(r.porForma.efectivo).toEqual({ ingresos: 450_000, egresos: 128_500 })
    expect(r.porForma.tarjeta).toEqual({ ingresos: 600_000, egresos: 0 })
    expect(r.porForma.transferencia).toEqual({ ingresos: 200_000, egresos: 300_000 })
  })
  it('sin nada cargado da todo en 0', () => {
    const v = resumirAdministracion({ caja: CAJA_VACIA, totalGastos: 0, costoBebida: null, items: [] })
    expect([v.ingresos.length, v.egresos.length, v.resultado]).toEqual([0, 0, 0])
  })
})
