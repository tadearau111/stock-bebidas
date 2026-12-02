// Prueba de la Administración del evento contra el Supabase LOCAL (no se usa en producción).
// Uso: PUBLISHABLE_KEY=... SECRET_KEY=... node scripts/probar-administracion.mjs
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
const cajaFuerte = async () => JSON.stringify((await admin.rpc('caja_fuerte_eventos', { p_local: local })).data)
const antes = await cajaFuerte()

const ev = (await admin.from('eventos').insert({ local_id: local, nombre: 'Prueba administración ' + sufijo, fecha: '2026-11-20', personas: 10 }).select('id').single()).data.id
const r1 = await admin.from('evento_administracion').insert({ evento_id: ev, tipo: 'egreso', concepto: 'Seguridad', cantidad: 2, precio: 57000, forma_pago: 'efectivo' }).select('*').single()
ok(!r1.error && r1.data.local_id === local, 'admin: carga un costo (toma el local del evento)')
ok(Number(r1.data?.monto) === 114000, 'total = cantidad x precio (2 x 57.000 = 114.000)')
const r0 = (await admin.from('evento_administracion').insert({ evento_id: ev, tipo: 'egreso', concepto: 'Costo posnet', cantidad: 0.04, precio: 1544000, forma_pago: 'posnet', monto: 1 }).select('monto').single()).data
ok(Number(r0?.monto) === 61760, 'porcentaje: 0,04 x 1.544.000 = 61.760 (aunque se mande otro total)')
await admin.from('evento_administracion').delete().eq('evento_id', ev).eq('concepto', 'Costo posnet')
ok(!!(await admin.from('evento_administracion').insert({ evento_id: ev, tipo: 'egreso', concepto: 'X', precio: 5, forma_pago: 'cheque' })).error, 'solo efectivo, posnet o transferencia')
const sinForma = await admin.from('evento_administracion').insert({ evento_id: ev, tipo: 'egreso', concepto: 'Técnica', precio: 350000 }).select('forma_pago, monto').single()
ok(!sinForma.error && sinForma.data.forma_pago === null && Number(sinForma.data.monto) === 350000, 'la forma de pago es opcional (queda solo el total)')
await admin.from('evento_administracion').delete().eq('evento_id', ev).eq('concepto', 'Técnica')
ok(!!(await admin.from('evento_administracion').insert({ evento_id: ev, tipo: 'egreso', concepto: 'X', precio: 0, forma_pago: 'efectivo' })).error, 'no se puede cargar $ 0')
await admin.from('evento_administracion').insert({ evento_id: ev, tipo: 'ingreso', concepto: 'Alquiler', precio: 350000, forma_pago: 'transferencia' })
ok((await cajaFuerte()) === antes, 'NO toca la caja fuerte')
ok(!(await admin.from('evento_caja').select('evento_id').eq('evento_id', ev).maybeSingle()).data, 'NO crea ni toca la caja del evento')

// Administrador de la noche asignado: no ve ni carga
const rolNoche = (await servicio.from('roles').select('id').eq('nombre', 'Administrador de la noche').single()).data.id
const { c: noche, id: nocheId } = await entrar(`noche-adm-${sufijo}@salon.local`, 'Noche prueba')
await servicio.from('miembros').insert({ usuario_id: nocheId, local_id: local, rol_id: rolNoche })
await admin.from('evento_asignaciones').insert({ evento_id: ev, usuario_id: nocheId, local_id: local })
ok(((await noche.from('evento_administracion').select('id').eq('evento_id', ev)).data ?? []).length === 0, 'administrador de la noche: NO ve la administración')
ok(!!(await noche.from('evento_administracion').insert({ evento_id: ev, tipo: 'egreso', concepto: 'X', precio: 5, forma_pago: 'efectivo' })).error, 'administrador de la noche: NO puede cargar')
ok(!!(await noche.rpc('mandar_a_papelera', { p_tipo: 'administracion', p_id: r1.data.id })).error, 'administrador de la noche: NO puede borrar')

// Reparto del resultado
ok(!(await admin.from('evento_reparto').upsert({ evento_id: ev, porcentaje: 50, otra_parte: 'Detroit' }, { onConflict: 'evento_id' })).error, 'admin: guarda el reparto (50%)')
ok(!!(await admin.from('evento_reparto').upsert({ evento_id: ev, porcentaje: 150 }, { onConflict: 'evento_id' })).error, 'el porcentaje no puede pasar de 100')
ok(((await noche.from('evento_reparto').select('evento_id').eq('evento_id', ev)).data ?? []).length === 0, 'administrador de la noche: NO ve el reparto')
ok((await cajaFuerte()) === antes, 'el reparto NO toca la caja fuerte')
const repartoDe = async () => (await admin.from('evento_reparto').select('porcentaje, otra_parte').eq('evento_id', ev).maybeSingle()).data

// Papelera
const cuantos = async () => ((await admin.from('evento_administracion').select('id').eq('evento_id', ev)).data ?? []).length
const p1 = (await admin.rpc('mandar_a_papelera', { p_tipo: 'administracion', p_id: r1.data.id })).data
ok((await cuantos()) === 1, 'borrar un movimiento lo manda a la papelera')
ok(!(await admin.rpc('restaurar_de_papelera', { p_id: p1 })).error && (await cuantos()) === 2, 'restaurarlo lo vuelve a poner')
const p2 = (await admin.rpc('mandar_a_papelera', { p_tipo: 'evento', p_id: ev })).data
ok(!(await admin.rpc('restaurar_de_papelera', { p_id: p2 })).error && (await cuantos()) === 2, 'borrar y restaurar el evento conserva la administración')
ok(Number((await repartoDe())?.porcentaje) === 50 && (await repartoDe())?.otra_parte === 'Detroit', 'y también conserva el reparto')
await admin.rpc('mandar_a_papelera', { p_tipo: 'evento', p_id: ev })
