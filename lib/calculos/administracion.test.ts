import { describe, expect, it } from 'vitest'
import { resumirAdministracion, totalFila, type ItemAdministracion } from './administracion'

let h = 0
const fila = (tipo: 'ingreso' | 'egreso', concepto: string, cantidad: number, precio: number, forma_pago: ItemAdministracion['forma_pago']): ItemAdministracion => ({
  id: concepto,
  tipo,
  concepto,
  detalle: null,
  cantidad,
  precio,
  monto: totalFila(cantidad, precio),
  forma_pago,
  hora: `2026-11-20T00:00:${String(++h).padStart(2, '0')}Z`,
})

describe('Administración del evento (planilla a mano)', () => {
  // Como la planilla "Nico de Tracy"
  const r = resumirAdministracion([
    fila('ingreso', 'Alquiler', 1, 350_000, 'transferencia'),
    fila('ingreso', 'Barras', 1, 626_000, 'efectivo'),
    fila('ingreso', 'Barras posnet', 1, 1_320_000, 'posnet'),
    fila('egreso', 'Empleados', 1, 346_000, 'efectivo'),
    fila('egreso', 'Técnica', 1, 350_000, 'transferencia'),
    fila('egreso', 'Encargada', 1, 100_000, 'efectivo'),
    fila('egreso', 'Seguridad', 2, 57_000, 'efectivo'),
    fila('egreso', 'Costo posnet', 0.04, 1_320_000, 'posnet'),
  ])
  it('cada fila es cantidad x precio (también porcentajes)', () => {
    expect(r.costos.find((c) => c.concepto === 'Seguridad')?.monto).toBe(114_000)
    expect(r.costos.find((c) => c.concepto === 'Costo posnet')?.monto).toBe(52_800)
  })
  it('totales y resultado como en la planilla', () => {
    expect(r.totalVentas).toBe(2_296_000)
    expect(r.totalCostos).toBe(962_800)
    expect(r.resultado).toBe(1_333_200)
  })
  it('por forma de pago', () => {
    expect(r.porForma.efectivo).toEqual({ ventas: 626_000, costos: 560_000 })
    expect(r.porForma.posnet).toEqual({ ventas: 1_320_000, costos: 52_800 })
    expect(r.porForma.transferencia).toEqual({ ventas: 350_000, costos: 350_000 })
  })
  it('resultado negativo (como Detroit)', () => {
    const d = resumirAdministracion([fila('ingreso', 'Ventas', 1, 2_684_000, 'efectivo'), fila('egreso', 'Gastos', 1, 4_848_227, 'efectivo')])
    expect(d.resultado).toBe(-2_164_227)
  })
  it('sin nada cargado da todo en 0', () => {
    const v = resumirAdministracion([])
    expect([v.ventas.length, v.costos.length, v.resultado]).toEqual([0, 0, 0])
  })
})
