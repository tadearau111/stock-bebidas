// Arma los reportes (depósito, faltantes, resumen de evento) en un formato
// común que después se convierte a Excel, PDF o texto para WhatsApp.

import {
  bebidaAbiertaPorArticulo,
  consumido,
  costosDelEvento,
  detalleRetiros,
  formatoBotellas,
  resumirEvento,
  soloBotellas,
  TIPOS_BARRA,
  textoTotalRetiros,
  totalReposiciones,
  tragosRetirados,
  type ArticuloPrecio,
  type TipoBarra,
} from '../calculos/evento'
import { cajaCargada, calcularCaja } from '../calculos/caja'
import { nombreMes, type RenglonResumen } from '../calculos/cajaFuerte'
import { cajaDelEvento, resumirCajeros } from '../calculos/cajeros'
import type { LineaCaja, MesCaja } from '../calculos/cajaGeneral'
import { pesosMensaje, textoPresupuesto, type Presupuesto } from '../calculos/presupuestos'
import { montoEnLetras, totalRecibidoHasta, type Recibo } from '../calculos/recibos'
import { NOMBRE_FORMA, repartir, type ItemAdministracion, type Reparto, type ResumenAdministracion } from '../calculos/administracion'
import type { ResumenMesTareas } from '../calculos/tareas'
import type { Articulo, DetalleEvento } from '../tipos'

export type Celda = string | number | null

export interface Columna {
  titulo: string
  tipo?: 'texto' | 'numero' | 'pesos'
}

export interface Seccion {
  titulo: string
  columnas: Columna[]
  filas: Celda[][]
  total?: Celda[]
  /** En el PDF, no repetir el título arriba de la tabla (el encabezado negro ya lo dice) */
  sinTitulo?: boolean
  /** índices de filas que van en rojo (ej: bajo mínimo) */
  resaltar?: number[]
  nota?: string
}

export interface Reporte {
  titulo: string
  subtitulo: string
  /** datos clave arriba de todo: [["Personas", "120"], ...] */
  datos: [string, string][]
  secciones: Seccion[]
  textoWhatsApp: string
  nombreArchivo: string // sin extensión
  /** PDF con diseño propio (ej. presupuestos). Si no está, se usa el formato de tabla. */
  pdf?: () => Promise<Blob>
}

// ------------------------------------------------------------------ Formatos

const numero = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 2 })
const pesos = new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 2 })
const fechaLarga = new Intl.DateTimeFormat('es-AR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
const fechaHora = new Intl.DateTimeFormat('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })

/** Texto de una celda según su tipo (para PDF y WhatsApp). Los espacios raros se normalizan. */
export function textoCelda(valor: Celda, tipo: Columna['tipo'] = 'texto'): string {
  if (valor == null || valor === '') return '—'
  if (typeof valor === 'number') {
    const t = tipo === 'pesos' ? pesos.format(valor) : numero.format(valor)
    return t.replace(/ | /g, ' ')
  }
  return valor
}

export function slug(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

function fechaEvento(fecha: string) {
  const [a, m, d] = fecha.split('-').map(Number)
  return fechaLarga.format(new Date(a, m - 1, d))
}

const unidadTexto = (u: 'unidad' | 'bolsa', n: number) => (u === 'bolsa' ? (n === 1 ? 'bolsa' : 'bolsas') : 'u.')

// ------------------------------------------------------------------ Depósito

export function reporteDeposito(articulos: Articulo[], local: string, ahora = new Date()): Reporte {
  const activos = articulos.filter((a) => a.activo).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))
  const bajos = activos.filter((a) => a.bajo_minimo)
  const hayPrecios = activos.some((a) => a.precio_costo != null || a.precio_mayorista != null)
  const columnas: Columna[] = [
    { titulo: 'Nombre' },
    { titulo: 'Marca' },
    { titulo: 'Tamaño' },
    { titulo: 'Stock actual', tipo: 'numero' },
    { titulo: 'Stock mínimo', tipo: 'numero' },
    ...(hayPrecios ? [{ titulo: 'Precio costo', tipo: 'pesos' as const }, { titulo: 'Precio mayorista', tipo: 'pesos' as const }] : []),
  ]
  const filas = activos.map((a) => [
    a.nombre,
    a.marca,
    a.tamano,
    a.stock_actual,
    a.stock_minimo,
    ...(hayPrecios ? [a.precio_costo, a.precio_mayorista] : []),
  ])
  const valorizado = activos.reduce((t, a) => t + (a.precio_costo != null ? Math.max(a.stock_actual, 0) * a.precio_costo : 0), 0)

  return {
    titulo: 'Stock del depósito',
    subtitulo: `${local} · ${fechaHora.format(ahora)}`,
    datos: [
      ['Artículos', numero.format(activos.length)],
      ['Por debajo del mínimo', numero.format(bajos.length)],
      ...(hayPrecios ? ([['Stock valorizado a costo', textoCelda(valorizado, 'pesos')]] as [string, string][]) : []),
    ],
    secciones: [
      {
        titulo: 'Artículos',
        columnas,
        filas,
        resaltar: activos.map((a, i) => (a.bajo_minimo ? i : -1)).filter((i) => i >= 0),
        nota: bajos.length ? 'En rojo: por debajo del stock mínimo.' : undefined,
      },
    ],
    textoWhatsApp: [
      `*Stock del depósito* — ${local}`,
      fechaHora.format(ahora).replace(/ | /g, ' '),
      '',
      ...activos.map((a) => `${a.bajo_minimo ? '🔴 ' : ''}${a.nombre}: ${numero.format(a.stock_actual)} ${unidadTexto(a.unidad, a.stock_actual)}`),
    ].join('\n'),
    nombreArchivo: `deposito-${ahora.toISOString().slice(0, 10)}`,
  }
}

// ------------------------------------------------------------------ Faltantes

export function reporteFaltantes(articulos: Articulo[], local: string, ahora = new Date()): Reporte {
  const bajos = articulos
    .filter((a) => a.activo && a.bajo_minimo)
    .sort((a, b) => b.faltante - a.faltante || a.nombre.localeCompare(b.nombre, 'es'))
  const hayCosto = bajos.some((a) => a.precio_costo != null)
  const estimado = bajos.reduce((t, a) => t + (a.precio_costo != null ? a.faltante * a.precio_costo : 0), 0)

  return {
    titulo: 'Lista de faltantes',
    subtitulo: `${local} · ${fechaHora.format(ahora)}`,
    datos: [
      ['Artículos a comprar', numero.format(bajos.length)],
      ...(hayCosto ? ([['Costo estimado de la compra', textoCelda(estimado, 'pesos')]] as [string, string][]) : []),
    ],
    secciones: [
      {
        titulo: 'Qué comprar',
        columnas: [
          { titulo: 'Artículo' },
          { titulo: 'Marca' },
          { titulo: 'Tamaño' },
          { titulo: 'Hay', tipo: 'numero' },
          { titulo: 'Mínimo', tipo: 'numero' },
          { titulo: 'Comprar', tipo: 'numero' },
          ...(hayCosto ? [{ titulo: 'Costo estimado', tipo: 'pesos' as const }] : []),
        ],
        filas: bajos.map((a) => [
          a.nombre,
          a.marca,
          a.tamano,
          a.stock_actual,
          a.stock_minimo,
          a.faltante,
          ...(hayCosto ? [a.precio_costo != null ? a.faltante * a.precio_costo : null] : []),
        ]),
        nota: bajos.length === 0 ? 'No hay artículos por debajo del mínimo.' : '"Comprar" es lo que falta para llegar al stock mínimo.',
      },
    ],
    textoWhatsApp:
      bajos.length === 0
        ? `*Lista de faltantes* — ${local}\nNo hay artículos por debajo del mínimo. ✅`
        : [
            `*Lista de faltantes* — ${local}`,
            '',
            ...bajos.map((a) => `• ${a.nombre}: comprar *${numero.format(a.faltante)}* ${unidadTexto(a.unidad, a.faltante)} (hay ${numero.format(a.stock_actual)})`),
          ].join('\n'),
    nombreArchivo: `faltantes-${ahora.toISOString().slice(0, 10)}`,
  }
}

// ------------------------------------------------------------------ Resumen de evento

export function reporteEvento(detalle: DetalleEvento, articulos: ArticuloPrecio[], opciones: { incluirCostos: boolean }): Reporte {
  const { evento, barras, lineas, retiros, bebidaAbierta } = detalle
  const precios = [...articulos]
  for (const l of lineas) {
    if (!precios.some((p) => p.id === l.articulo_id)) {
      precios.push({ id: l.articulo_id, nombre: l.articulo.nombre, unidad: l.articulo.unidad, precio_costo: null, precio_mayorista: null })
    }
  }
  const lineasCalc = lineas.map((l) => ({
    barra_id: l.barra_id,
    articulo_id: l.articulo_id,
    stock_inicial: l.stock_inicial,
    stock_final: l.stock_final,
    reposiciones: l.reposiciones,
  }))
  const botellas = soloBotellas(retiros)
  const tipo: TipoBarra = evento.tipo_barra ?? 'propia'
  const precio = TIPOS_BARRA[tipo].precio
  const resumen = resumirEvento(lineasCalc, botellas, precios, evento.personas, tipo)
  const costos = costosDelEvento(barras, lineasCalc, botellas, precios, tipo)
  const tragos = tragosRetirados(retiros)
  const abierta = bebidaAbiertaPorArticulo(bebidaAbierta)
  const nombreAbierta = (id: string) => bebidaAbierta.find((b) => b.articulo_id === id)?.articulo?.nombre ?? '¿?'
  const nombreBarra = (id: string) => barras.find((b) => b.id === id)?.nombre ?? 'Barra'

  const secciones: Seccion[] = []

  secciones.push({
    titulo: 'Consumo total por artículo',
    columnas: [
      { titulo: 'Artículo' },
      { titulo: 'Consumido', tipo: 'numero' },
      { titulo: 'Personal', tipo: 'numero' },
      { titulo: 'Cortesías', tipo: 'numero' },
      { titulo: 'Venta estimada', tipo: 'numero' },
      { titulo: 'Por persona', tipo: 'numero' },
    ],
    filas: resumen.filas.map((f) => [
      f.articulo.nombre + (f.pendiente ? ' (falta final)' : ''),
      f.consumido,
      f.retirosPersonal,
      f.cortesias,
      f.ventaEstimada,
      f.porPersona == null ? null : Math.round(f.porPersona * 100) / 100,
    ]),
    resaltar: resumen.filas.map((f, i) => (f.pendiente || f.ventaEstimada < 0 ? i : -1)).filter((i) => i >= 0),
    nota:
      resumen.barrasSinFinal > 0
        ? `Falta cargar el stock final en ${resumen.barrasSinFinal} artículo(s): no se cuentan en el consumo.`
        : 'Venta estimada = Consumido - Retiros de personal - Cortesías.',
  })

  for (const b of barras) {
    const ls = lineas.filter((l) => l.barra_id === b.id)
    if (!opciones.incluirCostos) {
      secciones.push({
        titulo: b.nombre,
        columnas: [
          { titulo: 'Artículo' },
          { titulo: 'Stock inicial', tipo: 'numero' },
          { titulo: 'Reposiciones', tipo: 'numero' },
          { titulo: 'Stock final', tipo: 'numero' },
          { titulo: 'Consumido', tipo: 'numero' },
        ],
        filas: ls.map((l) => [l.articulo.nombre, l.stock_inicial, totalReposiciones(l), l.stock_final, consumido(l)]),
        nota: ls.length === 0 ? 'Sin artículos.' : undefined,
      })
      continue
    }
    // Con precios: la cuenta completa de la barra, de lo consumido al total
    const cb = costos.barras.find((x) => x.barra_id === b.id)
    const filaCosto = (articuloId: string) => cb?.filas.find((f) => f.articulo.id === articuloId)
    secciones.push({
      titulo: b.nombre,
      columnas: [
        { titulo: 'Artículo' },
        { titulo: 'Stock inicial', tipo: 'numero' },
        { titulo: 'Reposiciones', tipo: 'numero' },
        { titulo: 'Stock final', tipo: 'numero' },
        { titulo: 'Consumido', tipo: 'numero' },
        { titulo: precio.charAt(0).toUpperCase() + precio.slice(1), tipo: 'pesos' },
        { titulo: 'Total', tipo: 'pesos' },
      ],
      filas: ls.map((l) => {
        const f = filaCosto(l.articulo_id)
        return [
          l.articulo.nombre,
          l.stock_inicial,
          totalReposiciones(l),
          l.stock_final,
          consumido(l),
          f?.precio ?? null,
          f?.total ?? null,
        ]
      }),
      resaltar: ls.map((l, i) => (l.stock_final == null ? i : -1)).filter((i) => i >= 0),
      total: ls.length ? [`Total ${b.nombre}`, null, null, null, null, null, cb?.total ?? 0] : undefined,
      nota:
        ls.length === 0
          ? 'Sin artículos.'
          : `Consumido = Stock inicial + Reposiciones - Stock final. Total = Consumido x ${precio} (${TIPOS_BARRA[tipo].nombre.toLowerCase()}).` +
            (ls.some((l) => l.stock_final == null) ? ' En rojo: falta el stock final (no se cuenta).' : ''),
    })
  }

  const personal = detalleRetiros(retiros, 'personal')
  const cortesias = detalleRetiros(retiros, 'cortesia')
  for (const [titulo, d] of [
    ['Retiros de personal', personal],
    ['Cortesías', cortesias],
  ] as const) {
    if (d.cantidadRetiros === 0) continue
    secciones.push({
      titulo,
      columnas: [{ titulo: 'Quién retiró' }, { titulo: 'Qué' }, { titulo: 'Cantidad', tipo: 'numero' }, { titulo: 'Medida' }, { titulo: 'Barra' }, { titulo: 'Hora' }],
      filas: d.lista.map((r) => [
        r.retirado_por,
        r.articulo?.nombre ?? r.trago?.nombre ?? '¿?',
        r.cantidad,
        r.trago_id ? (r.cantidad === 1 ? 'vaso' : 'vasos') : unidadTexto(r.articulo?.unidad ?? 'unidad', r.cantidad),
        nombreBarra(r.barra_id),
        fechaHora.format(new Date(r.hora)).replace(/\u00a0|\u202f/g, ' '),
      ]),
      total: [`Total: ${d.cantidadRetiros} ${d.cantidadRetiros === 1 ? 'retiro' : 'retiros'}`, null, null, textoTotalRetiros(d), null, null],
    })
  }

  if (tragos.length > 0) {
    secciones.push({
      titulo: 'Tragos y vasos retirados',
      columnas: [{ titulo: 'Trago / vaso' }, { titulo: 'Personal', tipo: 'numero' }, { titulo: 'Cortesía', tipo: 'numero' }, { titulo: 'Total vasos', tipo: 'numero' }],
      filas: tragos.map((t) => [t.nombre, t.personal, t.cortesia, t.vasos]),
      nota: 'Informativo: salen de las botellas de las barras.',
    })
  }

  if (abierta.size > 0) {
    secciones.push({
      titulo: 'Bebida abierta',
      columnas: [{ titulo: 'Artículo' }, { titulo: 'Botellas' }],
      filas: [...abierta.entries()]
        .sort((a, b) => nombreAbierta(a[0]).localeCompare(nombreAbierta(b[0]), 'es'))
        .map(([id, n]) => [nombreAbierta(id), formatoBotellas(n)]),
      nota: 'Solo informativa: no sale del depósito.',
    })
  }

  // Caja (si se cargó algo): los mismos números que la pestaña Caja (con cajeros, Barras es la suma de las cajas)
  const { datos: c } = cajaDelEvento(detalle)
  const hayCaja = cajaCargada(c, detalle.gastos)
  const caja = calcularCaja(c, detalle.gastos)
  if (hayCaja) {
    secciones.push({
      titulo: 'Caja',
      columnas: [{ titulo: 'Concepto' }, { titulo: 'Monto', tipo: 'pesos' }],
      filas: [
        ['Barras · Efectivo real', c.efectivo_real],
        ['Barras · Efectivo sistema', c.efectivo_sistema],
        ['Barras · Diferencia efectivo', caja.diferenciaEfectivo],
        ['Barras · Cierre de lotes', c.cierre_lotes],
        ['Barras · Tarjetas sistema', c.tarjetas_sistema],
        ['Barras · Diferencia tarjetas', caja.diferenciaTarjetas],
        ['VENTA TOTAL CAJA (barras)', caja.ventaCaja],
        ['Boletería · Efectivo real', c.boleteria_efectivo],
        ['Boletería · Cierre de lotes', c.boleteria_lotes],
        ['TOTAL BOLETERÍA', caja.totalBoleteria],
        ['Guardarropas · Efectivo real', c.guardarropas_efectivo],
        ['Guardarropas · Cierre de lotes', c.guardarropas_lotes],
        ['TOTAL GUARDARROPAS', caja.totalGuardarropas],
        ['GASTOS TOTALES', caja.totalGastos],
        ['Cambio disponible próxima caja', c.cambio_proxima_caja],
        ['RETIRO A CAJA FUERTE', caja.retiroCajaFuerte],
      ],
      resaltar: [
        ...(caja.diferenciaEfectivo < 0 ? [2] : []),
        ...(caja.diferenciaTarjetas < 0 ? [5] : []),
        ...(caja.retiroCajaFuerte < 0 ? [15] : []),
      ],
      total: ['VENTA TOTAL + BOLETERÍA + GUARDARROPAS', caja.ventaTotalGeneral],
      nota:
        `Vasos no devueltos: ${c.vasos_no_devueltos ?? 0}. ` +
        'Diferencia = real - sistema (negativo: falta plata). Retiro a caja fuerte = efectivo real (barras + boletería + guardarropas) - gastos - cambio para la próxima caja.',
    })
    if (detalle.gastos.length) {
      secciones.push({
        titulo: 'Gastos de la noche',
        columnas: [{ titulo: 'Detalle' }, { titulo: 'Monto', tipo: 'pesos' }, { titulo: 'Hora' }],
        filas: detalle.gastos.map((g) => [g.detalle, g.monto, fechaHora.format(new Date(g.hora)).replace(/\u00a0|\u202f/g, ' ')]),
        total: ['Total gastos', caja.totalGastos, null],
      })
    }
  }

  // Cajeros: retiros de la noche y cierre de cada caja (solo control)
  const cajeros = resumirCajeros(detalle.cajeros ?? [], detalle.retirosCajeros ?? [])
  const hayCierre = cajeros.cajeros.some((c) => c.efectivoSistema != null || c.tarjetasSistema != null || c.cierreLotes != null)
  if (cajeros.cantidad || hayCierre) {
    secciones.push({
      titulo: 'Cajeros: resumen de las cajas',
      columnas: [
        { titulo: 'Cajero' },
        { titulo: 'Efectivo real (retirado)', tipo: 'pesos' },
        { titulo: 'Efectivo sistema', tipo: 'pesos' },
        { titulo: 'Dif. efectivo', tipo: 'pesos' },
        { titulo: 'Cierre de lotes', tipo: 'pesos' },
        { titulo: 'Tarjetas sistema', tipo: 'pesos' },
        { titulo: 'Dif. tarjetas', tipo: 'pesos' },
      ],
      filas: cajeros.cajeros.map((c) => [c.cajero.nombre, c.total, c.efectivoSistema, c.diferenciaEfectivo, c.cierreLotes, c.tarjetasSistema, c.diferenciaTarjetas]),
      resaltar: cajeros.cajeros.map((c, i) => ((c.diferenciaEfectivo ?? 0) < 0 || (c.diferenciaTarjetas ?? 0) < 0 ? i : -1)).filter((i) => i >= 0),
      total: ['Total', cajeros.total, cajeros.efectivoSistema, cajeros.diferenciaEfectivo, cajeros.cierreLotes, cajeros.tarjetasSistema, cajeros.diferenciaTarjetas],
      nota: 'El total de todas las cajas es lo que pasa solo al bloque Barras de la Caja (salvo en eventos cargados a mano). Efectivo real = total retirado al cajero en la noche. Diferencia = real - sistema (negativo: falta plata).',
    })
  }
  if (cajeros.cantidad) {
    secciones.push({
      titulo: 'Retiros a cajeros',
      columnas: [{ titulo: 'Cajero' }, { titulo: 'Hora' }, { titulo: 'Notas' }, { titulo: 'Monto', tipo: 'pesos' }],
      filas: cajeros.cajeros.flatMap((c) =>
        c.retiros.map((r) => [c.cajero.nombre, fechaHora.format(new Date(r.hora)).replace(/\u00a0|\u202f/g, ' '), r.notas ?? '', r.monto] as Celda[]),
      ),
      total: ['Total retirado a cajeros', null, null, cajeros.total],
    })
  }

  const datos: [string, string][] = [
    ['Fecha', fechaEvento(evento.fecha)],
    ['Personas', numero.format(evento.personas)],
    ['Barras', numero.format(barras.length)],
    ['Retiros de personal', personal.cantidadRetiros ? `${personal.cantidadRetiros} (${textoTotalRetiros(personal)})` : '0'],
    ['Cortesías', cortesias.cantidadRetiros ? `${cortesias.cantidadRetiros} (${textoTotalRetiros(cortesias)})` : '0'],
  ]
  if (opciones.incluirCostos) {
    // El total de cada barra está en la última columna de su tabla; acá va el total general
    datos.push(['Tipo de barra', `${TIPOS_BARRA[tipo].nombre} (${precio})`], [`Total a ${precio}`, textoCelda(costos.total, 'pesos')])
    if (costos.sinPrecio.length) datos.push([`Sin ${precio} (no se suman)`, costos.sinPrecio.join(', ')])
  }
  if (hayCaja) {
    datos.push(['Venta total + boletería + guardarropas', textoCelda(caja.ventaTotalGeneral, 'pesos')], ['Retiro a caja fuerte', textoCelda(caja.retiroCajaFuerte, 'pesos')])
  }

  const lineasWa = [
    `*${evento.nombre}*`,
    `${fechaEvento(evento.fecha)} · ${numero.format(evento.personas)} personas`,
    '',
    '*Consumo total*',
    ...resumen.filas.map(
      (f) =>
        `• ${f.articulo.nombre}: ${numero.format(f.consumido)} ${unidadTexto(f.articulo.unidad, f.consumido)}` +
        (f.retirosPersonal + f.cortesias > 0 ? ` (venta ${numero.format(f.ventaEstimada)})` : '') +
        (f.pendiente ? ' ⚠ falta final' : ''),
    ),
  ]
  for (const [titulo, d] of [
    ['Retiros de personal', personal],
    ['Cortesías', cortesias],
  ] as const) {
    if (d.cantidadRetiros === 0) continue
    lineasWa.push('', `*${titulo}* (${textoTotalRetiros(d)})`)
    for (const r of d.lista) {
      const cuanto = r.trago_id ? `${r.cantidad} ${r.cantidad === 1 ? 'vaso' : 'vasos'}` : `${r.cantidad} ${unidadTexto(r.articulo?.unidad ?? 'unidad', r.cantidad)}`
      lineasWa.push(`• ${r.retirado_por}: ${r.articulo?.nombre ?? r.trago?.nombre} ${cuanto}`)
    }
  }
  if (abierta.size) lineasWa.push(`Bebida abierta: ${[...abierta.entries()].map(([id, n]) => `${nombreAbierta(id)} ${formatoBotellas(n)}`).join(', ')}`)
  if (opciones.incluirCostos) {
    lineasWa.push('', `${TIPOS_BARRA[tipo].nombre}`, `*Total a ${precio}:* ${textoCelda(costos.total, 'pesos')}`)
  }

  if (hayCaja || cajeros.cajeros.length) {
    const $ = (v: number | null | undefined) => textoCelda(v ?? 0, 'pesos')
    const dif = (v: number | null) => (v == null ? 'falta sistema' : v === 0 ? 'coincide' : v > 0 ? `sobran ${$(v)}` : `faltan ${$(-v)}`)
    lineasWa.push(
      '',
      '*CAJA*',
      '*Barras*',
      `Efectivo real: ${$(c.efectivo_real)} · Sistema: ${$(c.efectivo_sistema)} (${dif(caja.diferenciaEfectivo)})`,
      `Cierre de lotes: ${$(c.cierre_lotes)} · Tarjetas sistema: ${$(c.tarjetas_sistema)} (${dif(caja.diferenciaTarjetas)})`,
      `*Venta total caja (barras):* ${$(caja.ventaCaja)}`,
    )
    lineasWa.push(
      '',
      `*Boletería:* ${$(caja.totalBoleteria)} (efectivo ${$(c.boleteria_efectivo)} + lotes ${$(c.boleteria_lotes)})`,
      `*Guardarropas:* ${$(caja.totalGuardarropas)} (efectivo ${$(c.guardarropas_efectivo)} + lotes ${$(c.guardarropas_lotes)})`,
      '',
      `*Gastos de la noche:* ${$(caja.totalGastos)}`,
      ...detalle.gastos.map((g) => `• ${g.detalle}: ${$(g.monto)}`),
      '',
      `Cambio próxima caja: ${$(c.cambio_proxima_caja)} · Vasos no devueltos: ${c.vasos_no_devueltos ?? 0}`,
      `*Venta total + boletería + guardarropas:* ${$(caja.ventaTotalGeneral)}`,
      `*Retiro a caja fuerte:* ${$(caja.retiroCajaFuerte)} (efectivo real ${$(caja.efectivoTotal)} − gastos ${$(caja.totalGastos)}${c.cambio_proxima_caja ? ` − cambio ${$(c.cambio_proxima_caja)}` : ''})`,
    )
  }

  return {
    titulo: evento.nombre,
    subtitulo: `Resumen del evento · ${fechaEvento(evento.fecha)}`,
    datos,
    secciones,
    textoWhatsApp: lineasWa.join('\n'),
    nombreArchivo: `evento-${slug(evento.nombre)}-${evento.fecha}`,
  }
}

// ------------------------------------------------------------------ Caja fuerte: resumen mensual

export function reporteCajaFuerteMes(
  m: { anio: number; mes: number; saldo_inicial: number; efectivo: number; gastos: number; retiros: number; ingresos: number; pagos?: number; saldo_final: number; renglones: RenglonResumen[] },
  local: string,
  estado: string,
): Reporte {
  const nombre = `${nombreMes(m.mes)} ${m.anio}`
  const fecha = (f: string) => (f.length === 10 ? f.split('-').reverse().join('/') : f.slice(0, 10).split('-').reverse().join('/') + ' ' + f.slice(11, 16))
  return {
    titulo: `Caja fuerte · ${nombre}`,
    subtitulo: `${local} · ${estado}`,
    datos: [
      ['Saldo al empezar el mes', textoCelda(m.saldo_inicial, 'pesos')],
      ['Saldo al cierre del mes', textoCelda(m.saldo_final, 'pesos')],
    ],
    secciones: [
      {
        titulo: 'Resumen del mes',
        columnas: [{ titulo: 'Concepto' }, { titulo: 'Monto', tipo: 'pesos' }],
        filas: [
          ['Saldo al empezar el mes', m.saldo_inicial],
          ['+ Efectivo real de eventos', m.efectivo],
          ['- Gastos de eventos', m.gastos],
          ['- Retiros', m.retiros],
          ['+ Ingresos manuales', m.ingresos],
          ['- Pagos de tareas', m.pagos ?? 0],
        ],
        total: ['= Saldo al cierre del mes', m.saldo_final],
      },
      {
        titulo: 'Movimientos',
        columnas: [{ titulo: 'Fecha' }, { titulo: 'Concepto' }, { titulo: 'Detalle' }, { titulo: 'Monto', tipo: 'pesos' }, { titulo: 'Saldo', tipo: 'pesos' }],
        filas: m.renglones.map((r) => [fecha(r.fecha), r.titulo, r.detalle, r.monto, r.saldo]),
        resaltar: m.renglones.map((r, i) => (r.monto < 0 ? i : -1)).filter((i) => i >= 0),
        nota: m.renglones.length === 0 ? 'Sin movimientos en el mes.' : 'En rojo: lo que salió de la caja fuerte (gastos, retiros y pagos).',
      },
      ...(m.renglones.some((r) => r.items?.length)
        ? [
            {
              titulo: 'Detalle de gastos',
              columnas: [{ titulo: 'Fecha' }, { titulo: 'Evento' }, { titulo: 'Para qué fue' }, { titulo: 'Monto', tipo: 'pesos' as const }],
              filas: m.renglones.flatMap((r) => (r.items ?? []).map((g) => [fecha(r.fecha), r.detalle, g.detalle, g.monto] as Celda[])),
              total: ['Total gastos', null, null, m.gastos] as Celda[],
            },
          ]
        : []),
    ],
    textoWhatsApp: [
      `*Caja fuerte · ${nombre}*`,
      `Saldo al empezar: ${textoCelda(m.saldo_inicial, 'pesos')}`,
      `+ Efectivo de eventos: ${textoCelda(m.efectivo, 'pesos')}`,
      `− Gastos de eventos: ${textoCelda(m.gastos, 'pesos')}`,
      ...m.renglones.flatMap((r) => (r.items ?? []).map((g) => `   • ${r.detalle}: ${g.detalle} ${textoCelda(g.monto, 'pesos')}`)),
      `− Retiros: ${textoCelda(m.retiros, 'pesos')}`,
      `+ Ingresos: ${textoCelda(m.ingresos, 'pesos')}`,
      `− Pagos de tareas: ${textoCelda(m.pagos ?? 0, 'pesos')}`,
      `*Saldo al cierre: ${textoCelda(m.saldo_final, 'pesos')}*`,
    ].join('\n'),
    nombreArchivo: `caja-fuerte-${m.anio}-${String(m.mes).padStart(2, '0')}`,
  }
}

// ------------------------------------------------------------------ Tareas de la semana

export function reporteTareasMes(anio: number, mes: number, r: ResumenMesTareas, local: string, estado: string): Reporte {
  const nombre = `${nombreMes(mes)} ${anio}`
  const dma = (f: string) => f.slice(0, 10).split('-').reverse().join('/')
  const horas = (h: number | null | undefined) => (h ? h.toLocaleString('es-AR', { maximumFractionDigits: 2 }) : '')
  return {
    titulo: `Tareas · ${nombre}`,
    subtitulo: `${local} · ${estado}`,
    datos: [
      ['Total pagado', textoCelda(r.total, 'pesos')],
      ['Pagos', String(r.pagos.length)],
      ...(r.horas ? ([['Horas trabajadas', horas(r.horas)]] as [string, string][]) : []),
    ],
    secciones: [
      {
        titulo: 'Por persona',
        columnas: [{ titulo: 'Persona' }, { titulo: 'Pagos', tipo: 'numero' }, { titulo: 'Horas', tipo: 'numero' }, { titulo: 'Total', tipo: 'pesos' }],
        filas: r.porPersona.map((p) => [p.persona, p.pagos, p.horas || null, p.total]),
        total: ['Total', r.pagos.length, r.horas || null, r.total],
        nota: r.pagos.length === 0 ? 'Sin pagos en el mes.' : undefined,
      },
      {
        titulo: 'Por semana',
        columnas: [{ titulo: 'Semana' }, { titulo: 'Pagos', tipo: 'numero' }, { titulo: 'Horas', tipo: 'numero' }, { titulo: 'Total', tipo: 'pesos' }],
        filas: r.porSemana.map((s) => [`${dma(s.desde)} al ${dma(s.hasta)}`, s.pagos, s.horas || null, s.total]),
        total: ['Total', r.pagos.length, r.horas || null, r.total],
      },
      {
        titulo: 'Detalle de pagos',
        columnas: [{ titulo: 'Día' }, { titulo: 'Persona' }, { titulo: 'Tareas' }, { titulo: 'Horas', tipo: 'numero' }, { titulo: 'Monto', tipo: 'pesos' }],
        filas: r.pagos.map((p) => [dma(p.fecha), p.persona, p.tareas, p.horas, p.monto]),
        total: ['Total', null, null, r.horas || null, r.total],
      },
    ],
    textoWhatsApp: [
      `*Tareas · ${nombre}*`,
      ...r.porPersona.map((p) => `${p.persona}: ${textoCelda(p.total, 'pesos')}${p.horas ? ` · ${horas(p.horas)} h` : ''}`),
      `*Total pagado: ${textoCelda(r.total, 'pesos')}*`,
    ].join('\n'),
    nombreArchivo: `tareas-${anio}-${String(mes).padStart(2, '0')}`,
  }
}

// ------------------------------------------------------------------ Administración del evento

export function reporteAdministracion(evento: { nombre: string; fecha: string }, r: ResumenAdministracion, reparto?: Reparto | null): Reporte {
  const pct = (v: number) => `${v.toLocaleString('es-AR', { maximumFractionDigits: 2 })}%`
  const partes = reparto ? repartir(r.resultado, reparto.porcentaje) : null
  const otraParte = reparto?.otra_parte?.trim() || 'Otra parte'
  const $ = (v: number) => textoCelda(v, 'pesos')
  const cant = (v: number) => Number(v).toLocaleString('es-AR', { maximumFractionDigits: 4 })
  const columnas: Columna[] = [
    { titulo: 'Concepto' },
    { titulo: 'Cantidad', tipo: 'numero' },
    { titulo: 'Precio', tipo: 'pesos' },
    { titulo: 'Total', tipo: 'pesos' },
    { titulo: 'Detalle' },
  ]
  // La forma de pago solo aparece si se aclaró en esa fila
  const aclaracion = (i: ItemAdministracion) => [i.forma_pago ? NOMBRE_FORMA[i.forma_pago] : '', i.detalle ?? ''].filter(Boolean).join(' · ')
  const fila = (i: ItemAdministracion): Celda[] => [i.concepto, Number(i.cantidad), Number(i.precio), Number(i.monto), aclaracion(i)]
  const linea = (i: ItemAdministracion) =>
    `• ${i.concepto}${Number(i.cantidad) !== 1 ? ` (${cant(i.cantidad)} x ${$(Number(i.precio))})` : ''}: ${$(Number(i.monto))}${i.forma_pago ? ` · ${NOMBRE_FORMA[i.forma_pago]}` : ''}`
  return {
    titulo: `Admin. final evento · ${evento.nombre}`,
    subtitulo: `Ventas y costos reales · ${fechaEvento(evento.fecha)}`,
    datos: [
      ['Total ventas', $(r.totalVentas)],
      ['Total costos', $(r.totalCostos)],
      ['Resultado', $(r.resultado)],
      ...(reparto && partes
        ? ([
            [`Nosotros (${pct(reparto.porcentaje)})`, $(partes.nuestro)],
            [`${otraParte} (${pct(partes.porcentajeOtro)})`, $(partes.otro)],
          ] as [string, string][])
        : []),
    ],
    secciones: [
      { titulo: 'Ventas reales', columnas, filas: r.ventas.map(fila), total: ['TOTAL VENTAS', null, null, r.totalVentas, null], nota: r.ventas.length ? undefined : 'Sin ventas cargadas.' },
      { titulo: 'Costos reales', columnas, filas: r.costos.map(fila), total: ['TOTAL COSTOS', null, null, r.totalCostos, null], nota: r.costos.length ? undefined : 'Sin costos cargados.' },
      {
        titulo: 'Resultado',
        columnas: [{ titulo: 'Concepto' }, { titulo: 'Monto', tipo: 'pesos' }],
        filas: [
          ['Total ventas', r.totalVentas],
          ['Total costos', r.totalCostos],
          ['RESULTADO', r.resultado],
          ...(reparto && partes
            ? ([
                [`Nosotros (${pct(reparto.porcentaje)})`, partes.nuestro],
                [`${otraParte} (${pct(partes.porcentajeOtro)})`, partes.otro],
              ] as Celda[][])
            : []),
        ],
        resaltar: [r.resultado < 0 ? 2 : -1, partes && partes.nuestro < 0 ? 3 : -1, partes && partes.otro < 0 ? 4 : -1].filter((i) => i >= 0),
        nota: reparto ? 'Reparto del resultado según el porcentaje acordado para este evento. Si es negativo, es la pérdida que le toca cubrir a cada parte.' : undefined,
      },
    ],
    textoWhatsApp: [
      `*Admin. final evento · ${evento.nombre}*`,
      fechaEvento(evento.fecha),
      '',
      '*VENTAS REALES*',
      ...r.ventas.map(linea),
      `*Total ventas:* ${$(r.totalVentas)}`,
      '',
      '*COSTOS REALES*',
      ...r.costos.map(linea),
      `*Total costos:* ${$(r.totalCostos)}`,
      '',
      `*RESULTADO: ${$(r.resultado)}*`,
      ...(reparto && partes ? ['', `Nosotros (${pct(reparto.porcentaje)}): ${$(partes.nuestro)}`, `${otraParte} (${pct(partes.porcentajeOtro)}): ${$(partes.otro)}`] : []),
    ].join('\n'),
    nombreArchivo: `admin-final-evento-${slug(evento.nombre)}-${evento.fecha}`,
  }
}

// ------------------------------------------------------------------ Caja (menú principal): mes a mes

export function reporteCajaMes(m: MesCaja, local: string): Reporte {
  const nombre = `${nombreMes(m.mes)} ${m.anio}`
  const $ = (v: number) => textoCelda(v, 'pesos')
  const origen = (l: LineaCaja) => (l.origen === 'evento' ? 'Evento' : l.origen === 'tareas' ? 'Tareas semana' : 'A mano')
  const columnas: Columna[] = [{ titulo: 'Fecha' }, { titulo: 'Concepto' }, { titulo: 'Detalle' }, { titulo: 'Origen' }, { titulo: 'Monto', tipo: 'pesos' }]
  const fila = (l: LineaCaja): Celda[] => [l.fecha.split('-').reverse().join('/'), l.concepto, l.detalle ?? '', origen(l), l.monto]
  return {
    titulo: `Caja · ${nombre}`,
    subtitulo: `${local} · Ingresos y egresos del mes`,
    datos: [
      ['Total ingresos', $(m.totalIngresos)],
      ['Total egresos', $(m.totalEgresos)],
      ['Resultado del mes', $(m.resultado)],
    ],
    secciones: [
      { titulo: 'Ingresos', columnas, filas: m.ingresos.map(fila), total: ['TOTAL INGRESOS', null, null, null, m.totalIngresos], nota: m.ingresos.length ? undefined : 'Sin ingresos.' },
      { titulo: 'Egresos', columnas, filas: m.egresos.map(fila), total: ['TOTAL EGRESOS', null, null, null, m.totalEgresos], nota: m.egresos.length ? undefined : 'Sin egresos.' },
      {
        titulo: 'Resultado del mes',
        columnas: [{ titulo: 'Concepto' }, { titulo: 'Monto', tipo: 'pesos' }],
        filas: [
          ['Total ingresos', m.totalIngresos],
          ['Total egresos', m.totalEgresos],
        ],
        total: ['RESULTADO', m.resultado],
        nota: 'Eventos: según "Admin. final evento" de cada uno (con reparto, solo nuestra parte). Tareas semana: pagos al personal por semana.',
      },
    ],
    textoWhatsApp: [
      `*Caja · ${nombre}*`,
      '',
      '*INGRESOS*',
      ...m.ingresos.map((l) => `• ${l.concepto}${l.detalle ? ` (${l.detalle})` : ''}: ${$(l.monto)}`),
      `*Total ingresos:* ${$(m.totalIngresos)}`,
      '',
      '*EGRESOS*',
      ...m.egresos.map((l) => `• ${l.concepto}${l.detalle ? ` (${l.detalle})` : ''}: ${$(l.monto)}`),
      `*Total egresos:* ${$(m.totalEgresos)}`,
      '',
      `*RESULTADO DEL MES: ${$(m.resultado)}*`,
    ].join('\n'),
    nombreArchivo: `caja-${m.anio}-${String(m.mes).padStart(2, '0')}`,
  }
}

// ------------------------------------------------------------------ Presupuesto

export function reportePresupuesto(p: Presupuesto): Reporte {
  const datos: [string, string][] = [['Cliente', p.cliente]]
  if (p.tipo_evento) datos.push(['Evento', p.tipo_evento])
  if (p.fecha) datos.push(['Fecha', fechaEvento(p.fecha)])
  if (p.personas) datos.push(['Personas', `${p.personas} aprox`])
  if (p.hora_desde) datos.push(['Horario', p.hora_hasta ? `de ${p.hora_desde} a ${p.hora_hasta} hs` : `desde las ${p.hora_desde} hs`])
  if (p.valor_persona != null) datos.push(['Tarjeta adultos', pesosMensaje(p.valor_persona)])
  if (p.valor_ninos != null) datos.push([`Tarjeta niños${p.edad_ninos?.trim() ? ` (${p.edad_ninos.trim()})` : ''}`, pesosMensaje(p.valor_ninos)])
  return {
    titulo: `Presupuesto · ${p.cliente}`,
    subtitulo: [p.lugar, p.fecha ? fechaEvento(p.fecha) : null].filter(Boolean).join(' · '),
    datos,
    secciones: p.secciones
      .filter((s) => s.titulo.trim() || s.texto.trim())
      .map((s) => ({
        titulo: s.titulo.trim() || ' ',
        sinTitulo: true,
        columnas: [{ titulo: s.titulo.trim() || 'Detalle' }],
        filas: s.texto
          .split('\n')
          .map((l) => l.trim())
          .filter(Boolean)
          .map((l) => [l] as Celda[]),
      }))
      .concat(
        p.sena?.trim()
          ? [{ titulo: 'Seña', sinTitulo: true, columnas: [{ titulo: 'Seña' }], filas: p.sena.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => [l] as Celda[]) }]
          : [],
      ),
    textoWhatsApp: textoPresupuesto(p),
    pdf: async () => (await import('./pdfPresupuesto')).presupuestoAPdf(p),
    nombreArchivo: `presupuesto-${slug(p.cliente)}${p.fecha ? `-${p.fecha}` : ''}`,
  }
}

// ------------------------------------------------------------------ Recibo de dinero

export function reporteRecibo(p: Presupuesto, r: Recibo, recibos: Recibo[]): Reporte {
  const total = recibos.length > 1 ? totalRecibidoHasta(recibos, r) : null
  const quien = r.recibido_de?.trim() || p.cliente
  const pagoTexto = r.forma_pago === 'efectivo' ? 'Efectivo' : `Transferencia${r.alias?.trim() ? ` (alias ${r.alias.trim()})` : ''}`
  const numero = String(r.numero).padStart(4, '0')
  const datos: [string, string][] = [
    ['Recibí de', quien],
    ['Monto', textoCelda(r.monto, 'pesos')],
    ['Forma de pago', pagoTexto],
  ]
  if (r.concepto?.trim()) datos.push(['Concepto', r.concepto.trim()])
  if (p.fecha) datos.push(['Fecha del evento', fechaEvento(p.fecha)])
  return {
    titulo: `Recibo Nº ${numero} · ${quien}`,
    subtitulo: [p.lugar, r.fecha.split('-').reverse().join('/')].filter(Boolean).join(' · '),
    datos,
    secciones: [],
    textoWhatsApp: [
      `*${p.lugar?.trim() || 'HUB'} · Recibo Nº ${numero}*`,
      `Fecha: ${r.fecha.split('-').reverse().join('/')}`,
      '',
      `Recibí de ${quien} la suma de *${textoCelda(r.monto, 'pesos')}* (${montoEnLetras(r.monto)})${r.concepto?.trim() ? ` en concepto de ${r.concepto.trim().toLowerCase()}` : ''}.`,
      `Forma de pago: ${pagoTexto}`,
      ...(total != null ? [`Total recibido a la fecha: ${textoCelda(total, 'pesos')}`] : []),
      '',
      `Evento: ${[p.tipo_evento, p.fecha ? fechaEvento(p.fecha) : null, p.personas ? `${p.personas} personas` : null].filter(Boolean).join(' · ')}`,
    ].join('\n'),
    pdf: async () => (await import('./pdfRecibo')).reciboAPdf(p, r, total),
    nombreArchivo: `recibo-${numero}-${slug(quien)}`,
  }
}
