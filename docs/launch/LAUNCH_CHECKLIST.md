# SkinTandem · Checklist del 29 de diciembre de 2026

**[M]** solo puede hacerlo Marc. **[C]** lo puede hacer Claude con su permiso.

**En el servidor, desde `/opt/skintandem`:**

| Cuándo | Orden | Qué hace |
| --- | --- | --- |
| Ahora | `sh scripts/launch.sh check` | Dice qué está bien y qué falta. No cambia nada |
| Ahora | `sh scripts/launch.sh alerts` | Pide el webhook de Discord, lo guarda y manda una prueba |
| El 28 | `sh scripts/launch.sh eve` | Copia comprobada, publicación automática en pausa y la lista otra vez |
| El 29, 18:00 | `sh scripts/launch.sh open` | Copia, abre la web y la mira desde fuera |

## Imprescindible antes de la campaña

- [x] **[C]** Desplegado `4d9e789` el 24-12 (migraciones 031 y 032), con copia previa.
- [ ] **[M]** Cerrar la web hasta el lanzamiento: lo hace el mismo comando de despliegue con `--close`.
- [ ] **[M]** 29 de diciembre, 18:00: `sh scripts/launch.sh open`. No se abre sola.
- [ ] **[M]** Copias fuera del servidor: Hetzner › servidor › Backups › Enable Backups. 20 % del plan (1,45 € al mes con el actual). Copia el disco entero, así que incluye la base, sus volcados y `.env.production`.
- [ ] **[M]** Recomendable, por si se pierde la cuenta de Hetzner: `scp root@skintandem.com:/opt/skintandem/infra/deploy/.env.production .` desde tu ordenador y guardarlo en un gestor de contraseñas.
- [ ] **[M]** Marc es el único moderador y Forsa queda de reserva, solo para los casos en los que participa Marc (25-12). Justo después de desplegar S26-K: `sh scripts/staff.sh reserve "Forsa"`. Hasta entonces ve toda la moderación.
- [x] Segundo factor en Hetzner y cortafuegos (24-12).
- [ ] **[M]** Segundo factor en GitHub, Cloudflare y el correo; SSH solo con clave.
- [ ] **[M]** Avisos de GitHub por correo activados (Settings › Notifications › Actions) y, mejor, un webhook de Discord.
- [ ] **[M]** Un intercambio real completo entre dos personas con la versión que se va a lanzar, y uno rechazado en Steam: [guion paso a paso](REAL_TRADE_TEST.md).

## Muy recomendable

- [ ] **[M]** Desplegar S26-K (migración 034), con permiso de Marc (25-12): `sh scripts/deploy.sh <sha> --close` en el servidor ([cómo](../qa/production.md)). Claude no tiene acceso desde el chat.
- [ ] **[M]** Contratos de encargado de tratamiento con Hetzner, Cloudflare y el proveedor del correo, y instrucciones por escrito a Forsa (un mensaje basta para dejar constancia).
- [ ] **[M]** Revisar los acuerdos rotos en Moderación › Agreements: el trader tiene 24 h para explicarse y a los 30 días se cierran solos.
- [ ] **[M]** Contestar a CSFloat o decidir seguir solo con Skinport, y confirmar que sus condiciones permiten enseñar los precios.
- [x] `www.skintandem.com` redirige.
- [ ] **[M]** Mapas de calor: crear el proyecto en clarity.microsoft.com y pasar su identificador (no es secreto). Va en `NEXT_PUBLIC_CLARITY_ID` y hay que reconstruir `web`.
- [x] Tope de 5 ofertas sin responder por destinatario (S26-G).
- [x] DMARC en `_dmarc.skintandem.com` (`p=quarantine`, 24-12).
- [ ] **[M]** Extensión 0.6.1 enviada a la tienda de Chrome (la 0.5.0 leía Steam en segundo plano).
- [ ] **[C]** Dar de alta `sitemap.xml` en Google Search Console (**[M]** inicia sesión).

## El día antes

- [ ] Moderación › Launch: todo en verde y con números.
- [ ] `sh scripts/launch.sh eve` en el servidor: comprueba la copia y deja en pausa la publicación automática.
- [ ] Pegar `https://skintandem.com` en X, Discord y Reddit y ver la tarjeta.
- [ ] No desplegar nada más salvo una urgencia. Después del lanzamiento: `sh scripts/auto-deploy.sh resume`.

## Enlaces de campaña

`https://skintandem.com/?utm_source=x&utm_campaign=lanzamiento` (cambia `x` por `discord`, `reddit`…). Moderación › Launch dice cuántas visitas y cuentas trae cada uno, sin cookies.

## El día

- [ ] Mirar Launch cada hora. Lo que importa: visitas → cuentas → con Trade URL → con anuncios → con ofertas.
- [ ] Denuncias en menos de 24 h.
- [ ] Algo falla: [INCIDENT_RESPONSE.md](INCIDENT_RESPONSE.md).
