-- ACTUALIZACIÓN: sección PRESUPUESTOS. Pegalo en Supabase → SQL Editor → Run (una sola vez). Antes tiene que estar corrida actualizacion-caja-general.sql.

-- =====================================================================
-- PRESUPUESTOS (sección del menú principal)
--
-- Para armar los presupuestos que se mandan cuando consultan por una
-- fecha: cliente, fecha, personas, horario, secciones de texto libre
-- (Comida, Trasnoche, Bebida, Incluye…) y valor por persona. Con
-- "Crear evento" se pasa a Eventos cuando lo aceptan.
-- No toca nada más. Solo lo ve quien tiene "presupuestos.gestionar".
-- =====================================================================

insert into public.permisos (codigo, grupo, orden, descripcion) values
  ('presupuestos.gestionar', 'Eventos', 64, 'Ver, armar y enviar presupuestos')
on conflict (codigo) do nothing;
-- (el Administrador lo recibe solo)

create table public.presupuestos (
  id            uuid primary key default gen_random_uuid(),
  local_id      uuid not null references public.locales(id),
  lugar         text,                                             -- ej: HUB - El Hall
  cliente       text not null check (length(trim(cliente)) > 0),
  contacto      text,                                             -- teléfono o email
  tipo_evento   text,
  fecha         date,                                             -- puede no tener fecha todavía
  personas      integer check (personas is null or personas > 0),
  hora_desde    text,                                             -- ej: 21
  hora_hasta    text,                                             -- ej: 05
  secciones     jsonb not null default '[]',                      -- [{ titulo, texto }]
  valor_persona numeric(14, 2) check (valor_persona is null or valor_persona >= 0),
  notas         text,                                             -- internas: no se mandan
  estado        text not null default 'pendiente' check (estado in ('pendiente', 'enviado', 'aceptado', 'rechazado')),
  evento_id     uuid references public.eventos(id) on delete set null,
  creado_por    uuid references public.perfiles(id) default auth.uid(),
  creado_en     timestamptz not null default now(),
  actualizado_por uuid references public.perfiles(id) default auth.uid(),
  actualizado_en  timestamptz not null default now()
);
create index presupuestos_local on public.presupuestos (local_id, creado_en desc);

create trigger tocar before update on public.presupuestos
  for each row execute function public.caja_tocar();

alter table public.presupuestos enable row level security;
create policy "ver" on public.presupuestos for select to authenticated
  using (public.tiene_permiso(local_id, 'presupuestos.gestionar'));
create policy "cargar" on public.presupuestos for all to authenticated
  using (public.tiene_permiso(local_id, 'presupuestos.gestionar'))
  with check (public.tiene_permiso(local_id, 'presupuestos.gestionar'));

create trigger auditar after insert or update or delete on public.presupuestos
  for each row execute function public.registrar_auditoria();

-- La papelera reconoce los presupuestos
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
      _papelera_parte('evento_administracion', cond_ev),
      _papelera_parte('evento_reparto', cond_ev)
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
    v_detalle := 'Admin. final evento' || coalesce(' · ' || r.detalle, '') || coalesce(' · ' || r.forma_pago, '');
    v_datos := jsonb_build_array(_papelera_parte('evento_administracion', format('id = %L', p_id)));
    v_tabla := 'evento_administracion';

  when 'caja_general' then
    select * into r from caja_general where id = p_id;
    if not found then raise exception 'Ya no existe.' using errcode = 'P0001'; end if;
    v_local := r.local_id;
    v_ok := tiene_permiso(v_local, 'caja.general');
    v_titulo := (case r.tipo when 'ingreso' then 'Caja · ingreso: ' else 'Caja · egreso: ' end) || r.concepto || ' $ ' || to_char(r.monto, 'FM999G999G990D00');
    v_detalle := 'Del ' || to_char(r.fecha, 'DD/MM/YYYY') || coalesce(' · ' || r.detalle, '');
    v_datos := jsonb_build_array(_papelera_parte('caja_general', format('id = %L', p_id)));
    v_tabla := 'caja_general';

  when 'presupuesto' then
    select * into r from presupuestos where id = p_id;
    if not found then raise exception 'Ya no existe.' using errcode = 'P0001'; end if;
    v_local := r.local_id;
    v_ok := tiene_permiso(v_local, 'presupuestos.gestionar');
    v_titulo := 'Presupuesto: ' || r.cliente;
    v_detalle := coalesce('Para el ' || to_char(r.fecha, 'DD/MM/YYYY'), 'Sin fecha') || coalesce(' · ' || r.personas || ' personas', '');
    v_datos := jsonb_build_array(_papelera_parte('presupuestos', format('id = %L', p_id)));
    v_tabla := 'presupuestos';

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
