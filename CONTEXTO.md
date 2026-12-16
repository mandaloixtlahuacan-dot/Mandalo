# Mándalo — Contexto de estado

Documento de estado del negocio y del bot. Las reglas de arquitectura que cambian poco siguen en `CLAUDE.md`. Lo que está listo, roto o pendiente sigue en `ROADMAP.md`.

## Qué es

Sistema de delivery por WhatsApp para Ixtlahuacán del Río. Un solo número atiende a clientes, tiendas y repartidores; el rol sale de la tabla donde está registrado el teléfono.

## Tarifa de envío y servicio

Desde el 19 de octubre de 2026 el cliente paga el envío y el servicio por separado. El código cobra eso; esta nota tiene que decir lo mismo.

- **Envío:** $15, para el repartidor (`servicio_repartidor`).
- **Servicio:** $10, para Mándalo (`servicio_mandalo`).
- El total de ese cargo es $25, más los productos.
- Al cliente se muestra en dos líneas: **🛵 *Envío: $15*** y debajo `servicio $10`, sin negritas ni emoji en la segunda.

El pago del pedido es en efectivo y lo cobra el repartidor.
