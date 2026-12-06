// Prueba de Presupuestos contra el Supabase LOCAL (no se usa en producción).
// Uso: PUBLISHABLE_KEY=... SECRET_KEY=... node scripts/probar-presupuestos.mjs
import { createClient } from '@supabase/supabase-js'
const URL = 'http://127.0.0.1:54321'
const { PUBLISHABLE_KEY, SECRET_KEY } = process.env
const servicio = createClient(URL, SECRET_KEY, { auth: { persistSession: false } })
const ok = (cond, msg) => { console.log((cond ? '✔ ' : '✘ ') + msg); if (!cond) process.exitCode = 1 }
const sufijo = Date.now()

async function entrar(email, nombre) {
  if (nombre) await servicio.auth.admin.createUser({ email, password: 'prueba1234', email_confirm: true, user_metadata: { nombre } })
  const c = createClient(URL, PUBLISHABLE_KEY, { auth: { persistSession: false } })
  const { data, error } = await c.auth.signInWithPassword({ email, password: 'prueba1234' })
  if (error) throw error
  return { c, id: data.user.id }
}

const { c: admin } = await entrar('admin@salon.local')
const local = (await admin.rpc('mi_acceso')).data[0].local_id
const secciones = [{ titulo: 'Comida', texto: 'Pizzas' }, { titulo: 'Bebida', texto: 'Fernet' }]
const r = await admin.from('presupuestos').insert({ local_id: local, cliente: 'Cliente prueba ' + sufijo, fecha: '2027-01-09', personas: 100, secciones, valor_persona: 38000 }).select('*').single()
ok(!r.error && r.data.estado === 'pendiente', 'admin: crea un presupuesto (queda Pendiente)')
ok(JSON.stringify((r.data?.secciones ?? []).map((s) => [s.titulo, s.texto])) === JSON.stringify(secciones.map((s) => [s.titulo, s.texto])), 'guarda las secciones tal cual')
ok(!!(await admin.from('presupuestos').insert({ local_id: local, cliente: ' ' })).error, 'el cliente es obligatorio')
ok(!!(await admin.from('presupuestos').update({ estado: 'otro' }).eq('id', r.data.id)).error, 'solo estados válidos')

const rolNoche = (await servicio.from('roles').select('id').eq('nombre', 'Administrador de la noche').single()).data.id
const { c: noche, id: nocheId } = await entrar(`noche-pres-${sufijo}@salon.local`, 'Noche prueba')
await servicio.from('miembros').insert({ usuario_id: nocheId, local_id: local, rol_id: rolNoche })
ok(((await noche.from('presupuestos').select('id').eq('local_id', local)).data ?? []).length === 0, 'administrador de la noche: NO ve los presupuestos')

// "Crear evento": el presupuesto queda vinculado; si se borra el evento, el presupuesto sigue
const ev = (await admin.from('eventos').insert({ local_id: local, nombre: 'Evento desde presupuesto ' + sufijo, fecha: '2027-01-09', personas: 100 }).select('id').single()).data.id
await admin.from('presupuestos').update({ evento_id: ev, estado: 'aceptado' }).eq('id', r.data.id)
await admin.rpc('mandar_a_papelera', { p_tipo: 'evento', p_id: ev })
const despues = (await admin.from('presupuestos').select('evento_id, estado').eq('id', r.data.id).single()).data
ok(despues && despues.evento_id === null && despues.estado === 'aceptado', 'si se borra el evento, el presupuesto sigue (sin vínculo)')

const p = (await admin.rpc('mandar_a_papelera', { p_tipo: 'presupuesto', p_id: r.data.id })).data
const existe = async () => !!(await admin.from('presupuestos').select('id').eq('id', r.data.id).maybeSingle()).data
ok(!!p && !(await existe()), 'borrar un presupuesto lo manda a la papelera')
ok(!(await admin.rpc('restaurar_de_papelera', { p_id: p })).error && (await existe()), 'restaurarlo lo vuelve a poner')
await admin.rpc('mandar_a_papelera', { p_tipo: 'presupuesto', p_id: r.data.id })
