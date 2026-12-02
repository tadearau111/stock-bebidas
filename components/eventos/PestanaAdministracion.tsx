'use client'

import { useId, useMemo, useState, type FormEvent } from 'react'
import { BotonesExportar } from '@/components/Exportar'
import { Aviso, Boton, Campo, Tarjeta, Ventana, cx } from '@/components/ui'
import { CONCEPTOS, resumirAdministracion, type FilaAdministracion, type FormaPago, type ItemAdministracion } from '@/lib/calculos/administracion'
import { calcularCaja } from '@/lib/calculos/caja'
import { cajaDelEvento } from '@/lib/calculos/cajeros'
import { TIPOS_BARRA, costosDelEvento, soloBotellas, type TipoBarra } from '@/lib/calculos/evento'
import { useArticulos } from '@/lib/datos'
import { reporteAdministracion } from '@/lib/exportar/reportes'
import { formatoFechaHora, formatoPesos, leerPrecio, mensajeError } from '@/lib/formato'
import { actualizar, aPapelera, insertar } from '@/lib/offline/cola'
import { useCargaEvento } from '@/lib/offline/sincronizar'
import { useLocalId } from '@/lib/sesion'
import type { DetalleEvento } from '@/lib/tipos'

const NOMBRE_FORMA: Record<FormaPago, string> = { efectivo: 'Efectivo', tarjeta: 'Tarjeta', transferencia: 'Transferencia' }

type Edicion = { tipo: 'ingreso' | 'egreso'; item?: ItemAdministracion } | null

/**
 * Resumen de ingresos y egresos del evento. Trae solo lo que la app ya sabe
 * (Caja, gastos de la noche, costo de bebida) y suma lo cargado a mano.
 * Es solo informativo: no toca la caja fuerte, la caja ni el stock.
 */
export function PestanaAdministracion({ detalle }: { detalle: DetalleEvento }) {
  const { data: articulos } = useArticulos()
  const [edicion, setEdicion] = useState<Edicion>(null)
  const { evento } = detalle

  // Bebida consumida que se le cobra a quien alquiló: el mismo total de la pestaña Costos
  // (barra propia → precio costo · barra concesionada → precio mayorista)
  const tipoBarra: TipoBarra = evento.tipo_barra ?? 'propia'
  const precioBebida = TIPOS_BARRA[tipoBarra].precio
  const costos = useMemo(() => {
    const precios = (articulos ?? []).map((a) => ({ id: a.id, nombre: a.nombre, unidad: a.unidad, precio_costo: a.precio_costo, precio_mayorista: a.precio_mayorista }))
    for (const l of detalle.lineas) {
      if (!precios.some((p) => p.id === l.articulo_id)) {
        precios.push({ id: l.articulo_id, nombre: l.articulo.nombre, unidad: l.articulo.unidad, precio_costo: null, precio_mayorista: null })
      }
    }
    return costosDelEvento(detalle.barras, detalle.lineas, soloBotellas(detalle.retiros), precios, tipoBarra)
  }, [articulos, detalle.barras, detalle.lineas, detalle.retiros, tipoBarra])

  const { datos: caja } = cajaDelEvento(detalle)
  const r = resumirAdministracion({
    caja,
    totalGastos: calcularCaja(caja, detalle.gastos).totalGastos,
    bebidaCobrada: costos.total,
    precioBebida,
    items: detalle.administracion ?? [],
  })

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold">Administración</h2>
          <p className="text-sm text-suave">
            Resumen de ingresos y egresos del evento. Lo de la Caja y la bebida consumida (que se le cobra a quien alquiló) se suman solos; el resto
            (alquiler del salón, seguridad, extras) se carga acá. <b>Es solo un resumen:</b> no toca la caja fuerte ni ninguna otra parte.
          </p>
        </div>
        <BotonesExportar compacto crear={() => reporteAdministracion(evento, r, costos.sinPrecio, precioBebida)} />
      </div>

      {/* Totales */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        <Total titulo="Ingresos" valor={r.totalIngresos} />
        <Total titulo="Egresos" valor={r.totalEgresos} />
        <Total titulo="Resultado del evento" valor={r.resultado} destacado />
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <Lista
          titulo="Ingresos"
          filas={r.ingresos}
          total={r.totalIngresos}
          vacio="Todavía no hay ingresos. Se suman solos al cargar la Caja y las barras."
          agregar={() => setEdicion({ tipo: 'ingreso' })}
          editar={(item) => setEdicion({ tipo: item.tipo, item })}
          nota={costos.sinPrecio.length ? `Sin ${precioBebida} (no se suman a la bebida consumida): ${costos.sinPrecio.join(', ')}.` : undefined}
        />
        <Lista
          titulo="Egresos"
          filas={r.egresos}
          total={r.totalEgresos}
          vacio="Todavía no hay egresos."
          agregar={() => setEdicion({ tipo: 'egreso' })}
          editar={(item) => setEdicion({ tipo: item.tipo, item })}
        />
      </div>

      {/* Por forma de pago */}
      <Tarjeta className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="border-b border-borde text-left text-xs uppercase tracking-wide text-suave">
            <tr>
              <th className="px-4 py-2.5">Forma de pago</th>
              <th className="px-4 py-2.5 text-right">Ingresos</th>
              <th className="px-4 py-2.5 text-right">Egresos</th>
              <th className="px-4 py-2.5 text-right">Neto</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-borde">
            {(['efectivo', 'tarjeta', 'transferencia'] as const).map((k) => {
              const neto = Math.round((r.porForma[k].ingresos - r.porForma[k].egresos) * 100) / 100
              return (
                <tr key={k}>
                  <td className="px-4 py-2.5 font-medium">{NOMBRE_FORMA[k]}</td>
                  <td className="tabular px-4 py-2.5 text-right">{formatoPesos(r.porForma[k].ingresos)}</td>
                  <td className="tabular px-4 py-2.5 text-right">{formatoPesos(r.porForma[k].egresos)}</td>
                  <td className={cx('tabular px-4 py-2.5 text-right font-semibold', neto < 0 && 'text-alerta')}>{formatoPesos(neto)}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
        <p className="px-4 pb-3 text-xs text-suave">La bebida consumida no tiene forma de pago cargada, así que no entra en esta tabla.</p>
      </Tarjeta>

      <Ventana
        abierta={!!edicion}
        alCerrar={() => setEdicion(null)}
        titulo={edicion?.item ? 'Editar' : edicion?.tipo === 'ingreso' ? 'Nuevo ingreso' : 'Nuevo egreso'}
      >
        {edicion && <FormItem key={edicion.item?.id ?? edicion.tipo} eventoId={evento.id} tipo={edicion.tipo} item={edicion.item} alTerminar={() => setEdicion(null)} />}
      </Ventana>
    </div>
  )
}

function Total({ titulo, valor, destacado }: { titulo: string; valor: number; destacado?: boolean }) {
  return (
    <Tarjeta className={cx('px-4 py-3', destacado && 'col-span-2 border-marca-500 sm:col-span-1')}>
      <p className="text-xs text-suave">{titulo}</p>
      <p className={cx('tabular text-2xl font-semibold', destacado && (valor < 0 ? 'text-alerta' : 'texto-plata'))}>{formatoPesos(valor)}</p>
    </Tarjeta>
  )
}

function Lista({
  titulo,
  filas,
  total,
  vacio,
  agregar,
  editar,
  nota,
}: {
  titulo: string
  filas: FilaAdministracion[]
  total: number
  vacio: string
  agregar: () => void
  editar: (item: ItemAdministracion) => void
  nota?: string
}) {
  return (
    <section className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-lg font-semibold">{titulo}</h3>
        <Boton variante="secundario" onClick={agregar}>
          + {titulo === 'Ingresos' ? 'Ingreso' : 'Egreso'}
        </Boton>
      </div>
      <Tarjeta className="divide-y divide-borde">
        {filas.length === 0 && <p className="px-4 py-4 text-sm text-suave">{vacio}</p>}
        {filas.map((f, i) => {
          const contenido = (
            <>
              <span className="min-w-0">
                <span className="block font-medium">{f.concepto}</span>
                <span className="block text-xs text-suave">
                  {f.origen === 'auto' ? 'Automático' : 'Cargado a mano'}
                  {f.forma && ` · ${NOMBRE_FORMA[f.forma]}`}
                  {f.detalle && ` · ${f.detalle}`}
                  {f.item && (
                    <>
                      {' · '}
                      {formatoFechaHora(f.item.hora)} · <span className="text-marca-700 underline">Editar</span>
                    </>
                  )}
                </span>
              </span>
              <span className="tabular shrink-0 font-semibold">{formatoPesos(f.monto)}</span>
            </>
          )
          return f.item ? (
            <button
              key={f.item.id}
              onClick={() => editar(f.item!)}
              className="flex w-full items-start justify-between gap-3 px-4 py-2.5 text-left hover:bg-realce"
            >
              {contenido}
            </button>
          ) : (
            <div key={`auto-${i}`} className="flex items-start justify-between gap-3 px-4 py-2.5">
              {contenido}
            </div>
          )
        })}
        <div className="flex justify-between px-4 py-2.5 font-semibold">
          <span>Total {titulo.toLowerCase()}</span>
          <span className="tabular">{formatoPesos(total)}</span>
        </div>
      </Tarjeta>
      {nota && <p className="text-xs text-suave">{nota}</p>}
    </section>
  )
}

function FormItem({ eventoId, tipo, item, alTerminar }: { eventoId: string; tipo: 'ingreso' | 'egreso'; item?: ItemAdministracion; alTerminar: () => void }) {
  const localId = useLocalId()
  const carga = useCargaEvento(eventoId)
  const listaId = useId()
  const [concepto, setConcepto] = useState(item?.concepto ?? '')
  const [detalle, setDetalle] = useState(item?.detalle ?? '')
  const [monto, setMonto] = useState(item ? String(item.monto).replace('.', ',') : '')
  const [forma, setForma] = useState<'efectivo' | 'transferencia'>(item?.forma_pago ?? 'transferencia')
  const [error, setError] = useState('')

  async function guardar(e: FormEvent) {
    e.preventDefault()
    setError('')
    const m = leerPrecio(monto)
    if (!concepto.trim()) return setError(tipo === 'egreso' ? 'Anotá qué se pagó (ej: Seguridad).' : 'Anotá qué se cobró (ej: Alquiler del salón).')
    if (m == null || Number.isNaN(m) || m <= 0) return setError('Poné un monto mayor a 0.')
    const datos = { concepto: concepto.trim(), detalle: detalle.trim() || null, monto: m, forma_pago: forma }
    const texto = `${tipo === 'ingreso' ? 'Ingreso' : 'Egreso'}: ${datos.concepto} ${formatoPesos(m)}`
    try {
      if (item) await carga.guardar(texto, [actualizar('evento_administracion', item.id, datos)])
      else await carga.guardar(texto, [insertar('evento_administracion', { evento_id: eventoId, local_id: localId, tipo, ...datos })])
      alTerminar()
    } catch (err) {
      setError(mensajeError(err))
    }
  }

  async function borrar() {
    if (!item || !confirm(`¿Borrar "${item.concepto}" de ${formatoPesos(item.monto)}? Va a la papelera durante 30 días.`)) return
    try {
      await carga.guardar(`Borrar ${item.concepto}`, [aPapelera('administracion', item.id)])
      alTerminar()
    } catch (err) {
      setError(mensajeError(err))
    }
  }

  return (
    <form onSubmit={guardar} className="space-y-4">
      <Campo
        etiqueta={tipo === 'egreso' ? '¿Qué se pagó? *' : '¿Qué se cobró? *'}
        value={concepto}
        onChange={(e) => setConcepto(e.target.value)}
        list={listaId}
        autoComplete="off"
        placeholder={tipo === 'egreso' ? 'Ej: Seguridad, Limpieza' : 'Ej: Alquiler del salón'}
        autoFocus={!item}
      />
      <datalist id={listaId}>
        {CONCEPTOS[tipo].map((c) => (
          <option key={c} value={c} />
        ))}
      </datalist>
      <Campo etiqueta="Detalle (opcional)" value={detalle} onChange={(e) => setDetalle(e.target.value)} placeholder="Ej: 4 guardias, empresa X" />
      <Campo etiqueta="Monto ($) *" inputMode="decimal" value={monto} onChange={(e) => setMonto(e.target.value)} placeholder="Ej: 300.000" />
      <div>
        <p className="mb-1 text-sm font-medium">Forma de pago</p>
        <div className="grid grid-cols-2 gap-1 rounded-lg bg-realce p-1 text-sm">
          {(['efectivo', 'transferencia'] as const).map((f) => (
            <button key={f} type="button" onClick={() => setForma(f)} className={cx('rounded-md py-2', forma === f ? 'plata font-semibold' : 'text-suave')}>
              {NOMBRE_FORMA[f]}
            </button>
          ))}
        </div>
      </div>
      <p className="text-xs text-suave">Es solo para este resumen: no se descuenta de la caja fuerte ni de la caja del evento.</p>
      {error && <Aviso>{error}</Aviso>}
      <div className="flex flex-wrap justify-between gap-2">
        {item ? (
          <Boton variante="peligro" onClick={borrar}>
            Borrar
          </Boton>
        ) : (
          <span />
        )}
        <Boton type="submit" cargando={carga.guardando}>
          {item ? 'Guardar cambios' : 'Guardar'}
        </Boton>
      </div>
    </form>
  )
}
