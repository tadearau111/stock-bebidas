'use client'

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { Presupuesto } from './calculos/presupuestos'
import { mandarAPapelera } from './papelera'
import { useLocalId } from './sesion'
import { supabase } from './supabase/cliente'

function lanzar<T>(r: { data: T; error: unknown }): T {
  if (r.error) throw r.error
  return r.data
}

const normalizar = (p: Presupuesto): Presupuesto => ({
  ...p,
  valor_persona: p.valor_persona == null ? null : Number(p.valor_persona),
  valor_ninos: p.valor_ninos == null ? null : Number(p.valor_ninos),
  secciones: Array.isArray(p.secciones) ? p.secciones : [],
})

export function usePresupuestos(habilitada = true) {
  const localId = useLocalId()
  return useQuery({
    queryKey: ['presupuestos', localId],
    enabled: !!localId && habilitada,
    queryFn: async () =>
      (lanzar(await supabase().from('presupuestos').select('*').eq('local_id', localId).order('creado_en', { ascending: false })) as Presupuesto[]).map(normalizar),
  })
}

export type DatosPresupuesto = Omit<Presupuesto, 'id' | 'creado_en' | 'actualizado_en'>

/** Guarda (crea o actualiza) y devuelve el id. */
export function useGuardarPresupuesto() {
  const localId = useLocalId()
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, datos }: { id?: string; datos: Partial<DatosPresupuesto> }) => {
      const sb = supabase()
      if (id) {
        lanzar(await sb.from('presupuestos').update(datos).eq('id', id).select('id').single())
        return id
      }
      return (lanzar(await sb.from('presupuestos').insert({ ...datos, local_id: localId }).select('id').single()) as { id: string }).id
    },
    // Espera a tener la lista actualizada (así al abrir uno recién creado ya está)
    onSuccess: () => qc.invalidateQueries({ queryKey: ['presupuestos'] }),
  })
}

export function useBorrarPresupuesto() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => mandarAPapelera('presupuesto', id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['presupuestos'] })
      qc.invalidateQueries({ queryKey: ['papelera'] })
    },
  })
}
