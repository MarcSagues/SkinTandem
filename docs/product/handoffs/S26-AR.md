# S26-AR · Relevo

- **ID:** S26-AR · **Estado:** BLOCKED (hasta después del lanzamiento) · **Autor:** Claude · **Siguiente responsable:** Marc · **Rama:** `work/S26-AR`, sobre `work/S26-AQ`

«Vigilar mi oferta en Steam», apagado por defecto. Decisión y límites en `docs/adr/022-opt-in-steam-watch.md`.

**Probado:** `apps/extension/test/core.test.mjs`, `e2e-fixture.py` en Chromium con Steam simulado, `pnpm test:web`, `pnpm typecheck` y el interruptor en la demo. **Sin probar:** con una cuenta real de Steam.

**Para publicarla:** prueba real, decidir si suben `LEGAL_VERSION` y `TERMS_VERSION`, fusionar y enviar la 0.7.0 a la tienda de Chrome.
