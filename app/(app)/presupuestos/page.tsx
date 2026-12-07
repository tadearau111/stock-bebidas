'use client'

import Link from 'next/link'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { Suspense, useId, useMemo, useState, type FormEvent } from 'react'
import { BotonesExportar } from '@/components/Exportar'
import { Aviso, Boton, Campo, Cargando, Etiqueta, Tarjeta, Ventana, cx } from '@/components/ui'
import { coincideBusqueda } from '@/lib/calculos/stock'
import {
  ESTADOS,
  LUGAR_INICIAL,
  SECCIONES_INICIALES,
  SENA_INICIAL,
  lineaFecha,
  lineasPrecio,
  textoPresupuesto,
  totalAproximado,
  type EstadoPresupuesto,
  type Presupuesto,
  type SeccionPresupuesto,
} from '@/lib/calculos/presupuestos'
import { useEventos, useGuardarEvento } from '@/lib/eventos'
import { reportePresupuesto, reporteRecibo } from '@/lib/exportar/reportes'
import { formatoFechaEvento, formatoPesos, hoyISO, leerPrecio, mensajeError } from '@/lib/formato'
import { useBorrarPresupuesto, useGuardarPresupuesto, usePresupuestos } from '@/lib/presupuestos'
import { useBorrarRecibo, useGuardarRecibo, useRecibos } from '@/lib/recibos'
import { CONCEPTOS_RECIBO, montoEnLetras, type Recibo } from '@/lib/calculos/recibos'
import { useSesion } from '@/lib/sesion'

export default function PaginaPresupuestos() {
  return (
    <Suspense fallback={<Cargando />}>
      <Presupuestos />
    </Suspense>
  )
}

const COLOR_ESTADO: Record<EstadoPresupuesto, 'gris' | 'verde' | 'rojo'> = { pendiente: 'gris', enviado: 'gris', aceptado: 'verde', rechazado: 'rojo' }
const nombreEstado = (e: EstadoPresupuesto) => ESTADOS.find((x) => x.id === e)?.nombre ?? e

function Presupuestos() {
  const { puede } = useSesion()
  const permitido = puede('presupuestos.gestionar')
  const params = useSearchParams()
  const router = useRouter()
  const ruta = usePathname()
  const { data, isPending, error } = usePresupuestos(permitido)
  const id = params.get('id')
  const ok = params.get('ok')

  if (!permitido) return <Aviso>No tenés permiso para ver los presupuestos.</Aviso>
  if (isPending) return <Cargando />
  if (error) return <Aviso>{mensajeError(error)}</Aviso>

  const ir = (q: string | null) => router.push(q ? `${ruta}?id=${q}` : ruta)
  if (id) {
    const actual = id === 'nuevo' ? null : (data ?? []).find((p) => p.id === id)
    if (id !== 'nuevo' && !actual) return <Aviso>No encontramos ese presupuesto (puede que lo hayan borrado).</Aviso>
    return (
      <Editor
        key={id}
        presupuesto={actual ?? null}
        ultimo={(data ?? [])[0] ?? null}
        avisoInicial={ok === 'guardado' ? 'Presupuesto guardado.' : ok === 'duplicado' ? 'Copia creada: cambiá lo que haga falta y guardá.' : ''}
        volver={() => ir(null)}
        abrir={(nuevoId, que) => router.replace(`${ruta}?id=${nuevoId}&ok=${que}`)}
      />
    )
  }
  return <Lista presupuestos={data ?? []} abrir={ir} />
}

// ------------------------------------------------------------------ Lista

function Lista({ presupuestos, abrir }: { presupuestos: Presupuesto[]; abrir: (id: string) => void }) {
  const [busqueda, setBusqueda] = useState('')
  const [estado, setEstado] = useState<EstadoPresupuesto | 'todos'>('todos')
  const lista = presupuestos.filter((p) => (estado === 'todos' || p.estado === estado) && coincideBusqueda(busqueda, [p.cliente, p.tipo_evento, p.contacto]))

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Presupuestos</h1>
          <p className="text-sm text-suave">Para armar y mandar los presupuestos cuando consultan por una fecha. Cuando lo aceptan, lo pasás a Eventos.</p>
        </div>
        <Boton onClick={() => abrir('nuevo')}>+ Nuevo presupuesto</Boton>
      </div>

      <div className="flex flex-wrap gap-2">
        <input
          value={busqueda}
          onChange={(e) => setBusqueda(e.target.value)}
          placeholder="Buscar por cliente…"
          className="min-h-11 flex-1 rounded-lg border border-borde bg-superficie px-3 outline-none focus:border-marca-500"
        />
        <div className="flex gap-1 overflow-x-auto rounded-lg border border-borde p-1 text-sm">
          {(['todos', ...ESTADOS.map((e) => e.id)] as const).map((e) => (
            <button
              key={e}
              onClick={() => setEstado(e)}
              className={cx('whitespace-nowrap rounded-md px-3 py-1.5', estado === e ? 'plata font-semibold' : 'text-suave hover:bg-realce')}
            >
              {e === 'todos' ? 'Todos' : nombreEstado(e)}
            </button>
          ))}
        </div>
      </div>

      {lista.length === 0 ? (
        <Tarjeta className="px-4 py-10 text-center text-suave">
          {presupuestos.length === 0 ? 'Todavía no hay presupuestos. Tocá “+ Nuevo presupuesto”.' : 'No hay presupuestos con ese filtro.'}
        </Tarjeta>
      ) : (
        <Tarjeta className="divide-y divide-borde">
          {lista.map((p) => {
            const total = totalAproximado(p)
            return (
              <button key={p.id} onClick={() => abrir(p.id)} className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-realce">
                <span className="min-w-0">
                  <span className="block truncate font-medium">
                    {p.cliente}
                    {p.tipo_evento && <span className="font-normal text-suave"> · {p.tipo_evento}</span>}
                  </span>
                  <span className="block truncate text-xs text-suave">{lineaFecha(p) || 'Sin fecha'}</span>
                </span>
                <span className="flex shrink-0 flex-col items-end gap-1">
                  <Etiqueta color={COLOR_ESTADO[p.estado]}>{nombreEstado(p.estado)}</Etiqueta>
                  {total != null && <span className="tabular text-sm">{formatoPesos(total)}</span>}
                </span>
              </button>
            )
          })}
        </Tarjeta>
      )}
    </div>
  )
}

// ------------------------------------------------------------------ Editor

const miles = (v: number | null | undefined) => (v == null ? '' : v.toLocaleString('es-AR', { maximumFractionDigits: 2 }))

function Editor({
  presupuesto,
  ultimo,
  avisoInicial,
  volver,
  abrir,
}: {
  presupuesto: Presupuesto | null
  ultimo: Presupuesto | null
  avisoInicial: string
  volver: () => void
  abrir: (id: string, que: 'guardado' | 'duplicado') => void
}) {
  const guardar = useGuardarPresupuesto()
  const borrar = useBorrarPresupuesto()
  const crearEvento = useGuardarEvento()
  const { puede } = useSesion()
  const { data: eventos } = useEventos()
  // Un presupuesto nuevo arranca con el lugar y las secciones del último (o las del ejemplo)
  const base = presupuesto ?? (ultimo ? { ...ultimo, cliente: '', contacto: null, fecha: null, personas: null, notas: null } : null)

  const [lugar, setLugar] = useState(base?.lugar ?? LUGAR_INICIAL)
  const [cliente, setCliente] = useState(base?.cliente ?? '')
  const [contacto, setContacto] = useState(base?.contacto ?? '')
  const [tipo, setTipo] = useState(base?.tipo_evento ?? '')
  const [fecha, setFecha] = useState(base?.fecha ?? '')
  const [personas, setPersonas] = useState(base?.personas ? String(base.personas) : '')
  const [desde, setDesde] = useState(base?.hora_desde ?? '21')
  const [hasta, setHasta] = useState(base?.hora_hasta ?? '05')
  const [secciones, setSecciones] = useState<SeccionPresupuesto[]>(base?.secciones?.length ? base.secciones : SECCIONES_INICIALES)
  const [valor, setValor] = useState(miles(base?.valor_persona))
  const [valorNinos, setValorNinos] = useState(miles(base?.valor_ninos))
  const [edadNinos, setEdadNinos] = useState(base?.edad_ninos ?? '')
  const [ninos, setNinos] = useState(presupuesto?.ninos != null ? String(presupuesto.ninos) : '')
  // Uno existente: su seña · uno nuevo: la del último (o el texto de ejemplo)
  const [sena, setSena] = useState(presupuesto ? (presupuesto.sena ?? '') : ultimo?.sena || SENA_INICIAL)
  const [notas, setNotas] = useState(presupuesto?.notas ?? '')
  const [estado, setEstado] = useState<EstadoPresupuesto>(presupuesto?.estado ?? 'pendiente')
  const [error, setError] = useState('')
  const [aviso, setAviso] = useState(avisoInicial)
  const [vista, setVista] = useState<'presupuesto' | 'recibos'>('presupuesto')
  const { data: todosRecibos } = useRecibos()
  const cantidadRecibos = presupuesto ? (todosRecibos ?? []).filter((r) => r.presupuesto_id === presupuesto.id).length : 0

  const valorNum = leerPrecio(valor)
  const valorNinosNum = leerPrecio(valorNinos)
  const datos = {
    lugar: lugar.trim() || null,
    cliente: cliente.trim(),
    contacto: contacto.trim() || null,
    tipo_evento: tipo.trim() || null,
    fecha: fecha || null,
    personas: personas.trim() ? Number(personas) : null,
    hora_desde: desde.trim() || null,
    hora_hasta: hasta.trim() || null,
    secciones: secciones.map((s) => ({ titulo: s.titulo.trim(), texto: s.texto.replace(/\s+$/g, '') })),
    valor_persona: valorNum == null || Number.isNaN(valorNum) ? null : valorNum,
    valor_ninos: valorNinosNum == null || Number.isNaN(valorNinosNum) ? null : valorNinosNum,
    edad_ninos: edadNinos.trim() || null,
    ninos: ninos.trim() ? Number(ninos) : null,
    sena: sena.trim() || null,
    notas: notas.trim() || null,
    estado,
  }
  const texto = textoPresupuesto({ ...datos, cliente: datos.cliente || 'Cliente' })
  const total = totalAproximado(datos)
  const ocupada = useMemo(() => (fecha ? (eventos ?? []).filter((e) => e.fecha === fecha && e.id !== presupuesto?.evento_id) : []), [eventos, fecha, presupuesto?.evento_id])

  const mostrar = (m: string) => {
    setAviso(m)
    setTimeout(() => setAviso(''), 3500)
  }

  function validar(): string | null {
    if (!datos.cliente) return 'Escribí el nombre del cliente.'
    if (datos.personas != null && (!Number.isInteger(datos.personas) || datos.personas <= 0)) return 'La cantidad de personas tiene que ser un número entero.'
    if (valorNum != null && (Number.isNaN(valorNum) || valorNum < 0)) return 'La tarjeta de adultos no es válida.'
    if (valorNinosNum != null && (Number.isNaN(valorNinosNum) || valorNinosNum < 0)) return 'La tarjeta de niños no es válida.'
    if (datos.ninos != null && (!Number.isInteger(datos.ninos) || datos.ninos < 0)) return 'La cantidad de niños tiene que ser un número entero.'
    if (datos.ninos != null && datos.personas != null && datos.ninos > datos.personas) return 'Los niños no pueden ser más que el total de personas.'
    return null
  }

  async function guardarTodo(extra: Partial<typeof datos> = {}): Promise<string | null> {
    setError('')
    const problema = validar()
    if (problema) {
      setError(problema)
      return null
    }
    try {
      const id = await guardar.mutateAsync({ id: presupuesto?.id, datos: { ...datos, ...extra } })
      if (!presupuesto) abrir(id, 'guardado')
      return id
    } catch (e) {
      setError(mensajeError(e))
      return null
    }
  }

  async function copiarTexto() {
    try {
      await navigator.clipboard.writeText(texto)
      mostrar('Texto copiado: pegalo en WhatsApp.')
    } catch {
      setError('No se pudo copiar. Mantené apretado el texto de la vista previa para copiarlo.')
    }
  }

  async function duplicar() {
    if (!presupuesto) return
    try {
      const id = await guardar.mutateAsync({ datos: { ...datos, cliente: `${datos.cliente} (copia)`, estado: 'pendiente', evento_id: null } })
      abrir(id, 'duplicado')
    } catch (e) {
      setError(mensajeError(e))
    }
  }

  async function eliminar() {
    if (!presupuesto || !confirm(`¿Borrar el presupuesto de ${presupuesto.cliente}? Va a la papelera durante 30 días.`)) return
    try {
      await borrar.mutateAsync(presupuesto.id)
      volver()
    } catch (e) {
      setError(mensajeError(e))
    }
  }

  async function pasarAEvento() {
    if (!datos.fecha) return setError('Para crear el evento, cargá la fecha.')
    if (!datos.personas) return setError('Para crear el evento, cargá la cantidad de personas.')
    const aviso = ocupada.length ? `\n\nOjo: ese día ya hay ${ocupada.length === 1 ? 'un evento' : `${ocupada.length} eventos`} (${ocupada.map((e) => e.nombre).join(', ')}).` : ''
    if (!confirm(`¿Crear el evento "${datos.cliente}" para el ${formatoFechaEvento(datos.fecha)}?${aviso}\n\nEl presupuesto queda como Aceptado.`)) return
    const id = await guardarTodo()
    if (!id) return
    try {
      const notasEvento = [lineaFecha(datos), ...lineasPrecio(datos), datos.contacto ? `Contacto: ${datos.contacto}` : null, 'Creado desde un presupuesto.']
        .filter(Boolean)
        .join(' · ')
      const eventoId = await crearEvento.mutateAsync({
        datos: { fecha: datos.fecha, nombre: datos.tipo_evento ? `${datos.tipo_evento} · ${datos.cliente}` : datos.cliente, personas: datos.personas, notas: notasEvento, tipo_barra: 'propia' },
      })
      await guardar.mutateAsync({ id, datos: { evento_id: eventoId, estado: 'aceptado' } })
      setEstado('aceptado')
      mostrar('Evento creado. Desde el evento podés cargar la seña en “Admin. final evento”.')
    } catch (e) {
      setError(mensajeError(e))
    }
  }

  const cambiarSeccion = (i: number, cambios: Partial<SeccionPresupuesto>) => setSecciones((ss) => ss.map((s, j) => (j === i ? { ...s, ...cambios } : s)))
  const moverSeccion = (i: number, d: -1 | 1) =>
    setSecciones((ss) => {
      const n = [...ss]
      const j = i + d
      if (j < 0 || j >= n.length) return ss
      ;[n[i], n[j]] = [n[j], n[i]]
      return n
    })

  const area = 'block w-full rounded-lg border border-borde bg-superficie px-3 py-2 text-sm outline-none focus:border-marca-500'

  return (
    <div className="space-y-5">
      <div>
        <button onClick={volver} className="text-sm text-suave hover:text-tinta">
          ‹ Presupuestos
        </button>
        <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-2xl font-semibold">{presupuesto ? presupuesto.cliente : 'Nuevo presupuesto'}</h1>
          <div className="flex flex-wrap gap-1 rounded-lg border border-borde p-1 text-sm">
            {ESTADOS.map((e) => (
              <button key={e.id} type="button" onClick={() => setEstado(e.id)} className={cx('rounded-md px-3 py-1.5', estado === e.id ? 'plata font-semibold' : 'text-suave hover:bg-realce')}>
                {e.nombre}
              </button>
            ))}
          </div>
        </div>
        {presupuesto?.evento_id && (
          <p className="mt-1 text-sm">
            ✓ Ya tiene evento:{' '}
            <Link href={`/evento?id=${presupuesto.evento_id}&p=administracion`} className="text-marca-700 underline">
              ver el evento
            </Link>
          </p>
        )}
      </div>

      {/* Pestañas: el presupuesto y sus recibos (los recibos, una vez guardado) */}
      {presupuesto && (
        <div className="flex gap-1 border-b border-borde">
          {(['presupuesto', 'recibos'] as const).map((v) => (
            <button
              key={v}
              type="button"
              onClick={() => setVista(v)}
              className={cx('rounded-t-lg px-4 py-2 text-sm', vista === v ? 'plata font-semibold' : 'text-suave hover:bg-realce hover:text-tinta')}
            >
              {v === 'presupuesto' ? 'Presupuesto' : `Recibos${cantidadRecibos ? ` (${cantidadRecibos})` : ''}`}
            </button>
          ))}
        </div>
      )}

      {error && <Aviso>{error}</Aviso>}
      {aviso && <Aviso tipo="ok">✓ {aviso}</Aviso>}

      {vista === 'recibos' && presupuesto && <PestanaRecibos presupuesto={presupuesto} recibos={todosRecibos ?? []} />}

      {/* Se oculta (sin perder lo que se está escribiendo) mientras se ven los recibos */}
      <div className={cx('grid gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]', vista === 'recibos' && 'hidden')}>
        <div className="space-y-5">
          {/* Cliente y fecha */}
          <Tarjeta className="space-y-3 p-4">
            <div className="grid grid-cols-2 gap-3">
              <Campo etiqueta="Lugar" value={lugar} onChange={(e) => setLugar(e.target.value)} placeholder={LUGAR_INICIAL} />
              <Campo etiqueta="Cliente *" value={cliente} onChange={(e) => setCliente(e.target.value)} placeholder="Ej: Stefania Felice" autoFocus={!presupuesto} />
              <Campo etiqueta="Contacto (opcional)" value={contacto} onChange={(e) => setContacto(e.target.value)} placeholder="Teléfono o email" />
              <Campo etiqueta="Tipo de evento (opcional)" value={tipo} onChange={(e) => setTipo(e.target.value)} placeholder="Ej: Cumpleaños de 30" />
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Campo etiqueta="Fecha" type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} />
              <Campo etiqueta="Personas (aprox)" type="number" inputMode="numeric" min={1} value={personas} onChange={(e) => setPersonas(e.target.value)} placeholder="Ej: 100" />
              <Campo etiqueta="Desde (hs)" value={desde} onChange={(e) => setDesde(e.target.value)} placeholder="21" />
              <Campo etiqueta="Hasta (hs)" value={hasta} onChange={(e) => setHasta(e.target.value)} placeholder="05" />
            </div>
            {ocupada.length > 0 && (
              <Aviso tipo="info">
                Ese día ya hay {ocupada.length === 1 ? 'un evento' : `${ocupada.length} eventos`}: {ocupada.map((e) => e.nombre).join(', ')}.
              </Aviso>
            )}
          </Tarjeta>

          {/* Secciones */}
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-lg font-semibold">Secciones</h2>
              <Boton variante="secundario" onClick={() => setSecciones((ss) => [...ss, { titulo: '', texto: '' }])}>
                + Sección
              </Boton>
            </div>
            <p className="text-xs text-suave">Cada sección es un bloque del mensaje (Comida, Trasnoche, Bebida, Incluye…). Escribí un renglón por cosa; dejá un renglón vacío para separar opciones.</p>
            {secciones.map((s, i) => (
              <Tarjeta key={i} className="space-y-2 p-3">
                <div className="flex items-center gap-2">
                  <input
                    value={s.titulo}
                    onChange={(e) => cambiarSeccion(i, { titulo: e.target.value })}
                    placeholder="Título (ej: Comida)"
                    className="min-h-10 flex-1 rounded-lg border border-borde bg-superficie px-3 font-semibold outline-none focus:border-marca-500"
                  />
                  <button type="button" onClick={() => moverSeccion(i, -1)} disabled={i === 0} className="rounded px-2 py-1 text-suave hover:bg-realce disabled:opacity-30" aria-label="Subir">
                    ↑
                  </button>
                  <button
                    type="button"
                    onClick={() => moverSeccion(i, 1)}
                    disabled={i === secciones.length - 1}
                    className="rounded px-2 py-1 text-suave hover:bg-realce disabled:opacity-30"
                    aria-label="Bajar"
                  >
                    ↓
                  </button>
                  <button
                    type="button"
                    onClick={() => setSecciones((ss) => ss.filter((_, j) => j !== i))}
                    className="rounded px-2 py-1 text-suave hover:bg-realce hover:text-alerta"
                    aria-label="Quitar sección"
                  >
                    ✕
                  </button>
                </div>
                <textarea
                  value={s.texto}
                  onChange={(e) => cambiarSeccion(i, { texto: e.target.value })}
                  rows={Math.max(3, s.texto.split('\n').length + 1)}
                  placeholder="Un renglón por cosa"
                  className={area}
                />
              </Tarjeta>
            ))}
          </section>

          {/* Valor */}
          <Tarjeta className="space-y-3 p-4">
            <div className="grid grid-cols-2 gap-3">
              <Campo etiqueta="Tarjeta adultos ($)" inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} placeholder="Ej: 38.000" />
              <Campo etiqueta="Tarjeta niños ($, opcional)" inputMode="decimal" value={valorNinos} onChange={(e) => setValorNinos(e.target.value)} placeholder="Ej: 20.000" />
              <Campo etiqueta="Edad de los niños (opcional)" value={edadNinos} onChange={(e) => setEdadNinos(e.target.value)} placeholder="Ej: 3 a 12 años" />
              <Campo
                etiqueta="Cantidad de niños (opcional)"
                type="number"
                inputMode="numeric"
                min={0}
                value={ninos}
                onChange={(e) => setNinos(e.target.value)}
                placeholder="Ej: 20"
                ayuda="Para el total aproximado"
              />
            </div>
            <div className="rounded-lg bg-realce px-3 py-2">
              <p className="text-xs text-suave">Total aproximado (no se manda)</p>
              <p className="tabular text-lg font-semibold">{total == null ? '—' : formatoPesos(total)}</p>
              <p className="text-[11px] text-suave">
                {datos.personas
                  ? `${datos.personas - Math.min(datos.ninos ?? 0, datos.personas)} adultos × tarjeta adultos` +
                    (datos.ninos && datos.valor_ninos != null ? ` + ${datos.ninos} niños × tarjeta niños` : '')
                  : 'Cargá la cantidad de personas'}
              </p>
            </div>
            <div>
              <label htmlFor="presupuesto-sena" className="mb-1 block text-sm font-medium">
                Seña (para reservar la fecha)
              </label>
              <textarea
                id="presupuesto-sena"
                value={sena}
                onChange={(e) => setSena(e.target.value)}
                rows={Math.max(2, sena.split('\n').length)}
                placeholder="Ej: Para reservar la fecha se debe abonar el valor de 30 tarjetas."
                className={area}
              />
              <p className="mt-1 text-xs text-suave">Sale al final del mensaje. Si la dejás vacía, no sale.</p>
            </div>
            <div>
              <label htmlFor="presupuesto-notas" className="mb-1 block text-sm font-medium">
                Notas internas (no se mandan)
              </label>
              <textarea id="presupuesto-notas" value={notas} onChange={(e) => setNotas(e.target.value)} rows={2} placeholder="Ej: pidió precio con trasnoche" className={area} />
            </div>
          </Tarjeta>
        </div>

        {/* Vista previa del mensaje */}
        <div className="space-y-3 lg:sticky lg:top-4 lg:self-start">
          <h2 className="text-lg font-semibold">Mensaje para el cliente</h2>
          <Tarjeta className="whitespace-pre-wrap border-emerald-900 bg-[#103a2a] p-4 text-[15px] leading-relaxed">{texto}</Tarjeta>
          <div className="flex flex-wrap gap-2">
            <Boton onClick={() => guardarTodo().then((id) => id && presupuesto && mostrar('Presupuesto guardado.'))} cargando={guardar.isPending}>
              Guardar
            </Boton>
            <Boton variante="secundario" onClick={copiarTexto}>
              Copiar texto
            </Boton>
            <BotonesExportar
              compacto
              crear={() => reportePresupuesto({ ...(presupuesto ?? ({} as Presupuesto)), ...datos, cliente: datos.cliente || 'Cliente', evento_id: presupuesto?.evento_id ?? null } as Presupuesto)}
            />
          </div>
          <div className="flex flex-wrap gap-2 border-t border-borde pt-3">
            {puede('eventos.gestionar') && !presupuesto?.evento_id && (
              <Boton variante="secundario" onClick={pasarAEvento} cargando={crearEvento.isPending} textoCargando="Creando…">
                Crear evento
              </Boton>
            )}
            {presupuesto && (
              <Boton variante="secundario" onClick={duplicar}>
                Duplicar
              </Boton>
            )}
            {presupuesto && (
              <Boton variante="peligro" onClick={eliminar} cargando={borrar.isPending} textoCargando="Borrando…">
                Borrar
              </Boton>
            )}
          </div>
          <p className="text-xs text-suave">Al guardar se actualiza el presupuesto. “Crear evento” lo pasa a Eventos con la fecha, el nombre y las personas.</p>
        </div>
      </div>
    </div>
  )
}

// ------------------------------------------------------------------ Recibos de dinero

function PestanaRecibos({ presupuesto, recibos }: { presupuesto: Presupuesto; recibos: Recibo[] }) {
  const [edicion, setEdicion] = useState<{ recibo?: Recibo } | null>(null)
  const propios = recibos.filter((r) => r.presupuesto_id === presupuesto.id)
  const total = Math.round(propios.reduce((t, r) => t + r.monto, 0) * 100) / 100
  const presupuestado = totalAproximado(presupuesto)
  // Alias usados antes (para sugerir), los más recientes primero
  const alias = [...new Set([...recibos].reverse().map((r) => r.alias?.trim()).filter((a): a is string => !!a))]

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <p className="text-sm text-suave">Cada pago del cliente (seña, pagos a cuenta, saldo) con su recibo en PDF para mandarle. No toca la caja ni nada más.</p>
        <Boton onClick={() => setEdicion({})}>+ Nuevo recibo</Boton>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        <Tarjeta className="border-marca-500 px-4 py-3">
          <p className="text-xs text-suave">Total recibido</p>
          <p className="tabular texto-plata text-2xl font-semibold">{formatoPesos(total)}</p>
        </Tarjeta>
        {presupuestado != null && (
          <>
            <Tarjeta className="px-4 py-3">
              <p className="text-xs text-suave">Total aproximado del presupuesto</p>
              <p className="tabular text-2xl font-semibold">{formatoPesos(presupuestado)}</p>
            </Tarjeta>
            <Tarjeta className="col-span-2 px-4 py-3 sm:col-span-1">
              <p className="text-xs text-suave">Falta (aprox.)</p>
              <p className="tabular text-2xl font-semibold">{formatoPesos(Math.max(0, Math.round((presupuestado - total) * 100) / 100))}</p>
            </Tarjeta>
          </>
        )}
      </div>

      {propios.length === 0 ? (
        <Tarjeta className="px-4 py-8 text-center text-suave">Todavía no hay recibos. Tocá “+ Nuevo recibo” cuando te paguen la seña.</Tarjeta>
      ) : (
        <Tarjeta className="divide-y divide-borde">
          {propios.map((r) => (
            <div key={r.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
              <button onClick={() => setEdicion({ recibo: r })} className="min-w-0 text-left">
                <span className="block font-medium">
                  Nº {String(r.numero).padStart(4, '0')} · {r.concepto || 'Pago'} · <span className="tabular">{formatoPesos(r.monto)}</span>
                </span>
                <span className="block text-xs text-suave">
                  {r.fecha.split('-').reverse().join('/')} · {r.forma_pago === 'efectivo' ? 'Efectivo' : `Transferencia${r.alias ? ` (${r.alias})` : ''}`} ·{' '}
                  <span className="text-marca-700 underline">Editar</span>
                </span>
              </button>
              <BotonesExportar compacto crear={() => reporteRecibo(presupuesto, r, propios)} />
            </div>
          ))}
        </Tarjeta>
      )}

      <Ventana abierta={!!edicion} alCerrar={() => setEdicion(null)} titulo={edicion?.recibo ? `Recibo Nº ${String(edicion.recibo.numero).padStart(4, '0')}` : 'Nuevo recibo'}>
        {edicion && (
          <FormRecibo
            key={edicion.recibo?.id ?? 'nuevo'}
            presupuesto={presupuesto}
            recibo={edicion.recibo}
            alias={alias}
            primero={propios.length === 0}
            alTerminar={() => setEdicion(null)}
          />
        )}
      </Ventana>
    </div>
  )
}

function FormRecibo({
  presupuesto,
  recibo,
  alias,
  primero,
  alTerminar,
}: {
  presupuesto: Presupuesto
  recibo?: Recibo
  alias: string[]
  primero: boolean
  alTerminar: () => void
}) {
  const guardar = useGuardarRecibo()
  const borrar = useBorrarRecibo()
  const listaAlias = useId()
  const listaConceptos = useId()
  const [fecha, setFecha] = useState(recibo?.fecha ?? hoyISO())
  const [monto, setMonto] = useState(recibo ? recibo.monto.toLocaleString('es-AR', { maximumFractionDigits: 2 }) : '')
  const [forma, setForma] = useState<'efectivo' | 'transferencia'>(recibo?.forma_pago ?? 'transferencia')
  const [aliasTexto, setAlias] = useState(recibo?.alias ?? alias[0] ?? '')
  const [concepto, setConcepto] = useState(recibo?.concepto ?? (primero ? 'Seña' : 'Pago a cuenta'))
  const [recibidoDe, setRecibidoDe] = useState(recibo?.recibido_de ?? presupuesto.cliente)
  const [notas, setNotas] = useState(recibo?.notas ?? '')
  const [error, setError] = useState('')
  const m = leerPrecio(monto)

  async function enviar(e: FormEvent) {
    e.preventDefault()
    setError('')
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return setError('Elegí la fecha del pago.')
    if (m == null || Number.isNaN(m) || m <= 0) return setError('Poné el monto recibido.')
    if (forma === 'transferencia' && !aliasTexto.trim()) return setError('Escribí a qué alias se transfirió.')
    try {
      await guardar.mutateAsync({
        id: recibo?.id,
        datos: {
          presupuesto_id: presupuesto.id,
          fecha,
          monto: m,
          forma_pago: forma,
          alias: forma === 'transferencia' ? aliasTexto.trim() : null,
          concepto: concepto.trim() || null,
          recibido_de: recibidoDe.trim() || presupuesto.cliente,
          notas: notas.trim() || null,
        },
      })
      alTerminar()
    } catch (err) {
      setError(mensajeError(err))
    }
  }

  async function eliminar() {
    if (!recibo || !confirm(`¿Borrar el recibo Nº ${String(recibo.numero).padStart(4, '0')} de ${formatoPesos(recibo.monto)}? Va a la papelera durante 30 días.`)) return
    try {
      await borrar.mutateAsync(recibo.id)
      alTerminar()
    } catch (err) {
      setError(mensajeError(err))
    }
  }

  return (
    <form onSubmit={enviar} className="space-y-4">
      <div className="grid grid-cols-2 gap-3">
        <Campo etiqueta="Fecha del pago" type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} />
        <Campo etiqueta="Monto recibido ($) *" inputMode="decimal" value={monto} onChange={(e) => setMonto(e.target.value)} placeholder="Ej: 500.000" autoFocus={!recibo} />
      </div>
      {m != null && !Number.isNaN(m) && m > 0 && <p className="-mt-2 text-xs text-suave">Son {montoEnLetras(m)}.</p>}
      <div>
        <p className="mb-1 text-sm font-medium">Forma de pago</p>
        <div className="grid grid-cols-2 gap-1 rounded-lg bg-realce p-1 text-sm">
          {(['efectivo', 'transferencia'] as const).map((f) => (
            <button key={f} type="button" onClick={() => setForma(f)} className={cx('rounded-md py-2', forma === f ? 'plata font-semibold' : 'text-suave')}>
              {f === 'efectivo' ? 'Efectivo' : 'Transferencia'}
            </button>
          ))}
        </div>
      </div>
      {forma === 'transferencia' && (
        <>
          <Campo etiqueta="¿A qué alias? *" value={aliasTexto} onChange={(e) => setAlias(e.target.value)} list={listaAlias} autoComplete="off" placeholder="Ej: hub.elhall" />
          <datalist id={listaAlias}>
            {alias.map((a) => (
              <option key={a} value={a} />
            ))}
          </datalist>
        </>
      )}
      <div className="grid grid-cols-2 gap-3">
        <Campo etiqueta="Concepto" value={concepto} onChange={(e) => setConcepto(e.target.value)} list={listaConceptos} autoComplete="off" placeholder="Ej: Seña" />
        <Campo etiqueta="Recibido de" value={recibidoDe} onChange={(e) => setRecibidoDe(e.target.value)} />
      </div>
      <datalist id={listaConceptos}>
        {CONCEPTOS_RECIBO.map((c) => (
          <option key={c} value={c} />
        ))}
      </datalist>
      <Campo etiqueta="Notas (opcional)" value={notas} onChange={(e) => setNotas(e.target.value)} placeholder="Sale en el recibo" />
      {error && <Aviso>{error}</Aviso>}
      <div className="flex flex-wrap justify-between gap-2">
        {recibo ? (
          <Boton variante="peligro" onClick={eliminar} cargando={borrar.isPending} textoCargando="Borrando…">
            Borrar
          </Boton>
        ) : (
          <span />
        )}
        <Boton type="submit" cargando={guardar.isPending}>
          {recibo ? 'Guardar cambios' : 'Guardar recibo'}
        </Boton>
      </div>
    </form>
  )
}
