// CAJA (menú principal): ingresos y egresos mes a mes. Es solo un resumen:
// no toca la caja fuerte, los eventos ni las tareas.
//
// Automático:
//   · Cada evento con "Admin. final evento" cargado: sus ventas (ingreso) y sus
//     costos (egreso), en el mes de la fecha del evento. Si tiene reparto, la parte
//     de la otra parte se resta (egreso; o ingreso si es una pérdida que cubre ella).
//   · Pagos de "Tareas semana": egresos, agrupados por semana (lunes a domingo).
// A mano: otros ingresos y egresos del mes (EPE, alquiler del salón…).

import { repartir, type Reparto } from './administracion'
import { semanaDe } from './info'

export interface EventoCaja {
  id: string
  nombre: string
  fecha: string // AAAA-MM-DD
  ventas: number
  costos: number
  reparto: Reparto | null
}

export interface PagoCaja {
  fecha: string // AAAA-MM-DD (día del pago)
  persona: string | null
  monto: number
}

export interface ManualCaja {
  id: string
  fecha: string // AAAA-MM-DD
  tipo: 'ingreso' | 'egreso'
  concepto: string
  detalle: string | null
  monto: number
  forma_pago: 'efectivo' | 'posnet' | 'transferencia' | null
}

export interface LineaCaja {
  origen: 'evento' | 'tareas' | 'manual'
  fecha: string
  concepto: string
  detalle: string | null
  monto: number // siempre positivo
  evento_id?: string
  manual?: ManualCaja
}

export interface MesCaja {
  clave: string // "2026-11"
  anio: number
  mes: number
  ingresos: LineaCaja[]
  egresos: LineaCaja[]
  totalIngresos: number
  totalEgresos: number
  resultado: number
}

const centavos = (v: number) => Math.round(v * 100) / 100
const pct = (v: number) => `${v.toLocaleString('es-AR', { maximumFractionDigits: 2 })}%`
const aFecha = (iso: string) => {
  const [a, m, d] = iso.split('-').map(Number)
  return new Date(a, m - 1, d)
}
const ddmm = (iso: string) => iso.split('-').reverse().slice(0, 2).join('/')

/** "2026-11" del momento actual (hora local). */
export function mesDeHoy(hoy = new Date()): string {
  return `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, '0')}`
}

export function armarMesesCaja(datos: { eventos: EventoCaja[]; pagos: PagoCaja[]; manuales: ManualCaja[] }, hoy = new Date()): MesCaja[] {
  const lineas: { tipo: 'ingreso' | 'egreso'; l: LineaCaja }[] = []

  // Eventos (Admin. final evento)
  for (const e of datos.eventos) {
    if (!e.ventas && !e.costos) continue
    if (e.ventas) lineas.push({ tipo: 'ingreso', l: { origen: 'evento', fecha: e.fecha, concepto: e.nombre, detalle: 'Ventas del evento', monto: centavos(e.ventas), evento_id: e.id } })
    if (e.costos) lineas.push({ tipo: 'egreso', l: { origen: 'evento', fecha: e.fecha, concepto: e.nombre, detalle: 'Costos del evento', monto: centavos(e.costos), evento_id: e.id } })
    if (e.reparto) {
      const { otro, porcentajeOtro } = repartir(centavos(e.ventas - e.costos), e.reparto.porcentaje)
      const quien = e.reparto.otra_parte?.trim() || 'otra parte'
      if (otro > 0) lineas.push({ tipo: 'egreso', l: { origen: 'evento', fecha: e.fecha, concepto: e.nombre, detalle: `Parte de ${quien} (${pct(porcentajeOtro)})`, monto: otro, evento_id: e.id } })
      if (otro < 0) lineas.push({ tipo: 'ingreso', l: { origen: 'evento', fecha: e.fecha, concepto: e.nombre, detalle: `Pérdida que cubre ${quien} (${pct(porcentajeOtro)})`, monto: -otro, evento_id: e.id } })
    }
  }

  // Tareas semana: un egreso por semana
  const semanas = new Map<string, { desde: string; hasta: string; mes: string; monto: number; personas: Set<string> }>()
  for (const p of datos.pagos) {
    const { desde, hasta } = semanaDe(aFecha(p.fecha))
    // la semana se cuenta en el mes de cada pago (una semana que cruza de mes queda en los dos)
    const clave = `${p.fecha.slice(0, 7)}|${desde}`
    const s = semanas.get(clave) ?? { desde, hasta, mes: p.fecha.slice(0, 7), monto: 0, personas: new Set<string>() }
    s.monto = centavos(s.monto + p.monto)
    if (p.persona) s.personas.add(p.persona.trim())
    semanas.set(clave, s)
  }
  for (const s of semanas.values()) {
    const fecha = s.desde.slice(0, 7) === s.mes ? s.desde : `${s.mes}-01`
    lineas.push({
      tipo: 'egreso',
      l: { origen: 'tareas', fecha, concepto: `Tareas semana ${ddmm(s.desde)} al ${ddmm(s.hasta)}`, detalle: [...s.personas].join(', ') || null, monto: s.monto },
    })
  }

  // A mano
  for (const m of datos.manuales) {
    lineas.push({ tipo: m.tipo, l: { origen: 'manual', fecha: m.fecha, concepto: m.concepto, detalle: m.detalle, monto: centavos(m.monto), manual: m } })
  }

  const claves = new Set(lineas.map((x) => x.l.fecha.slice(0, 7)))
  claves.add(mesDeHoy(hoy))
  return [...claves].sort().map((clave) => {
    const delMes = lineas.filter((x) => x.l.fecha.slice(0, 7) === clave).sort((a, b) => a.l.fecha.localeCompare(b.l.fecha))
    const ingresos = delMes.filter((x) => x.tipo === 'ingreso').map((x) => x.l)
    const egresos = delMes.filter((x) => x.tipo === 'egreso').map((x) => x.l)
    const suma = (ls: LineaCaja[]) => centavos(ls.reduce((t, l) => t + l.monto, 0))
    const [anio, mes] = clave.split('-').map(Number)
    const totalIngresos = suma(ingresos)
    const totalEgresos = suma(egresos)
    return { clave, anio, mes, ingresos, egresos, totalIngresos, totalEgresos, resultado: centavos(totalIngresos - totalEgresos) }
  })
}

/** Conceptos sugeridos al cargar a mano (se puede escribir cualquier otro). */
export const CONCEPTOS_CAJA = {
  ingreso: ['Alquiler salón', 'Seña', 'Otros ingresos'],
  egreso: ['EPE', 'Alquiler salón', 'Agua', 'Gas', 'Internet', 'Impuestos', 'Contador', 'Sueldos', 'Mantenimiento', 'Limpieza', 'Compras', 'Otros gastos'],
}
