# S26-BE · Servidor de pruebas en internet con Steam

Marc, 29-12-2026. Rama `work/S26-BE` desde main tras S26-BC. Uso: [production.md](../../qa/production.md), «Servidor de pruebas con Steam».

- `scripts/dev.sh` publica una rama de este repositorio en `https://dev.<dominio>`. Proyecto de Compose `skintandem-dev`, aparte del real.
- Caddy de producción reenvía `dev.` a `dev-gate`, que pide el enlace privado. Apagado mientras `DEV_SITE` no sea `on`: fusionar no abre nada.
- Los servicios se llaman `dev-*` a propósito. `dev-gate` está también en la red de producción, donde `api` y `web` son los reales.
- El staging local (`start-staging.cmd`) sigue igual.

Evidencia local (29-12-2026): las dos pasarelas encadenadas con Caddy 2.10.2 y servidores simulados. Sin pase, 403 en web y API; el enlace deja la cookie; la vuelta de Steam conserva su consulta; una IP inventada por el cliente se descarta; los dos Compose son válidos; `shellcheck` limpio. `scripts/check-upgrade.sh` (caso git) prueba el conjunto con contenedores en la CI.

Sin probar: un inicio de sesión real en `dev.skintandem.com`, el certificado y la memoria del servidor.

Siguiente paso, de Marc: fusionar, crear el DNS `dev` y ejecutar `sh scripts/dev.sh up`.
