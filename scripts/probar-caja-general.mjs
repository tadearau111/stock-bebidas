// Prueba de la Caja (menú principal) contra el Supabase LOCAL (no se usa en producción).
// Uso: PUBLISHABLE_KEY=... SECRET_KEY=... node scripts/probar-caja-general.mjs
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
const cajaFuerte = async () => JSON.stringify([(await admin.rpc('caja_fuerte_eventos', { p_local: local })).data, (await admin.from('caja_fuerte_movimientos').select('id, monto').eq('local_id', local)).data])
const antes = await cajaFuerte()

const r = await admin.from('caja_general').insert({ local_id: local, fecha: '2026-11-10', tipo: 'egreso', concepto: 'EPE ' + sufijo, monto: 85000 }).select('*').single()
ok(!r.error, 'admin: carga un egreso a mano (EPE)')
ok(!!(await admin.from('caja_general').insert({ local_id: local, fecha: '2026-11-10', tipo: 'egreso', concepto: 'X', monto: 0 })).error, 'no se puede cargar $ 0')
ok(!!(await admin.from('caja_general').insert({ local_id: local, fecha: '2026-11-10', tipo: 'egreso', concepto: 'X', monto: 5, forma_pago: 'cheque' })).error, 'forma de pago: solo efectivo, posnet o transferencia (u opcional)')
ok((await cajaFuerte()) === antes, 'NO toca la caja fuerte')

const rolNoche = (await servicio.from('roles').select('id').eq('nombre', 'Administrador de la noche').single()).data.id
const { c: noche, id: nocheId } = await entrar(`noche-caja-${sufijo}@salon.local`, 'Noche prueba')
await servicio.from('miembros').insert({ usuario_id: nocheId, local_id: local, rol_id: rolNoche })
ok(((await noche.from('caja_general').select('id').eq('local_id', local)).data ?? []).length === 0, 'administrador de la noche: NO ve la Caja')
ok(!!(await noche.from('caja_general').insert({ local_id: local, fecha: '2026-11-10', tipo: 'egreso', concepto: 'X', monto: 5 })).error, 'administrador de la noche: NO puede cargar')

const p = (await admin.rpc('mandar_a_papelera', { p_tipo: 'caja_general', p_id: r.data.id })).data
const existe = async () => !!(await admin.from('caja_general').select('id').eq('id', r.data.id).maybeSingle()).data
ok(!!p && !(await existe()), 'borrar lo manda a la papelera')
ok(!(await admin.rpc('restaurar_de_papelera', { p_id: p })).error && (await existe()), 'restaurarlo lo vuelve a poner')
await admin.rpc('mandar_a_papelera', { p_tipo: 'caja_general', p_id: r.data.id })
ok((await cajaFuerte()) === antes, 'al final, la caja fuerte sigue exactamente igual')
