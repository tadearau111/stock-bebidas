'use client'

import { useQuery } from '@tanstack/react-query'
import { useId, useState, type FormEvent } from 'react'
import { BotonesExportar } from '@/components/Exportar'
import { Aviso, Boton, Campo, Cargando, Tarjeta, Ventana, cx } from '@/components/ui'
import {
  CONCEPTOS,
  FORMAS_PAGO,
  NOMBRE_FORMA,
  repartir,
  resumirAdministracion,
  totalFila,
  type FormaPago,
  type ItemAdministracion,
} from '@/lib/calculos/administracion'
import { ejecutar, useCambioEvento } from '@/lib/eventos'
import { reporteAdministracion } from '@/lib/exportar/reportes'
import { formatoFechaEvento, formatoPesos, leerPrecio, mensajeError } from '@/lib/formato'
import { actualizar, aPapelera, insertar } from '@/lib/offline/cola'
import { useCargaEvento } from '@/lib/offline/sincronizar'
import { supabase } from '@/lib/supabase/cliente'
import { useLocalId } from '@/lib/sesion'
import type { DetalleEvento } from '@/lib/tipos'

type Tipo = 'ingreso' | 'egreso'
type Edicion = { tipo: Tipo; item?: ItemAdministracion } | null

const cantidadTexto = (v: number) => Number(v).toLocaleString('es-AR', { maximumFractionDigits: 4 })

/**
 * Planilla de ventas y costos reales del evento, TODO A MANO: se cargan datos que
 * no están en ninguna otra parte. No toca la caja fuerte ni ninguna otra pestaña.
 */
export function PestanaAdministracion({ detalle }: { detalle: DetalleEvento }) {
  const { evento } = detalle
  const [edicion, setEdicion] = useState<Edicion>(null)
  const [copiando, setCopiando] = useState(false)
  const r = resumirAdministracion(detalle.administracion ?? [])

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold">Admin. final evento</h2>
          <p className="text-sm text-suave">
            Ventas y costos reales del evento, cargados a mano (lo que no figura en otras partes). <b>Es solo un resumen:</b> no toca la caja fuerte ni
            ninguna otra pestaña.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Boton variante="secundario" onClick={() => setCopiando(true)}>
            Copiar de otro evento
          </Boton>
          <BotonesExportar compacto crear={() => reporteAdministracion(evento, r, detalle.reparto)} />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        <Total titulo="Total ventas" valor={r.totalVentas} />
        <Total titulo="Total costos" valor={r.totalCostos} />
        <Total titulo="Resultado" valor={r.resultado} destacado />
      </div>

      <Planilla titulo="Ventas reales" items={r.ventas} total={r.totalVentas} textoTotal="TOTAL VENTAS" agregar={() => setEdicion({ tipo: 'ingreso' })} editar={(item) => setEdicion({ tipo: item.tipo, item })} />
      <Planilla titulo="Costos reales" items={r.costos} total={r.totalCostos} textoTotal="TOTAL COSTOS" agregar={() => setEdicion({ tipo: 'egreso' })} editar={(item) => setEdicion({ tipo: item.tipo, item })} />

      {/* Resultado */}
      <Tarjeta className="divide-y divide-borde">
        <div className="flex justify-between px-4 py-2.5 text-sm">
          <span className="text-suave">Total ventas</span>
          <span className="tabular">{formatoPesos(r.totalVentas)}</span>
        </div>
        <div className="flex justify-between px-4 py-2.5 text-sm">
          <span className="text-suave">Total costos</span>
          <span className="tabular">− {formatoPesos(r.totalCostos)}</span>
        </div>
        <div className="flex justify-between px-4 py-3 font-semibold">
          <span>RESULTADO</span>
          <span className={cx('tabular text-lg', r.resultado < 0 ? 'text-alerta' : 'texto-plata')}>{formatoPesos(r.resultado)}</span>
        </div>
        <RepartoResultado key={`${detalle.reparto?.porcentaje}-${detalle.reparto?.otra_parte}`} eventoId={evento.id} resultado={r.resultado} reparto={detalle.reparto ?? null} />
      </Tarjeta>

      <Ventana
        abierta={!!edicion}
        alCerrar={() => setEdicion(null)}
        titulo={edicion?.item ? 'Editar fila' : edicion?.tipo === 'ingreso' ? 'Nueva venta' : 'Nuevo costo'}
      >
        {edicion && <FormFila key={edicion.item?.id ?? edicion.tipo} eventoId={evento.id} tipo={edicion.tipo} item={edicion.item} alTerminar={() => setEdicion(null)} />}
      </Ventana>
      <Ventana abierta={copiando} alCerrar={() => setCopiando(false)} titulo="Copiar de otro evento">
        {copiando && <CopiarDeOtroEvento eventoId={evento.id} alTerminar={() => setCopiando(false)} />}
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

/** Una tabla como la de la planilla: Concepto · Cantidad · Precio · Total · Forma de pago. */
function Planilla({
  titulo,
  items,
  total,
  textoTotal,
  agregar,
  editar,
}: {
  titulo: string
  items: ItemAdministracion[]
  total: number
  textoTotal: string
  agregar: () => void
  editar: (item: ItemAdministracion) => void
}) {
  return (
    <section className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-lg font-semibold uppercase tracking-wide">{titulo}</h3>
        <Boton variante="secundario" onClick={agregar}>
          + {titulo.startsWith('Ventas') ? 'Venta' : 'Costo'}
        </Boton>
      </div>
      <Tarjeta className="overflow-x-auto">
        <table className="w-full min-w-[30rem] text-sm">
          <thead className="border-b border-borde text-left text-xs uppercase tracking-wide text-suave">
            <tr>
              <th className="px-4 py-2.5">Concepto</th>
              <th className="px-3 py-2.5 text-right">Cantidad</th>
              <th className="px-3 py-2.5 text-right">Precio</th>
              <th className="px-4 py-2.5 text-right">Total</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-borde">
            {items.length === 0 && (
              <tr>
                <td colSpan={4} className="px-4 py-4 text-suave">
                  Todavía no hay filas. Tocá “+ {titulo.startsWith('Ventas') ? 'Venta' : 'Costo'}”.
                </td>
              </tr>
            )}
            {items.map((i) => (
              <tr key={i.id} onClick={() => editar(i)} className="cursor-pointer hover:bg-realce">
                <td className="px-4 py-2.5">
                  <span className="font-medium">{i.concepto}</span>
                  {(i.forma_pago || i.detalle) && (
                    <span className="block text-xs text-suave">{[i.forma_pago ? NOMBRE_FORMA[i.forma_pago] : '', i.detalle ?? ''].filter(Boolean).join(' · ')}</span>
                  )}
                </td>
                <td className="tabular px-3 py-2.5 text-right">{cantidadTexto(i.cantidad)}</td>
                <td className="tabular px-3 py-2.5 text-right">{formatoPesos(i.precio)}</td>
                <td className="tabular px-4 py-2.5 text-right font-semibold">{formatoPesos(i.monto)}</td>
              </tr>
            ))}
            <tr className="font-semibold">
              <td className="px-4 py-3" colSpan={3}>
                {textoTotal}
              </td>
              <td className="tabular px-4 py-3 text-right">{formatoPesos(total)}</td>
            </tr>
          </tbody>
        </table>
      </Tarjeta>
      {items.length > 0 && <p className="text-xs text-suave">Tocá una fila para editarla o borrarla.</p>}
    </section>
  )
}

function FormFila({ eventoId, tipo, item, alTerminar }: { eventoId: string; tipo: Tipo; item?: ItemAdministracion; alTerminar: () => void }) {
  const localId = useLocalId()
  const carga = useCargaEvento(eventoId)
  const listaId = useId()
  const [concepto, setConcepto] = useState(item?.concepto ?? '')
  const [cantidad, setCantidad] = useState(item ? cantidadTexto(item.cantidad) : '1')
  const [precio, setPrecio] = useState(item ? String(item.precio).replace('.', ',') : '')
  // Opcional: por defecto queda sin aclarar (solo el total)
  const [forma, setForma] = useState<FormaPago | null>(item?.forma_pago ?? null)
  const [detalle, setDetalle] = useState(item?.detalle ?? '')
  const [error, setError] = useState('')
  // Mismo criterio que los precios: "0,04" o "0.04" = 4% · "1.000" = mil
  const cant = leerPrecio(cantidad) ?? NaN
  const p = leerPrecio(precio)
  const vista = Number.isFinite(cant) && cant > 0 && p != null && !Number.isNaN(p) ? totalFila(cant, p) : null

  async function guardar(e: FormEvent) {
    e.preventDefault()
    setError('')
    if (!concepto.trim()) return setError('Escribí el concepto.')
    if (!Number.isFinite(cant) || cant <= 0) return setError('La cantidad tiene que ser mayor a 0 (para un porcentaje: 0,04 = 4%).')
    if (p == null || Number.isNaN(p) || p <= 0) return setError('Poné un precio mayor a 0.')
    const datos = { concepto: concepto.trim(), cantidad: cant, precio: p, monto: totalFila(cant, p), forma_pago: forma, detalle: detalle.trim() || null }
    const texto = `${tipo === 'ingreso' ? 'Venta' : 'Costo'}: ${datos.concepto} ${formatoPesos(datos.monto)}`
    try {
      if (item) await carga.guardar(texto, [actualizar('evento_administracion', item.id, datos)])
      else await carga.guardar(texto, [insertar('evento_administracion', { evento_id: eventoId, local_id: localId, tipo, ...datos })])
      alTerminar()
    } catch (err) {
      setError(mensajeError(err))
    }
  }

  async function borrar() {
    if (!item || !confirm(`¿Borrar "${item.concepto}" (${formatoPesos(item.monto)})? Va a la papelera durante 30 días.`)) return
    try {
      await carga.guardar(`Borrar ${item.concepto}`, [aPapelera('administracion', item.id)])
      alTerminar()
    } catch (err) {
      setError(mensajeError(err))
    }
  }

  return (
    <form onSubmit={guardar} className="space-y-4">
      <Campo etiqueta="Concepto *" value={concepto} onChange={(e) => setConcepto(e.target.value)} list={listaId} autoComplete="off" autoFocus={!item} />
      <datalist id={listaId}>
        {CONCEPTOS[tipo].map((c) => (
          <option key={c} value={c} />
        ))}
      </datalist>
      <div className="grid grid-cols-2 gap-3">
        <Campo etiqueta="Cantidad" inputMode="decimal" value={cantidad} onChange={(e) => setCantidad(e.target.value)} ayuda="Para un %: 0,04 = 4%" />
        <Campo etiqueta="Precio ($) *" inputMode="decimal" value={precio} onChange={(e) => setPrecio(e.target.value)} placeholder="Ej: 350.000" />
      </div>
      <p className="rounded-lg bg-realce px-3 py-2 text-sm">
        Total: <b className="tabular">{vista == null ? '—' : formatoPesos(vista)}</b>
      </p>
      <div>
        <p className="mb-1 text-sm font-medium">Forma de pago (opcional)</p>
        <div className="grid grid-cols-2 gap-1 rounded-lg bg-realce p-1 text-sm sm:grid-cols-4">
          {[null, ...FORMAS_PAGO].map((f) => (
            <button key={f ?? 'ninguna'} type="button" onClick={() => setForma(f)} className={cx('rounded-md py-2', forma === f ? 'plata font-semibold' : 'text-suave')}>
              {f ? NOMBRE_FORMA[f] : 'Sin aclarar'}
            </button>
          ))}
        </div>
        <p className="mt-1 text-xs text-suave">Si no la aclarás, la fila queda solo con el total.</p>
      </div>
      <Campo etiqueta="Detalle (opcional)" value={detalle} onChange={(e) => setDetalle(e.target.value)} placeholder="Ej: 2 guardias, empresa X" />
      <p className="text-xs text-suave">Es solo para esta planilla: no se descuenta ni se suma en ninguna otra parte.</p>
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

// ------------------------------------------------------------------ Reparto del resultado (ej. 50%)

const pctTexto = (v: number) => `${v.toLocaleString('es-AR', { maximumFractionDigits: 2 })}%`

/** Último renglón: cuánto le corresponde a cada parte del resultado (opcional, cada evento con su arreglo). */
function RepartoResultado({ eventoId, resultado, reparto }: { eventoId: string; resultado: number; reparto: { porcentaje: number; otra_parte: string | null } | null }) {
  const localId = useLocalId()
  const cambio = useCambioEvento(eventoId)
  const [editando, setEditando] = useState(false)
  const [porcentaje, setPorcentaje] = useState(reparto ? String(reparto.porcentaje).replace('.', ',') : '50')
  const [otraParte, setOtraParte] = useState(reparto?.otra_parte ?? '')
  const [error, setError] = useState('')

  async function guardar(e: FormEvent) {
    e.preventDefault()
    setError('')
    const p = Number(porcentaje.trim().replace(',', '.'))
    if (!Number.isFinite(p) || p < 0 || p > 100) return setError('El porcentaje tiene que ser un número entre 0 y 100.')
    try {
      await cambio.mutateAsync((sb) =>
        ejecutar(
          sb
            .from('evento_reparto')
            .upsert({ evento_id: eventoId, local_id: localId, porcentaje: p, otra_parte: otraParte.trim() || null }, { onConflict: 'evento_id' })
            .select('evento_id')
            .single(),
        ),
      )
      setEditando(false)
    } catch (err) {
      setError(mensajeError(err))
    }
  }

  async function quitar() {
    if (!confirm('¿Quitar el reparto de este evento? (No borra ninguna fila de la planilla.)')) return
    try {
      await cambio.mutateAsync((sb) => ejecutar(sb.from('evento_reparto').delete().eq('evento_id', eventoId)))
    } catch (err) {
      setError(mensajeError(err))
    }
  }

  if (editando)
    return (
      <form onSubmit={guardar} className="space-y-3 px-4 py-3">
        <p className="text-sm font-semibold">Reparto del resultado</p>
        <div className="grid grid-cols-2 gap-3">
          <Campo etiqueta="Nos corresponde (%)" inputMode="decimal" value={porcentaje} onChange={(e) => setPorcentaje(e.target.value)} autoFocus ayuda="Ej: 50 si es a medias" />
          <Campo etiqueta="Otra parte (opcional)" value={otraParte} onChange={(e) => setOtraParte(e.target.value)} placeholder="Ej: Detroit" />
        </div>
        {error && <Aviso>{error}</Aviso>}
        <div className="flex gap-2">
          <Boton variante="secundario" onClick={() => setEditando(false)}>
            Cancelar
          </Boton>
          <Boton type="submit" className="flex-1" cargando={cambio.isPending}>
            Guardar reparto
          </Boton>
        </div>
      </form>
    )

  if (!reparto)
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm">
        <span className="text-suave">¿El evento es a medias o con otro arreglo? Dividí el resultado entre las partes.</span>
        <Boton variante="secundario" onClick={() => setEditando(true)}>
          Dividir el resultado
        </Boton>
        {error && <Aviso>{error}</Aviso>}
      </div>
    )

  const { nuestro, otro, porcentajeOtro } = repartir(resultado, reparto.porcentaje)
  const nombre = reparto.otra_parte?.trim() || 'Otra parte'
  return (
    <div className="space-y-1 px-4 py-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-suave">Reparto del resultado</p>
        <p className="text-xs">
          <button type="button" onClick={() => setEditando(true)} className="text-marca-700 underline">
            Cambiar
          </button>{' '}
          ·{' '}
          <button type="button" onClick={quitar} className="text-suave underline">
            Quitar
          </button>
        </p>
      </div>
      <div className="flex justify-between font-semibold">
        <span>Nosotros ({pctTexto(reparto.porcentaje)})</span>
        <span className={cx('tabular', nuestro < 0 && 'text-alerta')}>{formatoPesos(nuestro)}</span>
      </div>
      <div className="flex justify-between font-semibold">
        <span>
          {nombre} ({pctTexto(porcentajeOtro)})
        </span>
        <span className={cx('tabular', otro < 0 && 'text-alerta')}>{formatoPesos(otro)}</span>
      </div>
      {resultado < 0 && <p className="text-xs text-suave">El resultado es negativo: es la pérdida que le toca cubrir a cada parte.</p>}
      {error && <Aviso>{error}</Aviso>}
    </div>
  )
}

// ------------------------------------------------------------------ Copiar filas de otro evento

interface FilaOtroEvento {
  evento_id: string
  tipo: Tipo
  concepto: string
  cantidad: number
  precio: number
  forma_pago: FormaPago | null
  detalle: string | null
  hora: string
  evento: { nombre: string; fecha: string } | null
}

/** Trae las filas de la Administración de otro evento (para no cargar todo de cero) y después se corrigen los montos. */
function CopiarDeOtroEvento({ eventoId, alTerminar }: { eventoId: string; alTerminar: () => void }) {
  const localId = useLocalId()
  const carga = useCargaEvento(eventoId)
  const [error, setError] = useState('')
  const { data, isPending } = useQuery({
    queryKey: ['administracion-otros', localId, eventoId],
    enabled: !!localId,
    queryFn: async () => {
      const { data, error } = await supabase()
        .from('evento_administracion')
        .select('evento_id, tipo, concepto, cantidad, precio, forma_pago, detalle, hora, evento:eventos(nombre, fecha)')
        .eq('local_id', localId)
        .neq('evento_id', eventoId)
        .order('hora')
      if (error) throw error
      const grupos = new Map<string, FilaOtroEvento[]>()
      for (const f of data as unknown as FilaOtroEvento[]) grupos.set(f.evento_id, [...(grupos.get(f.evento_id) ?? []), f])
      return [...grupos.values()].sort((a, b) => (b[0].evento?.fecha ?? '').localeCompare(a[0].evento?.fecha ?? ''))
    },
  })

  async function copiar(filas: FilaOtroEvento[]) {
    setError('')
    const nombre = filas[0].evento?.nombre ?? 'otro evento'
    if (!confirm(`¿Copiar las ${filas.length} filas de "${nombre}" a este evento? Después podés corregir cada monto.`)) return
    try {
      await carga.guardar(`Copiar Admin. final evento de ${nombre}`, [
        insertar(
          'evento_administracion',
          filas.map((f, i) => ({
            evento_id: eventoId,
            local_id: localId,
            tipo: f.tipo,
            concepto: f.concepto,
            cantidad: Number(f.cantidad),
            precio: Number(f.precio),
            monto: totalFila(Number(f.cantidad), Number(f.precio)),
            forma_pago: f.forma_pago,
            detalle: f.detalle,
            // mantener el orden de la planilla
            hora: new Date(Date.now() + i).toISOString(),
          })),
        ),
      ])
      alTerminar()
    } catch (e) {
      setError(mensajeError(e))
    }
  }

  if (isPending) return <Cargando />
  return (
    <div className="space-y-3">
      <p className="text-sm text-suave">Elegí un evento: se copian sus filas (conceptos, cantidades, precios y forma de pago) y después corregís lo que cambie.</p>
      {error && <Aviso>{error}</Aviso>}
      {!data?.length ? (
        <Aviso tipo="info">Todavía no hay otros eventos con Admin. final evento cargado.</Aviso>
      ) : (
        <ul className="divide-y divide-borde rounded-lg border border-borde">
          {data.map((filas) => (
            <li key={filas[0].evento_id}>
              <button onClick={() => copiar(filas)} disabled={carga.guardando} className="flex w-full items-center justify-between gap-3 px-3 py-3 text-left hover:bg-realce">
                <span className="min-w-0">
                  <span className="block truncate font-medium">{filas[0].evento?.nombre ?? 'Evento'}</span>
                  <span className="block text-xs text-suave">
                    {filas[0].evento?.fecha ? formatoFechaEvento(filas[0].evento.fecha) : ''} · {filas.filter((f) => f.tipo === 'ingreso').length} ventas ·{' '}
                    {filas.filter((f) => f.tipo === 'egreso').length} costos
                  </span>
                </span>
                <span className="shrink-0 text-sm text-marca-700 underline">Copiar</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
