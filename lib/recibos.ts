'use client'

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { Recibo } from './calculos/recibos'
import { mandarAPapelera } from './papelera'
import { useLocalId } from './sesion'
import { supabase } from './supabase/cliente'

function lanzar<T>(r: { data: T; error: unknown }): T {
  if (r.error) throw r.error
  return r.data
}

/** Todos los recibos del local (los de cada presupuesto se filtran en pantalla; también dan los alias usados). */
export function useRecibos(habilitada = true) {
  const localId = useLocalId()
  return useQuery({
    queryKey: ['recibos', localId],
    enabled: !!localId && habilitada,
    queryFn: async () =>
      (lanzar(await supabase().from('recibos').select('*').eq('local_id', localId).order('fecha').order('numero')) as Recibo[]).map((r) => ({
        ...r,
        numero: Number(r.numero),
        monto: Number(r.monto),
      })),
  })
}

export type DatosRecibo = Omit<Recibo, 'id' | 'numero' | 'creado_en'>

export function useGuardarRecibo() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, datos }: { id?: string; datos: DatosRecibo }) => {
      const sb = supabase()
      if (id) lanzar(await sb.from('recibos').update(datos).eq('id', id).select('id').single())
      else lanzar(await sb.from('recibos').insert(datos).select('id').single())
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['recibos'] }),
  })
}

export function useBorrarRecibo() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => mandarAPapelera('recibo', id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['recibos'] })
      qc.invalidateQueries({ queryKey: ['papelera'] })
    },
  })
}
