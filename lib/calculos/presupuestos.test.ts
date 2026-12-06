import { describe, expect, it } from 'vitest'
import { LUGAR_INICIAL, SECCIONES_INICIALES, fechaCorta, lineaFecha, textoPresupuesto, totalAproximado } from './presupuestos'

describe('Presupuestos', () => {
  const p = {
    lugar: LUGAR_INICIAL,
    cliente: 'Stefania Felice',
    tipo_evento: null,
    fecha: '2026-10-09',
    personas: 100,
    hora_desde: '21',
    hora_hasta: '05',
    secciones: SECCIONES_INICIALES,
    valor_persona: 38_000,
  }
  it('la fecha como en el mensaje', () => {
    expect(fechaCorta('2026-10-09')).toBe('9 octubre')
    expect(lineaFecha(p)).toBe('9 octubre (100 personas aprox) de 21 a 05 hs')
  })
  it('arma el mensaje igual que el de WhatsApp', () => {
    const t = textoPresupuesto(p)
    expect(t.startsWith('HUB - El Hall\nStefania Felice\n\n9 octubre (100 personas aprox) de 21 a 05 hs\n\nComida\n\nOpción 1\nPicada de Milanesas y papas')).toBe(true)
    expect(t).toContain('Trasnoche\n\nMini pizzas variadas')
    expect(t).toContain('Bebida\n\nFernet con Coca\nGin Herederos')
    expect(t.endsWith('Tarjeta Adultos $38.000.-')).toBe(true)
  })
  it('las secciones vacías no salen y sin fecha igual se arma', () => {
    const t = textoPresupuesto({ ...p, fecha: null, personas: null, hora_desde: null, hora_hasta: null, secciones: [{ titulo: '', texto: '' }, { titulo: 'Bebida', texto: 'Fernet' }], valor_persona: null })
    expect(t).toBe('HUB - El Hall\nStefania Felice\n\nBebida\n\nFernet')
  })
  it('tarjeta niños con rango de edad', () => {
    const t = textoPresupuesto({ ...p, valor_ninos: 20_000, edad_ninos: '3 a 12 años' })
    expect(t.endsWith('Tarjeta Adultos $38.000.-\nTarjeta Niños (3 a 12 años) $20.000.-')).toBe(true)
    expect(textoPresupuesto({ ...p, valor_ninos: 20_000, edad_ninos: '' }).endsWith('Tarjeta Niños $20.000.-')).toBe(true)
  })
  it('la seña sale al final, después de los precios (y si está vacía no sale)', () => {
    const t = textoPresupuesto({ ...p, sena: 'Para reservar la fecha se debe abonar el valor de 30 tarjetas.' })
    expect(t.endsWith('Tarjeta Adultos $38.000.-\n\nSeña\n\nPara reservar la fecha se debe abonar el valor de 30 tarjetas.')).toBe(true)
    expect(textoPresupuesto({ ...p, sena: '  ' }).endsWith('Tarjeta Adultos $38.000.-')).toBe(true)
  })
  it('total aproximado = adultos x tarjeta adultos + niños x tarjeta niños', () => {
    expect(totalAproximado(p)).toBe(3_800_000)
    expect(totalAproximado({ ...p, ninos: 20, valor_ninos: 20_000 })).toBe(80 * 38_000 + 20 * 20_000)
    expect(totalAproximado({ personas: null, valor_persona: 1 })).toBeNull()
  })
})
