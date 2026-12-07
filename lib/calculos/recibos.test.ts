import { describe, expect, it } from 'vitest'
import { enteroEnLetras, montoEnLetras, totalRecibidoHasta, type Recibo } from './recibos'

describe('Monto en letras', () => {
  it('números comunes', () => {
    expect(enteroEnLetras(1)).toBe('uno')
    expect(enteroEnLetras(16)).toBe('dieciséis')
    expect(enteroEnLetras(21)).toBe('veintiuno')
    expect(enteroEnLetras(100)).toBe('cien')
    expect(enteroEnLetras(101)).toBe('ciento uno')
    expect(enteroEnLetras(1000)).toBe('mil')
    expect(enteroEnLetras(21_000)).toBe('veintiún mil')
    expect(enteroEnLetras(55_000)).toBe('cincuenta y cinco mil')
    expect(enteroEnLetras(1_000_000)).toBe('un millón')
    expect(enteroEnLetras(1_650_000)).toBe('un millón seiscientos cincuenta mil')
    expect(enteroEnLetras(2_301_521)).toBe('dos millones trescientos un mil quinientos veintiuno')
  })
  it('para el recibo', () => {
    expect(montoEnLetras(500_000)).toBe('pesos quinientos mil')
    expect(montoEnLetras(1)).toBe('pesos uno')
    expect(montoEnLetras(1_500_000.5)).toBe('pesos un millón quinientos mil con 50/100')
  })
})

describe('Total recibido hasta un recibo', () => {
  const r = (numero: number, fecha: string, monto: number): Recibo => ({
    id: String(numero), numero, presupuesto_id: 'p', fecha, monto, forma_pago: 'efectivo', alias: null, concepto: null, recibido_de: null, notas: null, creado_en: '',
  })
  const todos = [r(1, '2026-11-01', 500_000), r(2, '2026-11-20', 300_000), r(3, '2026-12-01', 200_000)]
  it('suma los anteriores y el actual', () => {
    expect(totalRecibidoHasta(todos, todos[1])).toBe(800_000)
    expect(totalRecibidoHasta(todos, todos[2])).toBe(1_000_000)
  })
})
