-- ACTUALIZACIÓN: Administración como planilla (cantidad x precio, forma de pago con posnet). Pegalo en Supabase → SQL Editor → Run (una sola vez). Antes tiene que estar corrida actualizacion-administracion.sql.

-- =====================================================================
-- Administración del evento, como planilla (todo a mano)
--
-- Cada fila: concepto, CANTIDAD x PRECIO = total, y forma de pago
-- (efectivo, posnet o transferencia). La cantidad acepta decimales, así
-- se puede cargar un porcentaje: ej. Costo posnet = 0,04 x $1.544.000.
--
-- NO SE PIERDE NADA: lo ya cargado queda con cantidad 1 y precio = monto.
-- Sigue siendo solo un resumen: no toca la caja fuerte ni otras pestañas.
-- =====================================================================

alter table public.evento_administracion
  add column cantidad numeric(14, 4) not null default 1 check (cantidad > 0),
  add column precio   numeric(14, 2);

update public.evento_administracion set precio = monto where precio is null;
alter table public.evento_administracion alter column precio set not null;
alter table public.evento_administracion add constraint evento_administracion_precio_check check (precio > 0);

-- Forma de pago: se suma "posnet"
alter table public.evento_administracion drop constraint evento_administracion_forma_pago_check;
alter table public.evento_administracion add constraint evento_administracion_forma_pago_check
  check (forma_pago in ('efectivo', 'posnet', 'transferencia'));

-- El total (monto) siempre es cantidad x precio
create function public.administracion_total() returns trigger
language plpgsql as $$
begin
  new.monto := round(new.cantidad * new.precio, 2);
  return new;
end $$;

create trigger calcular_total before insert or update on public.evento_administracion
  for each row execute function public.administracion_total();

revoke all on all tables in schema public from anon;
revoke execute on all functions in schema public from anon;
