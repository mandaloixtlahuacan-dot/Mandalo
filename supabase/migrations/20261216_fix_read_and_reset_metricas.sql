-- El reporte del lunes 14 de diciembre de 2026 no salió.
-- `read_and_reset_metricas` declara la columna de salida `valor`. En PL/pgSQL
-- ese nombre también es una variable, y el UPDATE `set valor = 0` revienta con
-- "column reference valor is ambiguous". PostgREST lo entrega como objeto, y
-- el log de Vercel solo mostraba `[object Object]`.
--
-- El worker ya no llama esta función: lee la tabla y resta después de encolar.
-- Esta corrección deja el RPC usable si alguien lo llama a mano.
-- No se corre sola. Víctor la aplica en el SQL Editor si quiere.

create or replace function public.read_and_reset_metricas()
returns table (clave text, valor numeric)
language plpgsql
security definer
set search_path = public
as $$
begin
  return query select m.clave, m.valor from public.metricas_semanales m;
  -- SQL dinámico para que `valor` no choque con la columna de salida.
  execute 'update public.metricas_semanales set valor = 0, updated_at = now()';
end;
$$;

comment on function public.read_and_reset_metricas()
is 'Devuelve los contadores y los reinicia. El UPDATE va en EXECUTE para no chocar con la columna de salida valor.';
