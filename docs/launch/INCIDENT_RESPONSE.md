# SkinTandem · Qué hacer si algo falla

## Cómo te enteras

| Aviso | Qué vigila | Cómo llega |
| --- | --- | --- |
| La propia API, cada minuto (`monitor.ts`) | Errores, errores en navegadores, precios parados 3 h, Steam sin responder, disco al 85 %, memoria, copia de más de 27 h, moderación sin atender 24 h | Aviso en SkinTandem a los moderadores (y en su navegador si lo activaron) y, si está configurado, al webhook de Discord |
| Desde fuera, cada 10 min (`uptime.yml`) | Que la web y la API respondan, el certificado y el estado que da la API | Correo de GitHub al dueño del repositorio |

Avisa a los dos minutos seguidos de fallo, lo recuerda cada 6 horas y dice cuándo se resuelve. `GET /api/v1/public/status` da lo mismo sin cifras.

**Activar Discord:** en tu servidor, Ajustes del canal › Integraciones › Webhooks › Nuevo. Copia la dirección en `ALERT_WEBHOOK_URL` de `infra/deploy/.env.production` (es un secreto: quien la tenga puede escribir en ese canal) y recrea `api`.

## Gravedad

- **S1 — la gente no puede usar la web o hay riesgo para alguien:** caída, sesiones ajenas, datos expuestos, enlaces de estafa. Actúa ya.
- **S2 — algo importante no va:** precios parados, inventarios sin leer, no se puede ofertar. En el día.
- **S3 — molestia:** un texto, una imagen. Cuando toque.

## Primeros cinco minutos

En el servidor, desde `/opt/skintandem/infra/deploy`:

```sh
D="docker compose -f compose.prod.yaml --env-file .env.production"
$D ps                                   # qué está parado o «unhealthy»
$D logs --since 15m api | grep -v '"status":2' | tail -50
df -h / ; free -m
```

| Síntoma | Causa probable | Qué hacer |
| --- | --- | --- |
| No carga nada | Servidor o Caddy parados | Consola de Hetzner: encender. `$D up -d` |
| «SkinTandem is restarting or busy» | PostgreSQL reiniciándose | Espera un minuto. Si sigue: `$D logs postgres`, disco lleno es lo más común |
| Fallos justo después de publicar | La versión nueva | Vuelve atrás (abajo) |
| Precios parados | Skinport rechaza o ha cambiado | `$D logs --since 1h pricing`. Los precios de más de 24 h dejan de salir solos: no se ven precios falsos |
| Inventarios sin leer | Steam limita al servidor | No insistas ni cambies de IP. Los anuncios siguen 24 h desde la última lectura buena |
| Disco lleno | Imágenes antiguas de Docker | `docker image prune -a --filter until=168h` (deja la actual y la de la última semana). Nunca `down -v` ni borrar volúmenes |

## Volver a la versión anterior

`scripts/deploy.sh` vuelve solo a la versión anterior si la nueva no arranca. Para hacerlo a mano, cada despliegue guarda las imágenes con la etiqueta `prev-<fecha>` (`docker images 'skintandem-*'`):

```sh
docker tag skintandem-api:prev-<fecha> skintandem-api:latest
docker tag skintandem-web:prev-<fecha> skintandem-web:latest
$D up -d --no-deps api web
```

Las migraciones solo añaden: la versión anterior funciona con la base nueva, pero `health/ready` puede seguir en verde. Si una migración rompe algo, no la deshagas a mano.

## Recuperar la base de datos

```sh
$D exec backup sh /backup.sh verify     # la última copia se puede restaurar (no toca la buena)
```

Restaurar encima de la base real pierde lo hecho desde la copia (hasta 24 h). Es una decisión de Marc: antes, copia aparte lo que haya y para `api`, `web` y `pricing`.

**Servidor perdido:** hace falta una copia de fuera del servidor y `infra/deploy/.env.production`. Servidor nuevo, `docs/qa/production.md`, restaurar y apuntar el DNS. Sin `TRADE_LINK_KEY` los Trade URL guardados no se pueden leer y cada persona tendría que volver a ponerlo.

## Seguridad y estafas

1. **Cuenta que estafa:** Moderación › sanción «sin intercambiar» y retirar anuncios. Guarda la denuncia: es la prueba.
2. **Sesiones comprometidas:** `UPDATE app_sessions SET revoked_at=now() WHERE revoked_at IS NULL;` cierra la sesión de todo el mundo.
3. **Clave filtrada:** cámbiala en `.env.production` y recrea el servicio. `TRADE_LINK_KEY` no se cambia sin un plan: deja ilegibles los Trade URL y apaga los avisos del navegador.
4. **Datos personales expuestos:** apunta qué, de quién y desde cuándo. En la UE hay 72 horas para avisar a la AEPD si hay riesgo para las personas: consulta con un profesional ese mismo día.

SkinTandem no puede recuperar una skin: los intercambios pasan en Steam. Dilo claro y enlaza el soporte de Steam.

## Después

Una nota corta en `docs/launch/incidents/AAAA-MM-DD.md`: qué vio la gente, cuánto duró, causa, qué se cambia para que no vuelva.
