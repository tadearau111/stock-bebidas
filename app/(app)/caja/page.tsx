'use client'

import Link from 'next/link'
import { useId, useMemo, useState, type FormEvent } from 'react'
import { BotonesExportar } from '@/components/Exportar'
import { Aviso, Boton, Campo, Cargando, Tarjeta, Ventana, cx } from '@/components/ui'
import { FORMAS_PAGO, NOMBRE_FORMA, type FormaPago } from '@/lib/calculos/administracion'
import { nombreMes } from '@/lib/calculos/cajaFuerte'
import { CONCEPTOS_CAJA, armarMesesCaja, mesDeHoy, type LineaCaja, type ManualCaja } from '@/lib/calculos/cajaGeneral'
import { useBorrarCajaGeneral, useCajaGeneral, useGuardarCajaGeneral } from '@/lib/cajaGeneral'
import { reporteCajaMes } from '@/lib/exportar/reportes'
import { formatoPesos, hoyISO, leerPrecio, mensajeError } from '@/lib/formato'
import { useSesion } from '@/lib/sesion'

type Edicion = { tipo: 'ingreso' | 'egreso'; manual?: ManualCaja; fecha: string } | null

/**
 * CAJA: ingresos y egresos mes a mes. Se arma sola con "Admin. final evento" de
 * cada evento y con los pagos de "Tareas semana", y se le suma lo cargado a mano.
 * Es solo un resumen: no toca la caja fuerte, los eventos ni las tareas.
 */
export default function PaginaCaja() {
  const { puede, local } = useSesion()
  const permitido = puede('caja.general')
  const { data, isPending, error } = useCajaGeneral(permitido)
  const [elegido, setElegido] = useState<string | null>(null)
  const [edicion, setEdicion] = useState<Edicion>(null)

  const meses = useMemo(() => (data ? armarMesesCaja(data) : []), [data])
  if (!permitido) return <Aviso>No tenés permiso para ver la Caja.</Aviso>

  const actual = mesDeHoy()
  const clave = elegido && meses.some((m) => m.clave === elegido) ? elegido : actual
  const mes = meses.find((m) => m.clave === clave)
  const porAnio = new Map<number, string[]>()
  for (const m of meses) porAnio.set(m.anio, [...(porAnio.get(m.anio) ?? []), m.clave])
  // Al cargar a mano en un mes que no es el actual, la fecha arranca en ese mes
  const fechaInicial = clave === actual ? hoyISO() : `${clave}-01`

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Caja</h1>
          <p className="text-sm text-suave">
            Ingresos y egresos de cada mes. Se suman solos los eventos (su “Admin. final evento”) y los pagos de Tareas semana; lo demás (EPE, alquiler
            del salón…) se carga a mano. <b>Es solo un resumen:</b> no toca la caja fuerte ni nada más.
          </p>
        </div>
        <div className="flex gap-2">
          <Boton variante="secundario" onClick={() => setEdicion({ tipo: 'ingreso', fecha: fechaInicial })}>
            + Ingreso
          </Boton>
          <Boton onClick={() => setEdicion({ tipo: 'egreso', fecha: fechaInicial })}>+ Egreso</Boton>
        </div>
      </div>

      {isPending ? (
        <Cargando />
      ) : error ? (
        <Aviso>{mensajeError(error)}</Aviso>
      ) : mes ? (
        <>
          {/* Meses */}
          <div className="space-y-2">
            {[...porAnio.entries()]
              .sort((a, b) => b[0] - a[0])
              .map(([anio, cs]) => (
                <div key={anio} className="flex flex-wrap items-center gap-1.5">
                  <span className="w-12 shrink-0 text-sm font-semibold text-suave">{anio}</span>
                  {cs.map((c) => (
                    <button
                      key={c}
                      onClick={() => setElegido(c)}
                      className={cx(
                        'rounded-lg px-2.5 py-1.5 text-sm transition-colors',
                        c === clave ? 'plata font-semibold' : 'border border-borde text-suave hover:bg-realce hover:text-tinta',
                      )}
                    >
                      {nombreMes(Number(c.slice(5, 7))).slice(0, 3)}
                      {c === actual && <span className="ml-1 text-[10px] opacity-70">(actual)</span>}
                    </button>
                  ))}
                </div>
              ))}
          </div>

          <div className="flex flex-wrap items-start justify-between gap-3">
            <h2 className="text-xl font-semibold">
              {nombreMes(mes.mes)} {mes.anio}
            </h2>
            <BotonesExportar compacto crear={() => reporteCajaMes(mes, local?.local_nombre ?? '')} />
          </div>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            <Total titulo="Ingresos" valor={mes.totalIngresos} />
            <Total titulo="Egresos" valor={mes.totalEgresos} />
            <Total titulo="Resultado del mes" valor={mes.resultado} destacado />
          </div>

          <div className="grid gap-5 lg:grid-cols-2">
            <Lista titulo="Ingresos" lineas={mes.ingresos} total={mes.totalIngresos} editar={(m) => setEdicion({ tipo: m.tipo, manual: m, fecha: m.fecha })} />
            <Lista titulo="Egresos" lineas={mes.egresos} total={mes.totalEgresos} editar={(m) => setEdicion({ tipo: m.tipo, manual: m, fecha: m.fecha })} />
          </div>
        </>
      ) : null}

      <Ventana
        abierta={!!edicion}
        alCerrar={() => setEdicion(null)}
        titulo={edicion?.manual ? 'Editar' : edicion?.tipo === 'ingreso' ? 'Nuevo ingreso' : 'Nuevo egreso'}
      >
        {edicion && (
          <FormManual
            key={edicion.manual?.id ?? edicion.tipo}
            tipo={edicion.tipo}
            manual={edicion.manual}
            fechaInicial={edicion.fecha}
            alTerminar={(fecha) => {
              setEdicion(null)
              if (fecha) setElegido(fecha.slice(0, 7))
            }}
          />
        )}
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

const ORIGEN = { evento: 'Evento', tareas: 'Tareas semana', manual: 'A mano' } as const
const ddmm = (iso: string) => iso.split('-').reverse().slice(0, 2).join('/')

function Lista({ titulo, lineas, total, editar }: { titulo: string; lineas: LineaCaja[]; total: number; editar: (m: ManualCaja) => void }) {
  return (
    <section className="space-y-2">
      <h3 className="text-lg font-semibold uppercase tracking-wide">{titulo}</h3>
      <Tarjeta className="divide-y divide-borde">
        {lineas.length === 0 && <p className="px-4 py-4 text-sm text-suave">Sin {titulo.toLowerCase()} este mes.</p>}
        {lineas.map((l, i) => {
          const contenido = (
            <>
              <span className="min-w-0">
                <span className="block font-medium">
                  {l.origen === 'evento' && l.evento_id ? (
                    <Link href={`/evento?id=${l.evento_id}&p=administracion`} className="underline decoration-borde hover:decoration-tinta" onClick={(e) => e.stopPropagation()}>
                      {l.concepto}
                    </Link>
                  ) : (
                    l.concepto
                  )}
                </span>
                <span className="block text-xs text-suave">
                  {ddmm(l.fecha)} · {ORIGEN[l.origen]}
                  {l.detalle && ` · ${l.detalle}`}
                  {l.manual?.forma_pago && ` · ${NOMBRE_FORMA[l.manual.forma_pago]}`}
                  {l.manual && (
                    <>
                      {' · '}
                      <span className="text-marca-700 underline">Editar</span>
                    </>
                  )}
                </span>
              </span>
              <span className="tabular shrink-0 font-semibold">{formatoPesos(l.monto)}</span>
            </>
          )
          return l.manual ? (
            <button
              key={l.manual.id}
              onClick={() => editar(l.manual!)}
              className="flex w-full items-start justify-between gap-3 px-4 py-2.5 text-left hover:bg-realce"
            >
              {contenido}
            </button>
          ) : (
            <div key={`${l.origen}-${i}`} className="flex items-start justify-between gap-3 px-4 py-2.5">
              {contenido}
            </div>
          )
        })}
        <div className="flex justify-between px-4 py-3 font-semibold">
          <span>TOTAL {titulo.toUpperCase()}</span>
          <span className="tabular">{formatoPesos(total)}</span>
        </div>
      </Tarjeta>
    </section>
  )
}

function FormManual({
  tipo,
  manual,
  fechaInicial,
  alTerminar,
}: {
  tipo: 'ingreso' | 'egreso'
  manual?: ManualCaja
  fechaInicial: string
  alTerminar: (fecha?: string) => void
}) {
  const guardar = useGuardarCajaGeneral()
  const borrar = useBorrarCajaGeneral()
  const listaId = useId()
  const [fecha, setFecha] = useState(manual?.fecha ?? fechaInicial)
  const [concepto, setConcepto] = useState(manual?.concepto ?? '')
  const [monto, setMonto] = useState(manual ? String(manual.monto).replace('.', ',') : '')
  const [detalle, setDetalle] = useState(manual?.detalle ?? '')
  const [forma, setForma] = useState<FormaPago | null>(manual?.forma_pago ?? null)
  const [error, setError] = useState('')

  async function enviar(e: FormEvent) {
    e.preventDefault()
    setError('')
    const m = leerPrecio(monto)
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return setError('Elegí la fecha.')
    if (!concepto.trim()) return setError('Escribí el concepto (ej: EPE).')
    if (m == null || Number.isNaN(m) || m <= 0) return setError('Poné un monto mayor a 0.')
    try {
      await guardar.mutateAsync({ id: manual?.id, fecha, tipo, concepto: concepto.trim(), detalle: detalle.trim() || null, monto: m, forma_pago: forma })
      alTerminar(fecha)
    } catch (err) {
      setError(mensajeError(err))
    }
  }

  async function eliminar() {
    if (!manual || !confirm(`¿Borrar "${manual.concepto}" de ${formatoPesos(manual.monto)}? Va a la papelera durante 30 días.`)) return
    try {
      await borrar.mutateAsync(manual.id)
      alTerminar()
    } catch (err) {
      setError(mensajeError(err))
    }
  }

  return (
    <form onSubmit={enviar} className="space-y-4">
      <div className="grid grid-cols-2 gap-3">
        <Campo etiqueta="Fecha" type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} />
        <Campo etiqueta="Monto ($) *" inputMode="decimal" value={monto} onChange={(e) => setMonto(e.target.value)} placeholder="Ej: 85.000" />
      </div>
      <Campo
        etiqueta="Concepto *"
        value={concepto}
        onChange={(e) => setConcepto(e.target.value)}
        list={listaId}
        autoComplete="off"
        placeholder={tipo === 'egreso' ? 'Ej: EPE, Alquiler salón' : 'Ej: Alquiler salón'}
        autoFocus={!manual}
      />
      <datalist id={listaId}>
        {CONCEPTOS_CAJA[tipo].map((c) => (
          <option key={c} value={c} />
        ))}
      </datalist>
      <Campo etiqueta="Detalle (opcional)" value={detalle} onChange={(e) => setDetalle(e.target.value)} placeholder="Ej: factura de octubre" />
      <div>
        <p className="mb-1 text-sm font-medium">Forma de pago (opcional)</p>
        <div className="grid grid-cols-2 gap-1 rounded-lg bg-realce p-1 text-sm sm:grid-cols-4">
          {[null, ...FORMAS_PAGO].map((f) => (
            <button key={f ?? 'ninguna'} type="button" onClick={() => setForma(f)} className={cx('rounded-md py-2', forma === f ? 'plata font-semibold' : 'text-suave')}>
              {f ? NOMBRE_FORMA[f] : 'Sin aclarar'}
            </button>
          ))}
        </div>
      </div>
      <p className="text-xs text-suave">Es solo para este resumen: no se descuenta de la caja fuerte ni de ninguna otra parte.</p>
      {error && <Aviso>{error}</Aviso>}
      <div className="flex flex-wrap justify-between gap-2">
        {manual ? (
          <Boton variante="peligro" onClick={eliminar} cargando={borrar.isPending} textoCargando="Borrando…">
            Borrar
          </Boton>
        ) : (
          <span />
        )}
        <Boton type="submit" cargando={guardar.isPending}>
          {manual ? 'Guardar cambios' : 'Guardar'}
        </Boton>
      </div>
    </form>
  )
}
