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

// ---- Recibos
{
  const pr = (await admin.from('presupuestos').insert({ local_id: local, cliente: 'Recibos prueba ' + sufijo, fecha: '2027-03-27', personas: 120 }).select('id').single()).data.id
  const r1 = await admin.from('recibos').insert({ presupuesto_id: pr, fecha: '2026-12-07', monto: 500000, forma_pago: 'transferencia', alias: 'hub.elhall', concepto: 'Seña' }).select('*').single()
  ok(!r1.error && r1.data.local_id === local, 'recibo: se guarda (toma el local del presupuesto)')
  const r2 = (await admin.from('recibos').insert({ presupuesto_id: pr, fecha: '2026-12-20', monto: 300000, forma_pago: 'efectivo' }).select('*').single()).data
  ok(Number(r2.numero) === Number(r1.data.numero) + 1, 'recibo: el número sigue solo (Nº correlativo)')
  ok(!!(await admin.from('recibos').insert({ presupuesto_id: pr, monto: 5, forma_pago: 'cheque' })).error, 'recibo: solo efectivo o transferencia')
  ok(!!(await admin.from('recibos').insert({ presupuesto_id: pr, monto: 0, forma_pago: 'efectivo' })).error, 'recibo: no se puede de $ 0')
  ok(((await noche.from('recibos').select('id').eq('presupuesto_id', pr)).data ?? []).length === 0, 'administrador de la noche: NO ve los recibos')
  const cuantos = async () => ((await admin.from('recibos').select('id').eq('presupuesto_id', pr)).data ?? []).length
  const p1 = (await admin.rpc('mandar_a_papelera', { p_tipo: 'recibo', p_id: r2.id })).data
  ok((await cuantos()) === 1, 'borrar un recibo lo manda a la papelera')
  ok(!(await admin.rpc('restaurar_de_papelera', { p_id: p1 })).error && (await cuantos()) === 2, 'restaurarlo lo vuelve a poner')
  ok(Number((await admin.from('recibos').select('numero').eq('id', r2.id).single()).data?.numero) === Number(r2.numero), 'y conserva su número')
  const p2 = (await admin.rpc('mandar_a_papelera', { p_tipo: 'presupuesto', p_id: pr })).data
  ok((await cuantos()) === 0, 'borrar el presupuesto se lleva sus recibos')
  ok(!(await admin.rpc('restaurar_de_papelera', { p_id: p2 })).error && (await cuantos()) === 2, 'restaurar el presupuesto vuelve con sus recibos')
  await admin.rpc('mandar_a_papelera', { p_tipo: 'presupuesto', p_id: pr })
}
