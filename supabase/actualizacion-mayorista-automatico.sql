-- ACTUALIZACIÓN: precio mayorista automático (costo + %). Pegalo en Supabase → SQL Editor → Run (una sola vez). Antes tiene que estar corrida actualizacion-precios.sql.

-- =====================================================================
-- Precio mayorista automático: precio de costo + un porcentaje
--
-- · Cada local tiene un porcentaje (ej: 40 → mayorista = costo + 40%).
-- · Cada artículo elige: mayorista AUTOMÁTICO (se calcula solo con ese
--   porcentaje) o MANUAL (se carga a mano, como hasta ahora).
-- · Si cambia el costo o el porcentaje, los automáticos se recalculan solos.
-- · NO SE PIERDE NADA: todos los artículos que ya existen quedan en MANUAL
--   con el precio que tenían. Solo pasan a automático si se elige.
-- =====================================================================

alter table public.locales add column porcentaje_mayorista numeric(6, 2)
  check (porcentaje_mayorista is null or porcentaje_mayorista >= 0);

alter table public.articulos add column mayorista_automatico boolean not null default false;

-- El porcentaje es un dato de precios: solo lo ve quien tiene "precios.ver"
revoke select on public.locales from authenticated;
grant select (id, nombre, activo, creado_en) on public.locales to authenticated;
-- La nueva columna del artículo se puede leer (no es un precio)
grant select (mayorista_automatico) on public.articulos to authenticated;

/** Mayorista = costo + porcentaje, redondeado a centavos (vacío si no hay costo o no hay porcentaje). */
create function public.calcular_mayorista(p_costo numeric, p_porcentaje numeric) returns numeric
language sql immutable as $$
  select case when p_costo is null or p_porcentaje is null then null
              else round(p_costo * (1 + p_porcentaje / 100), 2) end
$$;

-- Al guardar un artículo automático, el mayorista se calcula (no se toma lo que venga)
create function public.articulo_mayorista_automatico() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_pct numeric;
begin
  if new.mayorista_automatico then
    select porcentaje_mayorista into v_pct from locales where id = new.local_id;
    if v_pct is not null then
      new.precio_mayorista := calcular_mayorista(new.precio_costo, v_pct);
    end if;
  end if;
  return new;
end $$;

create trigger mayorista_automatico before insert or update on public.articulos
  for each row execute function public.articulo_mayorista_automatico();

-- Porcentaje del local (solo con permiso para ver precios)
create function public.porcentaje_mayorista(p_local uuid) returns numeric
language sql stable security definer set search_path = public as $$
  select l.porcentaje_mayorista from locales l
   where l.id = p_local and tiene_permiso(p_local, 'precios.ver')
$$;

/**
 * Guarda el porcentaje del local y recalcula los artículos automáticos.
 * p_aplicar_a_todos = true: además pasa TODOS los artículos a automático
 * (el precio mayorista anterior queda en el Historial).
 */
create function public.configurar_mayorista(p_local uuid, p_porcentaje numeric, p_aplicar_a_todos boolean default false)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if not (tiene_permiso(p_local, 'articulos.editar') and tiene_permiso(p_local, 'precios.ver')) then
    raise exception 'No tenés permiso para cambiar los precios.' using errcode = '42501';
  end if;
  if p_porcentaje is not null and p_porcentaje < 0 then
    raise exception 'El porcentaje no puede ser negativo.' using errcode = 'P0001';
  end if;

  update locales set porcentaje_mayorista = p_porcentaje where id = p_local;

  if p_porcentaje is null then
    -- Se apaga el automático: todos quedan manuales con el precio que tenían
    update articulos set mayorista_automatico = false where local_id = p_local and mayorista_automatico;
  elsif p_aplicar_a_todos then
    update articulos set mayorista_automatico = true where local_id = p_local;
  else
    -- Solo se recalculan los que ya son automáticos (el trigger hace la cuenta)
    update articulos set mayorista_automatico = true where local_id = p_local and mayorista_automatico;
  end if;
end $$;

revoke execute on function public.porcentaje_mayorista(uuid) from public, anon;
grant execute on function public.porcentaje_mayorista(uuid) to authenticated;
revoke execute on function public.configurar_mayorista(uuid, numeric, boolean) from public, anon;
grant execute on function public.configurar_mayorista(uuid, numeric, boolean) to authenticated;

-- La vista del stock incluye si el mayorista es automático
drop view public.stock_articulos;
create view public.stock_articulos with (security_invoker = true) as
with stock as (
  select a.id,
         coalesce((select sum(m.cantidad) from public.movimientos m where m.articulo_id = a.id), 0)
         - coalesce((select c.consumido from public.consumo_en_barras c where c.articulo_id = a.id), 0) as total,
         (select count(*) from public.movimientos m where m.articulo_id = a.id)
         + (select count(*) from public.barra_articulos ba where ba.articulo_id = a.id) as usos
    from public.articulos a
)
select
  a.id, a.local_id, a.nombre, a.marca, a.tamano, a.unidad, a.stock_minimo,
  p.precio_costo, p.precio_venta,
  a.activo, a.creado_en, a.actualizado_en,
  p.precio_mayorista,
  s.total::integer                               as stock_actual,
  s.total < a.stock_minimo                       as bajo_minimo,
  greatest(a.stock_minimo - s.total, 0)::integer as faltante,
  s.usos::integer                                as cantidad_movimientos,
  a.mayorista_automatico
from public.articulos a
join stock s on s.id = a.id
left join lateral public.precios_articulo(a.id) p on true;

revoke all on all tables in schema public from anon;
revoke execute on all functions in schema public from anon;
