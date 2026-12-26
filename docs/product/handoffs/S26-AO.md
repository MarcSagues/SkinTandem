# S26-AO · Relevo

- **ID:** S26-AO · **Estado:** VERIFY · **Autor:** Claude · **Siguiente responsable:** Marc (ejecutar `launch.sh check` y la prueba real) · **Rama:** `work/S26-AO` · **Base:** `5543497`

- **Inventario:** Quitar y Editar son los dos lados del corte. La casilla ya no tapa el nombre y tiene dibujo propio (Safari pintaba un cuadrado negro). La fase sale una sola vez, así que el patrón cabe en el móvil; vale también para el Mercado.
- **`scripts/launch.sh`:** `check`, `alerts`, `eve` y `open`. La CI lo ejecuta entero sobre el Compose de producción (`check-upgrade.sh`), menos el envío a un Discord real.
- **`docs/launch/REAL_TRADE_TEST.md`:** guion para dos cuentas reales.

**Sin probar:** el servidor real y un webhook de verdad.
