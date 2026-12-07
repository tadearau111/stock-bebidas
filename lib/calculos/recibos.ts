// Recibos de dinero de un presupuesto (seña, pagos a cuenta, saldo).

export interface Recibo {
  id: string
  numero: number
  presupuesto_id: string
  fecha: string // AAAA-MM-DD
  monto: number
  forma_pago: 'efectivo' | 'transferencia'
  alias: string | null
  concepto: string | null
  recibido_de: string | null
  notas: string | null
  creado_en: string
}

export const CONCEPTOS_RECIBO = ['Seña', 'Pago a cuenta', 'Saldo', 'Pago total']

const UNIDADES = ['', 'uno', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve']
const ESPECIALES: Record<number, string> = {
  10: 'diez', 11: 'once', 12: 'doce', 13: 'trece', 14: 'catorce', 15: 'quince',
  16: 'dieciséis', 17: 'diecisiete', 18: 'dieciocho', 19: 'diecinueve',
  20: 'veinte', 21: 'veintiuno', 22: 'veintidós', 23: 'veintitrés', 24: 'veinticuatro', 25: 'veinticinco',
  26: 'veintiséis', 27: 'veintisiete', 28: 'veintiocho', 29: 'veintinueve',
}
const DECENAS = ['', '', '', 'treinta', 'cuarenta', 'cincuenta', 'sesenta', 'setenta', 'ochenta', 'noventa']
const CENTENAS = ['', 'ciento', 'doscientos', 'trescientos', 'cuatrocientos', 'quinientos', 'seiscientos', 'setecientos', 'ochocientos', 'novecientos']

/** 0..999 en letras. */
function hastaMil(n: number): string {
  if (n === 0) return ''
  if (n === 100) return 'cien'
  const c = Math.floor(n / 100)
  const r = n % 100
  let resto = ''
  if (r > 0 && r < 10) resto = UNIDADES[r]
  else if (r >= 10 && r < 30) resto = ESPECIALES[r]
  else if (r >= 30) {
    const d = Math.floor(r / 10)
    const u = r % 10
    resto = DECENAS[d] + (u ? ` y ${UNIDADES[u]}` : '')
  }
  return [CENTENAS[c], resto].filter(Boolean).join(' ')
}

/** "uno" → "un" delante de "mil", "millones" y "pesos" (veintiuno → veintiún, etc.) */
const apocopar = (t: string) => t.replace(/veintiuno$/, 'veintiún').replace(/uno$/, 'un')

/** Entero en letras: 1.500.000 → "un millón quinientos mil". */
export function enteroEnLetras(n: number): string {
  if (n === 0) return 'cero'
  const millones = Math.floor(n / 1_000_000)
  const miles = Math.floor((n % 1_000_000) / 1000)
  const resto = n % 1000
  const partes: string[] = []
  if (millones) partes.push(millones === 1 ? 'un millón' : `${apocopar(enteroEnLetras(millones))} millones`)
  if (miles) partes.push(miles === 1 ? 'mil' : `${apocopar(hastaMil(miles))} mil`)
  if (resto) partes.push(hastaMil(resto))
  return partes.join(' ')
}

/** Monto en letras para el recibo: 550000 → "pesos quinientos cincuenta mil", con centavos si hay. */
export function montoEnLetras(monto: number): string {
  const entero = Math.floor(monto + 1e-9)
  const centavos = Math.round((monto - entero) * 100)
  const texto = enteroEnLetras(entero)
  // Se dice "pesos …" adelante (como en los recibos): "pesos quinientos mil"
  return `pesos ${texto}${centavos ? ` con ${String(centavos).padStart(2, '0')}/100` : ''}`
}

/** Total recibido (todos los recibos del presupuesto hasta esa fecha inclusive). */
export function totalRecibidoHasta(recibos: Recibo[], recibo: Recibo): number {
  const hasta = recibos.filter((r) => r.fecha < recibo.fecha || (r.fecha === recibo.fecha && r.numero <= recibo.numero))
  return Math.round(hasta.reduce((t, r) => t + r.monto, 0) * 100) / 100
}
