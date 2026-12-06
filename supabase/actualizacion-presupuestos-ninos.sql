-- ACTUALIZACIÓN: presupuestos con tarjeta adultos / tarjeta niños. Pegalo en Supabase → SQL Editor → Run (una sola vez). Antes tiene que estar corrida actualizacion-presupuestos.sql.

-- =====================================================================
-- Presupuestos: precio separado en TARJETA ADULTOS y TARJETA NIÑOS
--
-- · "valor_persona" pasa a ser la tarjeta de adultos (lo ya cargado se conserva).
-- · Se agregan (opcionales): tarjeta niños, rango de edad y cantidad de niños.
-- =====================================================================

alter table public.presupuestos
  add column valor_ninos numeric(14, 2) check (valor_ninos is null or valor_ninos >= 0),
  add column edad_ninos  text,                                         -- ej: 3 a 12 años
  add column ninos       integer check (ninos is null or ninos >= 0);  -- cantidad (para el total aproximado)

revoke all on all tables in schema public from anon;
revoke execute on all functions in schema public from anon;
