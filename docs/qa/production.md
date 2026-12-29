# Primera publicación de SkinTandem

Marc eligió el registro abierto con Steam el 21 de diciembre de 2026. No se requiere lista de invitados. La apertura se realiza al exponer el dominio del servidor. No hay despliegue automático al integrar una PR.

## Qué se ha ensayado

La PR #62 usa el Compose de producción, PostgreSQL 16 nuevo, los dos Dockerfile y Caddy con una CA temporal. En GitHub Actions el ensayo desactiva los puertos publicados, usa una red interna y valida la redirección de OpenID sin seguirla. Comprueba que la demo está deshabilitada, que no hay usuarios ficticios y que el esquema activo coincide con el de `scripts/staging-smoke.mjs` del mismo commit. El worker de precios requiere una prueba independiente con proveedores autorizados.

## Antes de exponer el dominio

1. Confirmar con el titular el dominio registrado y la IP asignada al VPS. Apuntar el registro A al servidor. Añadir AAAA únicamente si funciona IPv6. Empezar con DNS directo para que Caddy sea el único proxy de confianza.
2. En un VPS dedicado, instalar Docker Engine y Compose v2, habilitar el acceso administrativo restringido y preparar los puertos web 80 y 443. Mantener PostgreSQL, API y web fuera del acceso directo a internet. Reservar la apertura de tráfico público para el paso acordado con el titular.
3. Obtener una copia limpia del repositorio mediante acceso de solo lectura y fijar el SHA validado. No copiar los volúmenes del entorno local. Si hay un entorno anterior, conservar su configuración y sus datos y revisar la compatibilidad antes de continuar.
4. Generar los secretos del servidor una sola vez con `sh scripts/setup-production.sh "$HOST_PUBLICO"`, con HOST_PUBLICO igual al nombre DNS sin protocolo, puerto ni ruta. Verificar permisos y custodiar una copia cifrada por separado. Nunca ejecutar el generador para sustituir una configuración perdida con datos ya existentes. No compartir la salida de Compose con valores resueltos.
5. Rellenar en `infra/deploy/.env.production` el titular (`NEXT_PUBLIC_OPERATOR_NAME`) y el correo de contacto (`NEXT_PUBLIC_CONTACT_EMAIL`), y revisar los textos de `/privacy` y `/terms` con quien asesore al titular: son un borrador técnico, no asesoramiento jurídico. Sin los dos datos, ambas páginas avisan de que la web no está lista para el público. Son valores públicos que se incluyen al construir la imagen: tras cambiarlos, `prod up -d --build web`. `NEXT_PUBLIC_EXTENSION_URL` se rellena cuando la extensión esté en Chrome Web Store.
6. Acordar responsable de recuperación, soporte, moderación y tratamiento de datos. Probar restauración en otra base y comprobación de alertas. Revisar la política de privacidad y los permisos para mostrar datos de terceros. Ver [revisión de beta](beta.md) y [QA de inventario](inventory.md).

## Arranque en el servidor autorizado

Con el DNS confirmado, desde la raíz de la versión elegida y el fichero privado ya creado, estas órdenes arrancan el entorno. En el primer inicio Caddy necesita que el dominio sea accesible para obtener el certificado público.

```sh
prod() {
  docker compose -f infra/deploy/compose.prod.yaml --env-file infra/deploy/.env.production "$@"
}
prod config --quiet
prod build api web
prod up -d --wait --wait-timeout 180
prod ps
```

Por defecto el servicio de precios queda apagado. Para mantener CSFloat con respaldo de Skinport, el operador debe configurar PRICE_SOURCE=csfloat en el entorno privado y el acceso de proveedor autorizado. Usar `prod --profile pricing up -d --build --wait` tras confirmar los permisos. Verificar por separado el éxito de los dos proveedores y la cobertura real. Si no funcionan, dejar los precios sin estimación. No usar credenciales de los jugadores.

## Comprobación al abrir

- Probar HTTPS con un navegador externo y verificar la página principal, /api/v1/health/ready y /api/v1/auth/capabilities. Se espera ready con el esquema de esa versión, steamVerification=false, modo steam y acceso demo deshabilitado. Las rutas /metrics y /docs deben responder 404. La comprobación de salud no prueba una sesión de Steam.
- Los participantes realizan personalmente el inicio de sesión, la configuración de su enlace de intercambio y la sincronización. Verificar inventarios, las solicitudes, los anuncios, la negociación y el acuerdo sobre la misma revisión. No automatizar intercambios. Si el usuario solo informa de un resultado, no atribuirlo a Steam.
- Registrar únicamente SHA, hora, estados y recuentos agregados. Comprobar que los avisos de error llegan y que el equipo puede pausar el acceso. No compartir sesiones, identificadores ni enlaces privados.

## Recuperación

Configurar copias automáticas cifradas fuera del VPS. Un volcado de PostgreSQL y la configuración privada protegida por separado deben poder recuperarse conjuntamente. Validar la restauración en una base aislada antes de confiar en ella. Registrar duración y pérdida máxima tolerable.

Si falla el primer arranque, detener la exposición en el cortafuegos y conservar las bases y volúmenes. Sin versión anterior probada, mantener el servicio cerrado y corregir el problema. En versiones posteriores, detener escrituras y worker, reconciliar cambios y comprobar compatibilidad antes de volver a imágenes o datos anteriores. No eliminar volúmenes ni inferir estados de Steam.

Consultar los [perfiles de Docker Compose](https://docs.docker.com/compose/how-tos/profiles/), [HTTPS automático de Caddy](https://caddyserver.com/docs/automatic-https) y [pg_dump de PostgreSQL 16](https://www.postgresql.org/docs/16/app-pgdump.html).

## Copias de seguridad (S23-E)

El servicio `backup` del Compose hace un volcado al arrancar y otro cada 24 h, comprueba que se puede leer y conserva 14 días (`BACKUP_KEEP_DAYS`). Con la función `prod` de arriba:

```sh
prod exec backup sh /backup.sh once     # copia ahora (por ejemplo, antes de actualizar)
prod exec backup sh /backup.sh verify   # restaura la última en una base desechable y compara el esquema
prod cp backup:/backups ./copias        # sácalas del servidor, cifradas
```

- Las copias viven en el mismo disco que la base: **no sirven si se pierde el servidor**. Hay que copiarlas fuera cada día, cifradas, y guardar aparte `infra/deploy/.env.production`. Sin `TRADE_LINK_KEY` los Trade URL guardados no se pueden leer.
- La CI (`production-check.yml`) ejecuta `verify` en cada PR que toca el despliegue.

## Publicar una versión (S26-K)

En el servidor, desde `/opt/skintandem`, con el SHA completo de `main`:

```sh
sh scripts/deploy.sh <sha>            # deja la web abierta o cerrada, como estuviera
sh scripts/deploy.sh <sha> --close    # y además la cierra con la cuenta atrás
```

### Publicar main solo (S26-P)

```sh
sh scripts/auto-deploy.sh install <sha>  # una vez; <sha> es lo que acabas de publicar a mano
sh scripts/auto-deploy.sh status         # qué hay publicado y qué espera
sh scripts/auto-deploy.sh pause          # parar
sh scripts/auto-deploy.sh resume         # seguir
```

El servidor pregunta a GitHub cada 5 minutos; GitHub no entra en el servidor ni guarda ninguna clave suya. Publica con `deploy.sh`, y solo si main va por delante de lo publicado, sus pruebas están en verde y cambia algo del servidor (los documentos, la extensión y la app de iPhone no). La cuenta atrás se queda como esté. Si una versión falla, vuelve la anterior y no se reintenta; avisa por `ALERT_WEBHOOK_URL` si está puesto.

**Todo lo que se fusiona en main se publica sin que nadie lo mire después.** Quien pueda escribir en main puede cambiar lo que corre en el servidor.

Hace una copia de la base y comprueba que se puede restaurar, guarda las imágenes anteriores (`prev-<fecha>`), cambia el código, construye, arranca y comprueba la web desde fuera. Si la versión nueva no responde, vuelve sola a la anterior. No toca `.env.production` ni los datos. Si había cambios hechos a mano en el servidor, los guarda al lado de la carpeta.

La CI (`scripts/check-upgrade.sh`) lo ejecuta en cada PR partiendo de la versión publicada, también con una versión que no arranca. **Después de publicar, cambia `LIVE` en ese fichero.**

Moderadores: `sh scripts/staff.sh list | reserve "Nombre" | moderator "Nombre"`.

## Servidor de pruebas con Steam (S26-BE)

`https://dev.skintandem.com`, en el mismo servidor, con base de datos, claves y contenedores propios. Sirve para probar una rama antes de fusionarla.

Una vez, en Cloudflare: registro **A**, nombre `dev`, la IP del servidor, nube gris (solo DNS). Después, desde `/opt/skintandem`:

```sh
sh scripts/dev.sh up                    # publica main ahí y enseña el enlace privado
sh scripts/dev.sh up work/S26-XX        # publica esa rama
sh scripts/dev.sh status | link | stop
sh scripts/dev.sh moderator <SteamID64> # después de entrar una vez
sh scripts/dev.sh reset                 # borra solo los datos de dev
```

- **Quién entra:** quien abra el enlace privado (cookie de 60 días). Luego se inicia sesión con Steam como siempre. Los buscadores no lo indexan.
- **El primer `up` reinicia la pasarela real**, un segundo. Los siguientes no la tocan.
- **Las cuentas y los inventarios son reales; los anuncios y tratos, solo de dev.** No envíes una oferta de Steam de prueba con skins que no quieras cambiar.
- **Comparte la IP con la web real.** Steam limita por IP: no sincronices inventarios sin parar en dev. Por lo mismo no hay precios automáticos.
- **No funciona ahí:** la extensión, que solo admite skintandem.com y los sitios locales, ni la app de iPhone.
- Si una rama antigua no arranca con la base de una más nueva: `reset` y `up`.
- Necesita 5 GB de disco y 1,5 GB de memoria libres. Si no los hay, no empieza.

## Cerrar la web antes del lanzamiento (S26-L)

En el servidor, desde `/opt/skintandem`:

```sh
sh scripts/site.sh close     # cuenta atrás para todo el mundo; enseña el enlace privado
sh scripts/site.sh status    # qué ve la gente ahora
sh scripts/site.sh open      # abre la web
```

- **Quién entra:** quien abra el enlace privado. Deja una cookie de 60 días en ese navegador. `newlink` lo cambia y anula el anterior. Solo va en `.env.production`, nunca en el repositorio ni en un chat público.
- **Qué sigue respondiendo:** `/privacy` y `/terms` (las piden las tiendas), la salud de la API (la vigila `uptime.yml`) y la extensión con su propia clave.
- **No se abre sola.** Al llegar a cero, la página espera y entra en cuanto se ejecuta `open`.
- **La fecha** está solo en `data-opens`, en `infra/deploy/closed/index.html`, con el texto de reserva al lado. Se cambia sin reiniciar nada.
- La app de iPhone no puede usar el enlace: verá la cuenta atrás hasta que se abra.
- Es una cortina, no un candado: los datos los protege la sesión, como siempre. Los plazos de los acuerdos abiertos siguen corriendo.
