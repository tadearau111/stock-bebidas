import { describe, expect, it } from 'vitest'
import { armarMesesCaja, type ManualCaja } from './cajaGeneral'

const manual = (id: string, fecha: string, tipo: 'ingreso' | 'egreso', concepto: string, monto: number): ManualCaja => ({
  id,
  fecha,
  tipo,
  concepto,
  detalle: null,
  monto,
  forma_pago: null,
})

describe('Caja: mes a mes', () => {
  const meses = armarMesesCaja(
    {
      eventos: [
        { id: 'e1', nombre: 'Nico de Tracy', fecha: '2026-11-15', ventas: 2_296_000, costos: 962_800, reparto: null },
        { id: 'e2', nombre: 'Detroit', fecha: '2026-11-20', ventas: 2_684_000, costos: 4_848_227, reparto: { porcentaje: 50, otra_parte: 'Detroit' } },
        { id: 'e3', nombre: 'Sin planilla', fecha: '2026-11-21', ventas: 0, costos: 0, reparto: null },
        { id: 'e4', nombre: 'Fiesta', fecha: '2026-12-05', ventas: 1_000_000, costos: 400_000, reparto: { porcentaje: 50, otra_parte: null } },
      ],
      pagos: [
        { fecha: '2026-11-16', persona: 'Juan', monto: 20_000 },
        { fecha: '2026-11-18', persona: 'Ana', monto: 15_000 },
        { fecha: '2026-11-30', persona: 'Juan', monto: 10_000 }, // lunes 30/11: semana que sigue en diciembre
        { fecha: '2026-12-01', persona: 'Juan', monto: 5_000 },
      ],
      manuales: [manual('m1', '2026-11-10', 'egreso', 'EPE', 85_000), manual('m2', '2026-11-05', 'ingreso', 'Alquiler salón', 300_000)],
    },
    new Date(2026, 11, 2),
  )
  const nov = meses.find((m) => m.clave === '2026-11')!
  const dic = meses.find((m) => m.clave === '2026-12')!

  it('separa mes a mes (e incluye el mes actual)', () => {
    expect(meses.map((m) => m.clave)).toEqual(['2026-11', '2026-12'])
  })
  it('cada evento suma sus ventas y resta sus costos; los eventos sin planilla no aparecen', () => {
    expect(nov.ingresos.filter((l) => l.evento_id === 'e1').map((l) => l.monto)).toEqual([2_296_000])
    expect(nov.egresos.filter((l) => l.evento_id === 'e1').map((l) => l.monto)).toEqual([962_800])
    expect(nov.ingresos.some((l) => l.evento_id === 'e3') || nov.egresos.some((l) => l.evento_id === 'e3')).toBe(false)
  })
  it('con reparto, en el mes queda solo nuestra parte (la pérdida que cubre la otra parte suma)', () => {
    const det = [...nov.ingresos, ...nov.egresos].filter((l) => l.evento_id === 'e2')
    const neto = det.reduce((t, l) => t + (nov.ingresos.includes(l) ? l.monto : -l.monto), 0)
    expect(Math.round(neto * 100) / 100).toBe(-1_082_113.5) // 50% de −2.164.227
    const fiesta = [...dic.ingresos, ...dic.egresos].filter((l) => l.evento_id === 'e4')
    expect(fiesta.find((l) => l.detalle?.startsWith('Parte de'))?.monto).toBe(300_000)
  })
  it('tareas semana: un egreso por semana, en el mes de cada pago', () => {
    expect(nov.egresos.filter((l) => l.origen === 'tareas').map((l) => [l.concepto, l.monto, l.detalle])).toEqual([
      ['Tareas semana 16/11 al 22/11', 35_000, 'Juan, Ana'],
      ['Tareas semana 30/11 al 06/12', 10_000, 'Juan'],
    ])
    expect(dic.egresos.filter((l) => l.origen === 'tareas').map((l) => l.monto)).toEqual([5_000])
  })
  it('lo cargado a mano y el resultado del mes', () => {
    expect(nov.egresos.find((l) => l.concepto === 'EPE')?.monto).toBe(85_000)
    expect(nov.totalIngresos).toBe(2_296_000 + 2_684_000 + 1_082_113.5 + 300_000)
    expect(nov.resultado).toBe(Math.round((nov.totalIngresos - nov.totalEgresos) * 100) / 100)
  })
})
