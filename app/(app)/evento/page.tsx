'use client'

import Link from 'next/link'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { Fragment, Suspense, useState } from 'react'
import { ElegirEncargados, NombresEncargados } from '@/components/eventos/Encargados'
import { FormEvento } from '@/components/eventos/FormEvento'
import { TIPOS_BARRA } from '@/lib/calculos/evento'
import { PestanaBarra } from '@/components/eventos/PestanaBarra'
import { PestanaBebidaAbierta } from '@/components/eventos/PestanaBebidaAbierta'
import { PestanaAdministracion } from '@/components/eventos/PestanaAdministracion'
import { PestanaCaja } from '@/components/eventos/PestanaCaja'
import { PestanaCajeros } from '@/components/eventos/PestanaCajeros'
import { PestanaCostos } from '@/components/eventos/PestanaCostos'
import { PestanaResumen } from '@/components/eventos/PestanaResumen'
import { Aviso, Boton, Cargando, Ventana, cx } from '@/components/ui'
import { useArchivarEvento, useBorrarEvento, useEvento } from '@/lib/eventos'
import { insertar } from '@/lib/offline/cola'
import { useCargaEvento } from '@/lib/offline/sincronizar'
import { formatoFechaEvento, formatoNumero, mensajeError } from '@/lib/formato'
import { useLocalId, useSesion } from '@/lib/sesion'

export default function PaginaEvento() {
  return (
    <Suspense fallback={<Cargando />}>
      <Evento />
    </Suspense>
  )
}

function Evento() {
  const params = useSearchParams()
  const router = useRouter()
  const ruta = usePathname()
  const id = params.get('id') ?? ''
  const pestana = params.get('p') ?? ''
  const { puede } = useSesion()
  const localId = useLocalId()
  const { data: detalle, isPending, error } = useEvento(id)
  const carga = useCargaEvento(id)
  const borrar = useBorrarEvento()
  const archivar = useArchivarEvento()
  const [editando, setEditando] = useState(false)
  const [eligiendoEncargados, setEligiendoEncargados] = useState(false)
  const [errorAccion, setErrorAccion] = useState('')

  const irA = (p: string) => router.replace(`${ruta}?id=${id}&p=${p}`, { scroll: false })

  if (!id) return <Aviso>Falta el evento.</Aviso>
  if (isPending) return <Cargando />
  if (error) return <Aviso>{mensajeError(error)}</Aviso>
  if (!detalle)
    return (
      <div className="space-y-3">
        <Aviso>No encontramos este evento, o no tenés acceso.</Aviso>
        <Link href="/eventos" className="text-marca-700 underline">
          Volver a eventos
        </Link>
      </div>
    )

  const { evento, barras } = detalle
  const barraActiva = barras.find((b) => b.id === pestana)
  // Qué pestañas ve cada rol (la base de datos también lo controla):
  // Costos: quien gestiona eventos · Bebida abierta y Resumen: eventos.resumen · Cajeros y Caja: eventos.caja
  const verCostos = puede('eventos.gestionar')
  const verResumen = puede('eventos.resumen')
  const verCaja = puede('eventos.caja')
  const verAdministracion = puede('eventos.administracion')
  const fijas = [
    ...(verResumen ? ['abierta', 'resumen'] : []),
    ...(verCostos ? ['costos'] : []),
    ...(verCaja ? ['cajeros', 'caja'] : []),
    ...(verAdministracion ? ['administracion'] : []),
  ]
  const actual = barraActiva ? barraActiva.id : fijas.includes(pestana) ? pestana : (barras[0]?.id ?? fijas[0] ?? '')
  const barraMostrada = barras.find((b) => b.id === actual)

  async function agregarBarra() {
    setErrorAccion('')
    const orden = Math.max(0, ...barras.map((b) => b.orden)) + 1
    try {
      const op = insertar('barras', { evento_id: id, local_id: localId, nombre: `Barra ${barras.length + 1}`, orden })
      await carga.guardar(`Nueva barra: Barra ${barras.length + 1}`, [op])
      irA(String(op.filas[0].id))
    } catch (e) {
      setErrorAccion(mensajeError(e))
    }
  }

  async function alternarArchivo() {
    setErrorAccion('')
    try {
      await archivar.mutateAsync({ id, archivado: !evento.archivado })
      if (!evento.archivado) router.replace('/eventos')
    } catch (e) {
      setErrorAccion(mensajeError(e))
    }
  }

  async function borrarEvento() {
    const aviso =
      `¿Borrar el evento "${evento.nombre}"?\n\n` +
      'Se borra todo lo cargado y lo consumido VUELVE AL DEPÓSITO: el stock va a subir como si esa bebida no se hubiera usado.\n\n' +
      'Usalo solo para eventos de prueba o cargados por error. Si solo querés sacarlo de la lista, tocá "Archivar".\n\nVa a la papelera: lo podés restaurar durante 30 días.'
    if (!confirm(aviso)) return
    try {
      await borrar.mutateAsync(id)
      router.replace('/eventos')
    } catch (e) {
      setErrorAccion(mensajeError(e))
    }
  }

  const nombres: Record<string, string> = {
    abierta: 'Bebida abierta',
    resumen: 'Resumen',
    costos: 'Costos',
    cajeros: 'Cajeros',
    caja: 'Caja',
    administracion: 'Admin. final evento',
  }
  const pestanas = [...barras.map((b) => ({ id: b.id, nombre: b.nombre })), { id: '+barra', nombre: '' }, ...fijas.map((id) => ({ id, nombre: nombres[id] }))]

  return (
    <div className="space-y-4">
      <div>
        <Link href="/eventos" className="text-sm text-suave hover:text-tinta">
          ‹ Eventos
        </Link>
        <div className="mt-1 flex flex-wrap items-start justify-between gap-2">
          <div>
            <h1 className="text-2xl font-semibold">{evento.nombre}</h1>
            <p className="text-suave">
              {formatoFechaEvento(evento.fecha)} · {formatoNumero(evento.personas)} personas · {TIPOS_BARRA[evento.tipo_barra ?? 'propia'].nombre}
            </p>
            {evento.notas && <p className="mt-1 text-sm text-suave">{evento.notas}</p>}
            {puede('usuarios.gestionar') && <NombresEncargados eventoId={evento.id} />}
          </div>
          {puede('eventos.gestionar') && (
            <div className="flex flex-wrap gap-2">
              <Boton variante="secundario" onClick={() => setEditando(true)}>
                Editar
              </Boton>
              {puede('usuarios.gestionar') && (
                <Boton variante="secundario" onClick={() => setEligiendoEncargados(true)}>
                  Encargados
                </Boton>
              )}
              <Boton variante="secundario" onClick={alternarArchivo} cargando={archivar.isPending} textoCargando="…">
                {evento.archivado ? 'Desarchivar' : 'Archivar'}
              </Boton>
              <Boton variante="peligro" onClick={borrarEvento} cargando={borrar.isPending} textoCargando="Borrando…">
                Borrar
              </Boton>
            </div>
          )}
        </div>
      </div>

      {evento.archivado && (
        <Aviso tipo="info">
          Este evento está <b>archivado</b>: no aparece en la lista de eventos, pero sigue guardado y contando para el stock del depósito. Lo podés seguir
          consultando y corrigiendo.
        </Aviso>
      )}
      {errorAccion && <Aviso>{errorAccion}</Aviso>}

      {/* Pestañas */}
      <div className="sticky top-[57px] z-[5] -mx-4 border-b border-borde bg-fondo/90 px-4 backdrop-blur md:top-0 md:mx-0 md:px-0">
        <div className="flex gap-1 overflow-x-auto py-2">
          {pestanas.map((p) => (
            <Fragment key={p.id}>
              {p.id === '+barra' ? (
                <button
                  onClick={agregarBarra}
                  disabled={carga.guardando}
                  className="mr-2 shrink-0 whitespace-nowrap rounded-lg border border-dashed border-borde px-3 py-2 text-sm text-suave hover:border-marca-500 hover:text-tinta"
                >
                  +1 Barra
                </button>
              ) : (
                <button
                  onClick={() => irA(p.id)}
                  className={cx(
                    'shrink-0 whitespace-nowrap rounded-lg px-3 py-2 text-sm transition-colors',
                    actual === p.id ? 'plata font-semibold' : 'text-suave hover:bg-realce hover:text-tinta',
                  )}
                >
                  {p.nombre}
                </button>
              )}
            </Fragment>
          ))}
        </div>
      </div>

      {barraMostrada ? (
        <PestanaBarra key={barraMostrada.id} detalle={detalle} barra={barraMostrada} alBorrar={() => irA(barras.find((b) => b.id !== barraMostrada.id)?.id ?? fijas[0] ?? '')} />
      ) : !actual ? (
        <Aviso tipo="info">Este evento todavía no tiene barras. Tocá “+1 Barra” para agregar una.</Aviso>
      ) : actual === 'abierta' ? (
        <PestanaBebidaAbierta detalle={detalle} />
      ) : actual === 'costos' ? (
        <PestanaCostos detalle={detalle} />
      ) : actual === 'cajeros' ? (
        <PestanaCajeros detalle={detalle} />
      ) : actual === 'administracion' ? (
        <PestanaAdministracion detalle={detalle} />
      ) : actual === 'caja' ? (
        <PestanaCaja key={detalle.caja?.actualizado_en ?? 'nueva'} detalle={detalle} />
      ) : (
        <PestanaResumen detalle={detalle} />
      )}

      <Ventana abierta={eligiendoEncargados} alCerrar={() => setEligiendoEncargados(false)} titulo="Encargados del evento">
        {eligiendoEncargados && <ElegirEncargados eventoId={evento.id} />}
      </Ventana>
      <Ventana abierta={editando} alCerrar={() => setEditando(false)} titulo="Editar evento">
        {editando && <FormEvento evento={evento} alTerminar={() => setEditando(false)} />}
      </Ventana>
    </div>
  )
}
