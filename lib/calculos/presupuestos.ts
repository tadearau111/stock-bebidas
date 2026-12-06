// Presupuestos: arma el texto que se manda al cliente (igual que el mensaje
// de WhatsApp que se usa hoy) y el total aproximado.

export type EstadoPresupuesto = 'pendiente' | 'enviado' | 'aceptado' | 'rechazado'

export interface SeccionPresupuesto {
  titulo: string
  texto: string
}

export interface Presupuesto {
  id: string
  lugar: string | null
  cliente: string
  contacto: string | null
  tipo_evento: string | null
  fecha: string | null // AAAA-MM-DD
  personas: number | null
  hora_desde: string | null
  hora_hasta: string | null
  secciones: SeccionPresupuesto[]
  /** Tarjeta adultos (precio por adulto) */
  valor_persona: number | null
  /** Tarjeta niños (opcional) */
  valor_ninos?: number | null
  /** Rango de edad de los niños, ej. "3 a 12 años" (opcional) */
  edad_ninos?: string | null
  /** Cantidad de niños, para el total aproximado (opcional) */
  ninos?: number | null
  /** Condiciones de la seña para reservar la fecha (texto libre) */
  sena?: string | null
  notas: string | null
  estado: EstadoPresupuesto
  evento_id: string | null
  creado_en: string
  actualizado_en: string
}

export const ESTADOS: { id: EstadoPresupuesto; nombre: string }[] = [
  { id: 'pendiente', nombre: 'Pendiente' },
  { id: 'enviado', nombre: 'Enviado' },
  { id: 'aceptado', nombre: 'Aceptado' },
  { id: 'rechazado', nombre: 'Rechazado' },
]

/** Texto de seña con el que arranca el primer presupuesto (después, el del último). */
export const SENA_INICIAL = 'Para reservar la fecha se debe abonar el valor de 30 tarjetas.'

/** Lugar por defecto (el del primer presupuesto de ejemplo). */
export const LUGAR_INICIAL = 'HUB - El Hall'

/** Secciones con las que arranca el primer presupuesto (después arranca con las del último). */
export const SECCIONES_INICIALES: SeccionPresupuesto[] = [
  { titulo: 'Comida', texto: 'Opción 1\nPicada de Milanesas y papas\nPizzas Variadas\n\nOpción 2\nBruschetas variadas\nSandwich de pata con salsas varias' },
  { titulo: 'Trasnoche', texto: 'Mini pizzas variadas' },
  { titulo: 'Bebida', texto: 'Fernet con Coca\nGin Herederos\nCerveza Miller Lata o Pinina' },
  { titulo: 'Incluye', texto: 'Dj / Personal Sonido e Iluminación\nBarmans / Encargado / Personal Limpieza\nRecepcionista / Mozos' },
]

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']

/** "2026-10-09" → "9 octubre" */
export function fechaCorta(fecha: string): string {
  const [, m, d] = fecha.split('-').map(Number)
  return `${d} ${MESES[m - 1]}`
}

/** $38.000 → "$38.000.-" (como en el mensaje) */
export function pesosMensaje(v: number): string {
  return '$' + v.toLocaleString('es-AR', { maximumFractionDigits: 2 }) + '.-'
}

/**
 * Total aproximado: adultos x tarjeta adultos + niños x tarjeta niños.
 * Las personas son el total; los adultos son personas − niños.
 */
export function totalAproximado(p: Pick<Presupuesto, 'personas' | 'valor_persona' | 'valor_ninos' | 'ninos'>): number | null {
  if (!p.personas || p.valor_persona == null) return null
  const ninos = Math.min(p.ninos ?? 0, p.personas)
  const adultos = p.personas - ninos
  const total = adultos * p.valor_persona + (ninos && p.valor_ninos != null ? ninos * p.valor_ninos : 0)
  return Math.round(total * 100) / 100
}

/** Renglones de precios del mensaje: "Tarjeta Adultos $38.000.-" y, si hay, "Tarjeta Niños (3 a 12 años) $20.000.-". */
export function lineasPrecio(p: Pick<Presupuesto, 'valor_persona' | 'valor_ninos' | 'edad_ninos'>): string[] {
  const lineas: string[] = []
  if (p.valor_persona != null) lineas.push(`Tarjeta Adultos ${pesosMensaje(p.valor_persona)}`)
  if (p.valor_ninos != null) lineas.push(`Tarjeta Niños${p.edad_ninos?.trim() ? ` (${p.edad_ninos.trim()})` : ''} ${pesosMensaje(p.valor_ninos)}`)
  return lineas
}

/** "9 octubre  (100 personas aprox) de 21 a 05 hs" */
export function lineaFecha(p: Pick<Presupuesto, 'fecha' | 'personas' | 'hora_desde' | 'hora_hasta'>): string {
  const partes: string[] = []
  if (p.fecha) partes.push(fechaCorta(p.fecha))
  if (p.personas) partes.push(`(${p.personas} personas aprox)`)
  const desde = p.hora_desde?.trim()
  const hasta = p.hora_hasta?.trim()
  if (desde && hasta) partes.push(`de ${desde} a ${hasta} hs`)
  else if (desde) partes.push(`desde las ${desde} hs`)
  return partes.join(' ')
}

/** El mensaje completo para mandar al cliente (igual formato que el de WhatsApp). */
export function textoPresupuesto(p: Omit<Presupuesto, 'id' | 'notas' | 'estado' | 'evento_id' | 'creado_en' | 'actualizado_en' | 'contacto'>): string {
  const bloques: string[] = []
  const encabezado = [p.lugar?.trim(), p.cliente.trim() + (p.tipo_evento?.trim() ? ` · ${p.tipo_evento.trim()}` : '')].filter(Boolean).join('\n')
  bloques.push(encabezado)
  const fecha = lineaFecha(p)
  if (fecha) bloques.push(fecha)
  for (const s of p.secciones) {
    const titulo = s.titulo.trim()
    const texto = s.texto.trim()
    if (!titulo && !texto) continue
    bloques.push([titulo, texto].filter(Boolean).join('\n\n'))
  }
  const precios = lineasPrecio(p)
  if (precios.length) bloques.push(precios.join('\n'))
  if (p.sena?.trim()) bloques.push(`Seña\n\n${p.sena.trim()}`)
  return bloques.join('\n\n')
}
