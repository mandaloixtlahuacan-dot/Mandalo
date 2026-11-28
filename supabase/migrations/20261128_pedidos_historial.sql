-- Historial permanente de pedidos.
-- Fecha: 2026-11-28
--
-- Hoy finalizePedidoRetention borra la fila de public.pedidos (y, por cascada,
-- pedido_tiendas, pedido_items y pedido_eventos). conversaciones_archivo solo
-- guarda el chat. Esta tabla se queda con el pedido.
--
-- Víctor corre este SQL en el SQL Editor ANTES de desplegar el código que
-- escribe aquí. Si la tabla no existe, el cierre sigue y borra como hasta ahora.
-- Si la tabla existe y el insert falla por otra causa, el código NO borra el
-- pedido: la fila viva queda en public.pedidos.
--
-- Aditivo e idempotente. No hace DROP, TRUNCATE ni UPDATE de pedidos.
-- No tiene FK a pedidos: esa fila se elimina al cerrar, y el historial se queda.
-- Sin policies: RLS bloquea anon/authenticated. El service_role lo salta.

create table if not exists public.pedidos_historial (
  pedido_id bigint primary key,
  cliente_telefono text,
  estado_final text not null,
  motivo text,
  origen text not null default 'retencion',
  pedido jsonb not null,
  pedido_tiendas jsonb not null default '[]'::jsonb,
  archivado_at timestamptz not null default now()
);

comment on table public.pedidos_historial is
  'Copia del pedido justo antes de borrarlo de public.pedidos. pedido es la fila. pedido_tiendas incluye pedido_items. No reemplaza la retención: la fila viva se sigue eliminando.';

comment on column public.pedidos_historial.pedido is
  'Fila de public.pedidos (incluye metadata_json y timestamps).';

comment on column public.pedidos_historial.pedido_tiendas is
  'Arreglo de pedido_tiendas. Cada elemento trae pedido_items.';

comment on column public.pedidos_historial.origen is
  'retencion: copia completa al cerrar. conversaciones_archivo: backfill parcial, sin la fila viva.';

alter table public.pedidos_historial
  add column if not exists cliente_telefono text,
  add column if not exists estado_final text,
  add column if not exists motivo text,
  add column if not exists origen text not null default 'retencion',
  add column if not exists pedido jsonb,
  add column if not exists pedido_tiendas jsonb not null default '[]'::jsonb,
  add column if not exists archivado_at timestamptz not null default now();

create index if not exists pedidos_historial_telefono_idx
  on public.pedidos_historial (cliente_telefono, archivado_at desc);

create index if not exists pedidos_historial_estado_idx
  on public.pedidos_historial (estado_final, archivado_at desc);

alter table public.pedidos_historial enable row level security;

-- Verificación: la tabla existe y trae las columnas.
select column_name, data_type
from information_schema.columns
where table_schema = 'public'
  and table_name = 'pedidos_historial'
order by ordinal_position;
