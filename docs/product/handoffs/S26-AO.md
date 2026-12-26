# S26-AO · Relevo

- **ID:** S26-AO · **Estado:** VERIFY · **Autor:** Claude · **Siguiente responsable:** Marc (ejecutar `launch.sh check` y la prueba real) · **Rama:** `work/S26-AO` · **Base:** `5543497`

- **Inventario:** Quitar y Editar son los dos lados del corte. Sin casilla: se toca la tarjeta para elegirla, se ilumina y lleva la marca en la esquina con el corte; las demás se atenúan. Con teclado y lector de pantalla sigue siendo una casilla. La fase sale una sola vez, así que el patrón cabe en el móvil; vale también para el Mercado.
- **Barras de selección y de guardar ajustes:** fijas abajo de la pantalla, con hueco para no tapar el final.
- **`scripts/launch.sh`:** `check`, `alerts`, `eve` y `open`. La CI lo ejecuta entero sobre el Compose de producción (`check-upgrade.sh`), menos el envío a un Discord real.
- **`docs/launch/REAL_TRADE_TEST.md`:** guion para dos cuentas reales.

**Sin probar:** el servidor real y un webhook de verdad.
