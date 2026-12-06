-- =====================================================================
-- Presupuestos: sección "Seña" (texto libre para reservar la fecha)
-- ej: "Para reservar la fecha se debe abonar el valor de 30 tarjetas."
-- =====================================================================

alter table public.presupuestos add column sena text;

revoke all on all tables in schema public from anon;
revoke execute on all functions in schema public from anon;
