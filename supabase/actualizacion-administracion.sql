-- ACTUALIZACIÓN: pestaña Administración de cada evento (ingresos y egresos). Pegalo en Supabase → SQL Editor → Run (una sola vez). Antes tienen que estar corridas actualizacion-roles-deposito.sql y actualizacion-cajeros.sql.

-- =====================================================================
-- Administración del evento
--
-- Resumen de ingresos y egresos del evento. Además de lo que la app ya
-- calcula (ventas, gastos de la noche, costo de bebida), se cargan a mano
-- otros ingresos y egresos (alquiler, seguridad, gastos extra…) con su
-- forma de pago: efectivo o transferencia.
--
-- ES SOLO UN RESUMEN: no toca la caja fuerte, la caja del evento ni el stock.
-- Solo lo ve quien tiene el permiso nuevo "eventos.administracion".
-- =====================================================================

insert into public.permisos (codigo, grupo, orden, descripcion) values
  ('eventos.administracion', 'Eventos', 63, 'Ver y cargar la administración de los eventos (ingresos, egresos y resultado)')
on conflict (codigo) do nothing;
-- (el Administrador lo recibe solo; a otros roles se les puede dar desde Usuarios → Roles)

create table public.evento_administracion (
  id         uuid primary key default gen_random_uuid(),
  evento_id  uuid not null references public.eventos(id) on delete cascade,
  local_id   uuid not null references public.locales(id),
  tipo       text not null check (tipo in ('ingreso', 'egreso')),
  concepto   text not null check (length(trim(concepto)) > 0),   -- ej: Alquiler, Seguridad
  detalle    text,
  monto      numeric(14, 2) not null check (monto > 0),
  forma_pago text not null check (forma_pago in ('efectivo', 'transferencia')),
  hora       timestamptz not null default now(),
  creado_por uuid references public.perfiles(id) default auth.uid(),
  creado_en  timestamptz not null default now()
);
create index evento_administracion_evento on public.evento_administracion (evento_id);

create trigger completar before insert or update of evento_id on public.evento_administracion
  for each row execute function public.completar_desde_evento();

alter table public.evento_administracion enable row level security;
create policy "ver" on public.evento_administracion for select to authenticated
  using (public.puede_ver_evento(evento_id) and public.tiene_permiso(local_id, 'eventos.administracion'));
create policy "cargar" on public.evento_administracion for all to authenticated
  using (public.puede_editar_evento(evento_id) and public.tiene_permiso(local_id, 'eventos.administracion'))
  with check (public.puede_editar_evento(evento_id) and public.tiene_permiso(local_id, 'eventos.administracion'));

create trigger auditar after insert or update or delete on public.evento_administracion
  for each row execute function public.registrar_auditoria();

-- La papelera reconoce estos movimientos (y los guarda al borrar un evento)
create or replace function public.mandar_a_papelera(p_tipo text, p_id uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_local   uuid;
  v_evento  uuid;
  v_titulo  text;
  v_detalle text;
  v_datos   jsonb;
  v_ok      boolean := false;
  v_borrados int;
  v_nuevo   uuid;
  v_tabla   text;
  v_ev_nombre text;
  r         record;
  cond_ev   text;
begin
  case p_tipo
  when 'evento' then
    select * into r from eventos where id = p_id;
    if not found then raise exception 'Ya no existe.' using errcode = 'P0001'; end if;
    v_local := r.local_id; v_evento := r.id;
    v_ok := tiene_permiso(v_local, 'eventos.gestionar');
    v_titulo := r.nombre;
    v_detalle := 'Evento del ' || to_char(r.fecha, 'DD/MM/YYYY') || ' con todo lo cargado';
    cond_ev := format('evento_id = %L', p_id);
    v_datos := jsonb_build_array(
      _papelera_parte('eventos', format('id = %L', p_id)),
      _papelera_parte('evento_asignaciones', cond_ev),
      _papelera_parte('barras', cond_ev),
      _papelera_parte('barra_articulos', cond_ev),
      _papelera_parte('reposiciones', cond_ev),
      _papelera_parte('retiros', cond_ev),
      _papelera_parte('bebida_abierta', cond_ev),
      _papelera_parte('evento_caja', cond_ev),
      _papelera_parte('evento_gastos', cond_ev),
      _papelera_parte('evento_cajeros', cond_ev),
      _papelera_parte('cajero_retiros', cond_ev),
      _papelera_parte('evento_administracion', cond_ev)
    );
    v_tabla := 'eventos';

  when 'barra' then
    select b.*, e.nombre as evento_nombre into r from barras b join eventos e on e.id = b.evento_id where b.id = p_id;
    if not found then raise exception 'Ya no existe.' using errcode = 'P0001'; end if;
    v_local := r.local_id; v_evento := r.evento_id;
    v_ok := tiene_permiso(v_local, 'eventos.gestionar');
    v_titulo := r.nombre;
    v_detalle := 'Barra con sus artículos, reposiciones y retiros';
    v_datos := jsonb_build_array(
      _papelera_parte('barras', format('id = %L', p_id)),
      _papelera_parte('barra_articulos', format('barra_id = %L', p_id)),
      _papelera_parte('reposiciones', format('barra_articulo_id in (select id from barra_articulos where barra_id = %L)', p_id)),
      _papelera_parte('retiros', format('barra_id = %L', p_id))
    );
    v_tabla := 'barras';

  when 'linea' then
    select ba.*, a.nombre as articulo, b.nombre as barra into r
      from barra_articulos ba join articulos a on a.id = ba.articulo_id join barras b on b.id = ba.barra_id where ba.id = p_id;
    if not found then raise exception 'Ya no existe.' using errcode = 'P0001'; end if;
    v_local := r.local_id; v_evento := r.evento_id;
    v_ok := puede_editar_evento(v_evento);
    v_titulo := r.articulo || ' (' || r.barra || ')';
    v_detalle := 'Artículo de barra: inicial ' || r.stock_inicial || coalesce(', final ' || r.stock_final, '');
    v_datos := jsonb_build_array(
      _papelera_parte('barra_articulos', format('id = %L', p_id)),
      _papelera_parte('reposiciones', format('barra_articulo_id = %L', p_id))
    );
    v_tabla := 'barra_articulos';

  when 'reposicion' then
    select rp.*, a.nombre as articulo into r from reposiciones rp join articulos a on a.id = rp.articulo_id where rp.id = p_id;
    if not found then raise exception 'Ya no existe.' using errcode = 'P0001'; end if;
    v_local := r.local_id; v_evento := r.evento_id;
    v_ok := puede_editar_evento(v_evento);
    v_titulo := 'Reposición de ' || r.cantidad || ' ' || r.articulo;
    v_datos := jsonb_build_array(_papelera_parte('reposiciones', format('id = %L', p_id)));
    v_tabla := 'reposiciones';

  when 'retiro' then
    select rt.*, coalesce(a.nombre, t.nombre) as que into r
      from retiros rt left join articulos a on a.id = rt.articulo_id left join tragos t on t.id = rt.trago_id where rt.id = p_id;
    if not found then raise exception 'Ya no existe.' using errcode = 'P0001'; end if;
    v_local := r.local_id; v_evento := r.evento_id;
    v_ok := puede_editar_evento(v_evento);
    v_titulo := (case r.tipo when 'personal' then 'Retiro de personal: ' else 'Cortesía: ' end) || r.cantidad || ' ' || r.que;
    v_detalle := 'Retiró: ' || r.retirado_por;
    v_datos := jsonb_build_array(_papelera_parte('retiros', format('id = %L', p_id)));
    v_tabla := 'retiros';

  when 'bebida_abierta' then
    select ba.*, a.nombre as articulo into r from bebida_abierta ba join articulos a on a.id = ba.articulo_id where ba.id = p_id;
    if not found then raise exception 'Ya no existe.' using errcode = 'P0001'; end if;
    v_local := r.local_id; v_evento := r.evento_id;
    v_ok := puede_editar_evento(v_evento) and tiene_permiso(v_local, 'eventos.resumen');
    v_titulo := 'Bebida abierta: ' || (case r.cuartos when 1 then '¼' when 2 then '½' when 3 then '¾' else 'entera' end) || ' de ' || r.articulo;
    v_datos := jsonb_build_array(_papelera_parte('bebida_abierta', format('id = %L', p_id)));
    v_tabla := 'bebida_abierta';

  when 'gasto' then
    select * into r from evento_gastos where id = p_id;
    if not found then raise exception 'Ya no existe.' using errcode = 'P0001'; end if;
    v_local := r.local_id; v_evento := r.evento_id;
    v_ok := puede_editar_evento(v_evento) and tiene_permiso(v_local, 'eventos.caja');
    v_titulo := 'Gasto: ' || r.detalle;
    v_detalle := '$ ' || to_char(r.monto, 'FM999G999G990D00');
    v_datos := jsonb_build_array(_papelera_parte('evento_gastos', format('id = %L', p_id)));
    v_tabla := 'evento_gastos';

  when 'cajero' then
    select * into r from evento_cajeros where id = p_id;
    if not found then raise exception 'Ya no existe.' using errcode = 'P0001'; end if;
    v_local := r.local_id; v_evento := r.evento_id;
    v_ok := puede_editar_evento(v_evento) and tiene_permiso(v_local, 'eventos.caja');
    v_titulo := 'Cajero: ' || r.nombre;
    v_detalle := 'Con sus retiros de la noche';
    v_datos := jsonb_build_array(
      _papelera_parte('evento_cajeros', format('id = %L', p_id)),
      _papelera_parte('cajero_retiros', format('cajero_id = %L', p_id))
    );
    v_tabla := 'evento_cajeros';

  when 'retiro_cajero' then
    select cr.*, c.nombre as cajero into r from cajero_retiros cr join evento_cajeros c on c.id = cr.cajero_id where cr.id = p_id;
    if not found then raise exception 'Ya no existe.' using errcode = 'P0001'; end if;
    v_local := r.local_id; v_evento := r.evento_id;
    v_ok := puede_editar_evento(v_evento) and tiene_permiso(v_local, 'eventos.caja');
    v_titulo := 'Retiro a cajero ' || r.cajero || ': $ ' || to_char(r.monto, 'FM999G999G990D00');
    v_detalle := 'Hora ' || to_char(r.hora at time zone 'America/Argentina/Buenos_Aires', 'HH24:MI') || coalesce(' · ' || r.notas, '');
    v_datos := jsonb_build_array(_papelera_parte('cajero_retiros', format('id = %L', p_id)));
    v_tabla := 'cajero_retiros';

  when 'administracion' then
    select * into r from evento_administracion where id = p_id;
    if not found then raise exception 'Ya no existe.' using errcode = 'P0001'; end if;
    v_local := r.local_id; v_evento := r.evento_id;
    v_ok := puede_editar_evento(v_evento) and tiene_permiso(v_local, 'eventos.administracion');
    v_titulo := (case r.tipo when 'ingreso' then 'Ingreso: ' else 'Egreso: ' end) || r.concepto || ' $ ' || to_char(r.monto, 'FM999G999G990D00');
    v_detalle := 'Administración del evento' || coalesce(' · ' || r.detalle, '') || ' · ' || r.forma_pago;
    v_datos := jsonb_build_array(_papelera_parte('evento_administracion', format('id = %L', p_id)));
    v_tabla := 'evento_administracion';

  when 'movimiento' then
    select m.*, a.nombre as articulo into r from movimientos m join articulos a on a.id = m.articulo_id where m.id = p_id;
    if not found then raise exception 'Ya no existe.' using errcode = 'P0001'; end if;
    v_local := r.local_id;
    v_ok := tiene_permiso(v_local, 'deposito.ajustar');
    v_titulo := (case r.tipo when 'ingreso' then 'Ingreso: ' else 'Ajuste: ' end) || r.cantidad || ' ' || r.articulo;
    v_detalle := 'Del ' || to_char(r.fecha at time zone 'America/Argentina/Buenos_Aires', 'DD/MM/YYYY HH24:MI') || coalesce(' · ' || r.motivo, '');
    v_datos := jsonb_build_array(_papelera_parte('movimientos', format('id = %L', p_id)));
    v_tabla := 'movimientos';

  when 'nota' then
    select * into r from notas_info where id = p_id;
    if not found then raise exception 'Ya no existe.' using errcode = 'P0001'; end if;
    v_local := r.local_id;
    v_ok := tiene_permiso(v_local, 'info.editar');
    v_titulo := 'Nota de Info: ' || r.titulo;
    v_detalle := 'Del ' || to_char(r.fecha, 'DD/MM/YYYY');
    v_datos := jsonb_build_array(_papelera_parte('notas_info', format('id = %L', p_id)));
    v_tabla := 'notas_info';

  when 'articulo' then
    select * into r from articulos where id = p_id;
    if not found then raise exception 'Ya no existe.' using errcode = 'P0001'; end if;
    v_local := r.local_id;
    v_ok := tiene_permiso(v_local, 'articulos.editar');
    v_titulo := 'Artículo: ' || r.nombre;
    v_datos := jsonb_build_array(_papelera_parte('articulos', format('id = %L', p_id)));
    v_tabla := 'articulos';

  when 'caja_fuerte' then
    select * into r from caja_fuerte_movimientos where id = p_id;
    if not found then raise exception 'Ya no existe.' using errcode = 'P0001'; end if;
    v_local := r.local_id;
    v_ok := tiene_permiso(v_local, 'caja_fuerte.gestionar');
    v_titulo := (case r.tipo when 'retiro' then 'Retiro de caja fuerte: ' when 'pago' then 'Pago de tareas: ' else 'Ingreso a caja fuerte: ' end)
                || '$ ' || to_char(r.monto, 'FM999G999G990D00');
    v_detalle := case when r.tipo = 'pago' then r.persona || ' · ' || r.detalle else r.detalle end;
    v_datos := jsonb_build_array(_papelera_parte('caja_fuerte_movimientos', format('id = %L', p_id)));
    v_tabla := 'caja_fuerte_movimientos';

  else
    raise exception 'Tipo desconocido: %', p_tipo;
  end case;

  if not v_ok then
    raise exception 'No tenés permiso para borrar esto.' using errcode = '42501';
  end if;

  select nombre into v_ev_nombre from eventos where id = v_evento;

  -- Se borra (los hijos se van en cascada; ya están copiados en v_datos)
  execute format('delete from public.%I where id = $1', v_tabla) using p_id;
  get diagnostics v_borrados = row_count;
  if v_borrados = 0 then
    raise exception 'No se pudo borrar.' using errcode = 'P0001';
  end if;

  insert into papelera (local_id, tipo, registro_id, titulo, detalle, evento_id, evento_nombre, datos, borrado_por)
  values (v_local, p_tipo, p_id, v_titulo, v_detalle, v_evento, v_ev_nombre, v_datos, auth.uid())
  returning id into v_nuevo;
  return v_nuevo;
end $$;






revoke all on all tables in schema public from anon;
revoke execute on all functions in schema public from anon;
