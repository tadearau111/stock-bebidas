// PDF del recibo de dinero: mismo estilo que el presupuesto.

import type { Presupuesto } from '../calculos/presupuestos'
import { montoEnLetras, type Recibo } from '../calculos/recibos'
import { GRIS, GRIS_CLARO, LINEA, NEGRO, fechaLarga, logo } from './pdfPresupuesto'

const pesos = (v: number) => '$ ' + v.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

export async function reciboAPdf(p: Presupuesto, r: Recibo, totalHastaAhora: number | null, opciones: { logo?: string | null } = {}): Promise<Blob> {
  const { jsPDF } = await import('jspdf')
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' })
  const ancho = doc.internal.pageSize.getWidth()
  const alto = doc.internal.pageSize.getHeight()
  const m = 16
  const util = ancho - m * 2
  const imagen = opciones.logo !== undefined ? opciones.logo : await logo()
  let y = m

  // ---------------------------------------------------------- Encabezado: logo + lugar · Nº y fecha
  if (imagen) doc.addImage(imagen, 'PNG', m, y, 13, 15)
  const xt = imagen ? m + 18 : m
  doc.setFont('helvetica', 'bold').setFontSize(20).setTextColor(...NEGRO)
  doc.text(p.lugar?.trim() || 'HUB', xt, y + 7)
  doc.setFont('helvetica', 'normal').setFontSize(9).setTextColor(...GRIS)
  doc.setCharSpace(0.8)
  doc.text('RECIBO', xt, y + 13)
  doc.setCharSpace(0)
  doc.setFont('helvetica', 'bold').setFontSize(13).setTextColor(...NEGRO)
  doc.text(`Nº ${String(r.numero).padStart(4, '0')}`, ancho - m, y + 7, { align: 'right' })
  doc.setFont('helvetica', 'normal').setFontSize(10).setTextColor(...GRIS)
  doc.text(`Fecha: ${r.fecha.split('-').reverse().join('/')}`, ancho - m, y + 13, { align: 'right' })
  y += 19
  doc.setDrawColor(...NEGRO).setLineWidth(0.6).line(m, y, ancho - m, y)
  y += 12

  // ---------------------------------------------------------- Texto principal
  const quien = r.recibido_de?.trim() || p.cliente
  const frase = `Recibí de ${quien} la suma de ${montoEnLetras(r.monto)}${r.concepto?.trim() ? `, en concepto de ${r.concepto.trim().toLowerCase()}` : ''}${p.tipo_evento?.trim() ? ` para el evento "${p.tipo_evento.trim()}"` : ''}${p.fecha ? ` del día ${fechaLarga(p.fecha).toLowerCase()}` : ''}.`
  doc.setFont('helvetica', 'normal').setFontSize(12).setTextColor(...NEGRO)
  const lineas = doc.splitTextToSize(frase, util) as string[]
  doc.text(lineas, m, y)
  y += lineas.length * 6.2 + 6

  // ---------------------------------------------------------- Monto destacado
  doc.setDrawColor(...NEGRO).setLineWidth(0.5).roundedRect(m, y, util, 16, 2.5, 2.5, 'S')
  doc.setFont('helvetica', 'normal').setFontSize(11).setTextColor(...GRIS)
  doc.text('Monto recibido', m + 6, y + 10)
  doc.setFont('helvetica', 'bold').setFontSize(17).setTextColor(...NEGRO)
  doc.text(pesos(r.monto), ancho - m - 6, y + 10.6, { align: 'right' })
  y += 24

  // ---------------------------------------------------------- Pago y evento
  const filas = (titulo: string, datos: [string, string][]) => {
    doc.setFillColor(...NEGRO).roundedRect(m, y, util, 7, 1.5, 1.5, 'F')
    doc.setFont('helvetica', 'bold').setFontSize(9.5).setTextColor(255, 255, 255)
    doc.setCharSpace(0.6)
    doc.text(titulo.toUpperCase(), m + 4, y + 4.8)
    doc.setCharSpace(0)
    y += 9
    const altoCaja = datos.length * 6 + 5
    doc.setFillColor(...GRIS_CLARO).roundedRect(m, y, util, altoCaja, 2, 2, 'F')
    let yy = y + 6.8
    // Los valores arrancan después de la etiqueta más larga (así nunca se pisan)
    doc.setFont('helvetica', 'bold').setFontSize(10.5)
    const xValor = m + 6 + Math.max(...datos.map(([e]) => doc.getTextWidth(e))) + 5
    for (const [etiqueta, valor] of datos) {
      doc.setFont('helvetica', 'bold').setFontSize(10.5).setTextColor(...GRIS)
      doc.text(etiqueta, m + 6, yy)
      doc.setFont('helvetica', 'normal').setTextColor(...NEGRO)
      doc.text(doc.splitTextToSize(valor, ancho - m - 6 - xValor) as string[], xValor, yy)
      yy += 6
    }
    y += altoCaja + 8
  }

  const pago: [string, string][] = [['Forma de pago:', r.forma_pago === 'efectivo' ? 'Efectivo' : 'Transferencia']]
  if (r.forma_pago === 'transferencia' && r.alias?.trim()) pago.push(['Alias:', r.alias.trim()])
  if (r.concepto?.trim()) pago.push(['Concepto:', r.concepto.trim()])
  if (totalHastaAhora != null && totalHastaAhora !== r.monto) pago.push(['Total recibido a la fecha:', pesos(totalHastaAhora)])
  if (r.notas?.trim()) pago.push(['Notas:', r.notas.trim()])
  filas('Pago', pago)

  const evento: [string, string][] = [['Cliente:', p.cliente]]
  if (p.tipo_evento?.trim()) evento.push(['Evento:', p.tipo_evento.trim()])
  if (p.fecha) evento.push(['Fecha del evento:', fechaLarga(p.fecha)])
  if (p.personas) evento.push(['Personas:', `${p.personas} aprox.`])
  if (p.hora_desde?.trim()) evento.push(['Horario:', p.hora_hasta?.trim() ? `de ${p.hora_desde.trim()} a ${p.hora_hasta.trim()} hs` : `desde las ${p.hora_desde.trim()} hs`])
  if (p.lugar?.trim()) evento.push(['Lugar:', p.lugar.trim()])
  filas('Datos del evento', evento)

  // ---------------------------------------------------------- Firma
  y = Math.max(y + 18, alto - 52)
  doc.setDrawColor(...NEGRO).setLineWidth(0.3).line(ancho - m - 70, y, ancho - m, y)
  doc.setFont('helvetica', 'normal').setFontSize(9.5).setTextColor(...GRIS)
  doc.text('Firma y aclaración', ancho - m - 35, y + 5, { align: 'center' })

  // ---------------------------------------------------------- Pie
  doc.setDrawColor(...LINEA).setLineWidth(0.3).line(m, alto - 14, ancho - m, alto - 14)
  doc.setFont('helvetica', 'normal').setFontSize(8.5).setTextColor(...GRIS)
  doc.text(`${p.lugar?.trim() || 'HUB'} · Recibo Nº ${String(r.numero).padStart(4, '0')} · ${quien}`, m, alto - 9)

  return doc.output('blob')
}
