# S26-BD · Recuento de intercambios completados

- `launch.sh check` contaba `TRADE_PROTECTION` y `FINAL`; la web cierra los completados como `CLOSED_UNVERIFIED`. Ahora cuenta los avisos `EXCHANGE_COMPLETED` y `STEAM_ACCEPTED_BY_BOTH`.
- **Prueba real, 28-12-2026, Marc y Forsa**: `ST-2667DC36` aceptado en Steam, completado solo 1 minuto después del acuerdo. `ST-EC87DCD7` rechazado: no se dio por completado y, según Marc, «Comprobar en Steam» lo vio rechazado.
- La consulta se ha ejecutado contra PostgreSQL 16 con todas las migraciones, sin datos.

**Siguiente paso:** fusionar cuando la web esté abierta. La publicación automática está en pausa.
