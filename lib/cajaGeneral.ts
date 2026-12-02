'use client'

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { EventoCaja, ManualCaja, PagoCaja } from './calculos/cajaGeneral'
import { mandarAPapelera } from './papelera'
import { useLocalId } from './sesion'
import { supabase } from './supabase/cliente'

function lanzar<T>(r: { data: T; error: unknown }): T {
  if (r.error) throw r.error
  return r.data
}

/** Fecha y hora (ISO) → día AAAA-MM-DD en hora local. */
function diaLocal(iso: string) {
  const d = new Date(iso)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** Todo lo que arma la Caja: eventos con su Admin. final evento, pagos de Tareas semana y lo cargado a mano. Solo lee. */
export function useCajaGeneral(habilitada = true) {
  const localId = useLocalId()
  return useQuery({
    queryKey: ['caja-general', localId],
    enabled: !!localId && habilitada,
    queryFn: async () => {
      const sb = supabase()
      const [ev, adm, rep, pag, man] = await Promise.all([
        sb.from('eventos').select('id, nombre, fecha').eq('local_id', localId),
        sb.from('evento_administracion').select('evento_id, tipo, monto').eq('local_id', localId),
        sb.from('evento_reparto').select('evento_id, porcentaje, otra_parte').eq('local_id', localId),
        sb.from('caja_fuerte_movimientos').select('fecha, persona, monto').eq('local_id', localId).eq('tipo', 'pago'),
        sb.from('caja_general').select('*').eq('local_id', localId).order('fecha'),
      ])
      const filas = lanzar(adm) as { evento_id: string; tipo: 'ingreso' | 'egreso'; monto: number }[]
      const repartos = new Map((lanzar(rep) as { evento_id: string; porcentaje: number; otra_parte: string | null }[]).map((r) => [r.evento_id, r]))
      const eventos: EventoCaja[] = (lanzar(ev) as { id: string; nombre: string; fecha: string }[]).map((e) => {
        const propias = filas.filter((f) => f.evento_id === e.id)
        const suma = (t: string) => propias.filter((f) => f.tipo === t).reduce((s, f) => s + Number(f.monto), 0)
        const r = repartos.get(e.id)
        return { ...e, ventas: suma('ingreso'), costos: suma('egreso'), reparto: r ? { porcentaje: Number(r.porcentaje), otra_parte: r.otra_parte } : null }
      })
      const pagos: PagoCaja[] = (lanzar(pag) as { fecha: string; persona: string | null; monto: number }[]).map((p) => ({
        fecha: diaLocal(p.fecha),
        persona: p.persona,
        monto: Number(p.monto),
      }))
      const manuales = (lanzar(man) as ManualCaja[]).map((m) => ({ ...m, monto: Number(m.monto) }))
      return { eventos, pagos, manuales }
    },
  })
}

export function useGuardarCajaGeneral() {
  const localId = useLocalId()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, ...datos }: Omit<ManualCaja, 'id'> & { id?: string }) => {
      const sb = supabase()
      if (id) lanzar(await sb.from('caja_general').update(datos).eq('id', id).select('id').single())
      else lanzar(await sb.from('caja_general').insert({ ...datos, local_id: localId }).select('id').single())
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['caja-general'] }),
  })
}

export function useBorrarCajaGeneral() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => mandarAPapelera('caja_general', id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['caja-general'] })
      qc.invalidateQueries({ queryKey: ['papelera'] })
    },
  })
}
