-- =====================================================================
-- Administración: sin forma de pago (queda solo el TOTAL)
--
-- La forma de pago deja de pedirse. Lo ya cargado se conserva guardado
-- (oculto); las filas nuevas quedan sin forma de pago.
-- =====================================================================

alter table public.evento_administracion alter column forma_pago drop not null;

revoke all on all tables in schema public from anon;
revoke execute on all functions in schema public from anon;
