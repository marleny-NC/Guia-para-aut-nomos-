-- IA del portal (Cloudflare, gratuita) · Negocios con Claridad · 2026-12-04
-- Pégalo una vez en Supabase → SQL Editor → Run. Se puede repetir sin problema.
-- Sirve para que cada pregunta que el cliente hace a la IA quede guardada en
-- «consultas_asistente» y la asesora pueda revisarla. El cliente solo puede guardar
-- preguntas a su propio nombre; no puede verlas de otros ni borrarlas.
drop policy if exists cliente_inserta on consultas_asistente;
create policy cliente_inserta on consultas_asistente for insert
  with check (cliente_id = mi_cliente() and usuario_id = auth.uid());
