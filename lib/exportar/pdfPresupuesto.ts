// PDF propio para los presupuestos: sencillo pero prolijo, para mandar al cliente.
// (Los demás reportes usan el formato de tabla de pdf.ts.)

import { fechaCorta, lineasPrecio, type Presupuesto } from '../calculos/presupuestos'

/** Logo negro en alta resolución (para papel). Si falla, el PDF sale sin logo. */
export async function logo(): Promise<string | null> {
  try {
    const r = await fetch('/logo-hub-negro-hd.png')
    if (!r.ok) return null
    const blob = await r.blob()
    return await new Promise((ok) => {
      const lector = new FileReader()
      lector.onload = () => ok(lector.result as string)
      lector.onerror = () => ok(null)
      lector.readAsDataURL(blob)
    })
  } catch {
    return null
  }
}

export const NEGRO: [number, number, number] = [20, 20, 22]
export const GRIS: [number, number, number] = [110, 110, 115]
export const GRIS_CLARO: [number, number, number] = [244, 244, 246]
export const LINEA: [number, number, number] = [210, 210, 214]

const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado']
/** "2027-03-27" → "Sábado 27 de marzo de 2027" */
export function fechaLarga(iso: string): string {
  const [a, m, d] = iso.split('-').map(Number)
  const dia = DIAS[new Date(a, m - 1, d).getDay()]
  const [, mes] = fechaCorta(iso).split(' ')
  return `${dia.charAt(0).toUpperCase()}${dia.slice(1)} ${d} de ${mes} de ${a}`
}

export async function presupuestoAPdf(p: Presupuesto, opciones: { logo?: string | null } = {}): Promise<Blob> {
  const { jsPDF } = await import('jspdf')
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' })
  const ancho = doc.internal.pageSize.getWidth()
  const alto = doc.internal.pageSize.getHeight()
  const m = 16 // margen
  const util = ancho - m * 2
  const imagen = opciones.logo !== undefined ? opciones.logo : await logo()
  let y = m

  /** Si no entra lo que sigue, pasa a otra hoja. */
  const lugar = (necesario: number) => {
    if (y + necesario > alto - 20) {
      doc.addPage()
      y = m
    }
  }

  // ---------------------------------------------------------- Encabezado: logo + lugar
  if (imagen) doc.addImage(imagen, 'PNG', m, y, 13, 15)
  const xt = imagen ? m + 18 : m
  doc.setFont('helvetica', 'bold').setFontSize(20).setTextColor(...NEGRO)
  doc.text(p.lugar?.trim() || 'HUB', xt, y + 7)
  doc.setFont('helvetica', 'normal').setFontSize(9).setTextColor(...GRIS)
  doc.setCharSpace(0.8)
  doc.text('PRESUPUESTO', xt, y + 13)
  doc.setCharSpace(0)
  y += 19
  doc.setDrawColor(...NEGRO).setLineWidth(0.6).line(m, y, ancho - m, y)
  y += 7

  // ---------------------------------------------------------- Datos del evento
  const datos: [string, string][] = [['Cliente:', p.cliente]]
  if (p.tipo_evento?.trim()) datos.push(['Evento:', p.tipo_evento.trim()])
  if (p.fecha) datos.push(['Fecha:', fechaLarga(p.fecha)])
  if (p.personas) datos.push(['Personas:', `${p.personas} aprox.`])
  if (p.hora_desde?.trim()) datos.push(['Horario:', p.hora_hasta?.trim() ? `de ${p.hora_desde.trim()} a ${p.hora_hasta.trim()} hs` : `desde las ${p.hora_desde.trim()} hs`])

  const altoFila = 6
  const altoCaja = datos.length * altoFila + 6
  doc.setFillColor(...GRIS_CLARO).roundedRect(m, y, util, altoCaja, 2.5, 2.5, 'F')
  let yy = y + 7.5
  // Los valores arrancan después de la etiqueta más larga (así nunca se pisan)
  doc.setFont('helvetica', 'bold').setFontSize(10.5)
  const xValor = m + 6 + Math.max(...datos.map(([e]) => doc.getTextWidth(e))) + 5
  for (const [etiqueta, valor] of datos) {
    doc.setFont('helvetica', 'bold').setFontSize(10.5).setTextColor(...GRIS)
    doc.text(etiqueta, m + 6, yy)
    doc.setFont('helvetica', 'normal').setTextColor(...NEGRO)
    doc.text(valor, xValor, yy)
    yy += altoFila
  }
  y += altoCaja + 7

  // ---------------------------------------------------------- Secciones (barra negra + lista)
  const barra = (titulo: string) => {
    lugar(18)
    doc.setFillColor(...NEGRO).roundedRect(m, y, util, 7, 1.5, 1.5, 'F')
    doc.setFont('helvetica', 'bold').setFontSize(9.5).setTextColor(255, 255, 255)
    doc.setCharSpace(0.6)
    doc.text(titulo.toUpperCase(), m + 4, y + 4.8)
    doc.setCharSpace(0)
    y += 11
  }

  const lista = (texto: string) => {
    const renglones = texto.split('\n')
    for (const crudo of renglones) {
      const linea = crudo.trim()
      if (!linea) {
        y += 2 // renglón vacío: separa opciones
        continue
      }
      // "Opción 1", "Opción 2"… van como subtítulo
      if (/^opci[oó]n\b/i.test(linea)) {
        lugar(8)
        doc.setFont('helvetica', 'bold').setFontSize(10.5).setTextColor(...NEGRO)
        doc.text(linea, m + 2, y)
        y += 5.5
        continue
      }
      const partes = doc.setFont('helvetica', 'normal').setFontSize(10.5).splitTextToSize(linea, util - 12) as string[]
      lugar(partes.length * 4.8 + 0.6)
      doc.setTextColor(...GRIS).text('•', m + 3, y)
      doc.setTextColor(...NEGRO).text(partes, m + 8, y)
      y += partes.length * 4.8 + 0.6
    }
    y += 3.5
  }

  for (const s of p.secciones) {
    if (!s.titulo.trim() && !s.texto.trim()) continue
    barra(s.titulo.trim() || 'Detalle')
    lista(s.texto)
  }

  // ---------------------------------------------------------- Precios (recuadro destacado)
  const precios = lineasPrecio(p)
  if (precios.length) {
    const filas: [string, string][] = []
    if (p.valor_persona != null) filas.push(['Tarjeta adultos:', precios[0].replace(/^Tarjeta Adultos /, '')])
    if (p.valor_ninos != null)
      filas.push([`Tarjeta niños${p.edad_ninos?.trim() ? ` (${p.edad_ninos.trim()})` : ''}:`, precios[precios.length - 1].replace(/^Tarjeta Niños(?: \([^)]*\))? /, '')])
    const altoPrecios = filas.length * 8.5 + 5
    lugar(altoPrecios + 6)
    doc.setDrawColor(...NEGRO).setLineWidth(0.5).roundedRect(m, y, util, altoPrecios, 2.5, 2.5, 'S')
    let yp = y + 8.8
    for (const [etiqueta, valor] of filas) {
      doc.setFont('helvetica', 'normal').setFontSize(12).setTextColor(...NEGRO)
      doc.text(etiqueta, m + 6, yp)
      doc.setFont('helvetica', 'bold').setFontSize(13)
      doc.text(valor, ancho - m - 6, yp, { align: 'right' })
      yp += 8.5
    }
    y += altoPrecios + 7
  }

  // ---------------------------------------------------------- Seña
  // Seña: párrafo dentro de un recuadro gris, bajo su barra
  if (p.sena?.trim()) {
    const parrafo = doc.setFont('helvetica', 'normal').setFontSize(10.5).splitTextToSize(p.sena.trim(), util - 12) as string[]
    const altoSena = parrafo.length * 4.8 + 6
    lugar(altoSena + 12)
    barra('Seña')
    y -= 3
    doc.setFillColor(...GRIS_CLARO).roundedRect(m, y, util, altoSena, 2, 2, 'F')
    doc.setFont('helvetica', 'normal').setFontSize(10.5).setTextColor(...NEGRO).text(parrafo, m + 6, y + 6.2)
    y += altoSena + 4
  }

  // ---------------------------------------------------------- Pie en cada hoja
  const hojas = doc.getNumberOfPages()
  for (let i = 1; i <= hojas; i++) {
    doc.setPage(i)
    doc.setDrawColor(...LINEA).setLineWidth(0.3).line(m, alto - 14, ancho - m, alto - 14)
    doc.setFont('helvetica', 'normal').setFontSize(8.5).setTextColor(...GRIS)
    doc.text(`${p.lugar?.trim() || 'HUB'} · Presupuesto para ${p.cliente}`, m, alto - 9)
    if (hojas > 1) doc.text(`${i} / ${hojas}`, ancho - m, alto - 9, { align: 'right' })
  }

  return doc.output('blob')
}
