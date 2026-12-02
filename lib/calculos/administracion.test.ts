import { describe, expect, it } from 'vitest'
import { repartir, resumirAdministracion, totalFila, type ItemAdministracion } from './administracion'

let h = 0
const fila = (tipo: 'ingreso' | 'egreso', concepto: string, cantidad: number, precio: number): ItemAdministracion => ({
  id: concepto,
  tipo,
  concepto,
  detalle: null,
  cantidad,
  precio,
  monto: totalFila(cantidad, precio),
  hora: `2026-11-20T00:00:${String(++h).padStart(2, '0')}Z`,
})

describe('Administración del evento (planilla a mano)', () => {
  // Como la planilla "Nico de Tracy"
  const r = resumirAdministracion([
    fila('ingreso', 'Alquiler', 1, 350_000),
    fila('ingreso', 'Barras', 1, 626_000),
    fila('ingreso', 'Barras posnet', 1, 1_320_000),
    fila('egreso', 'Empleados', 1, 346_000),
    fila('egreso', 'Técnica', 1, 350_000),
    fila('egreso', 'Encargada', 1, 100_000),
    fila('egreso', 'Seguridad', 2, 57_000),
    fila('egreso', 'Costo posnet', 0.04, 1_320_000),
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
  it('resultado negativo (como Detroit)', () => {
    const d = resumirAdministracion([fila('ingreso', 'Ventas', 1, 2_684_000), fila('egreso', 'Gastos', 1, 4_848_227)])
    expect(d.resultado).toBe(-2_164_227)
  })
  it('sin nada cargado da todo en 0', () => {
    const v = resumirAdministracion([])
    expect([v.ventas.length, v.costos.length, v.resultado]).toEqual([0, 0, 0])
  })
})

describe('Reparto del resultado', () => {
  it('a medias (50%)', () => {
    expect(repartir(1_333_200, 50)).toEqual({ nuestro: 666_600, otro: 666_600, porcentajeOtro: 50 })
  })
  it('con pérdida (como Detroit): a cada parte le toca la mitad de la pérdida', () => {
    const r = repartir(-2_164_227, 50)
    expect(r.nuestro + r.otro).toBe(-2_164_227)
    expect(r.nuestro).toBe(-1_082_113.5)
  })
  it('otro porcentaje (70 / 30) y las partes suman exacto el resultado', () => {
    const r = repartir(1_000_001, 70)
    expect(r.porcentajeOtro).toBe(30)
    expect(Math.round((r.nuestro + r.otro) * 100) / 100).toBe(1_000_001)
  })
})
