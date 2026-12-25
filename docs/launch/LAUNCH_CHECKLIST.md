# SkinTandem · Checklist del 12 de enero de 2027

**[M]** solo puede hacerlo Marc. **[C]** lo puede hacer Claude con su permiso.

## Imprescindible antes de la campaña

- [x] **[C]** Desplegado `4d9e789` el 24-12 (migraciones 031 y 032), con copia previa.
- [ ] **[M]** Cerrar la web hasta el lanzamiento: `sh scripts/site.sh close` en el servidor ([cómo](../qa/production.md)).
- [ ] **[M]** 12 de enero, 18:00: `sh scripts/site.sh open`. No se abre sola.
- [ ] **[M]** Copias fuera del servidor: Hetzner › servidor › Backups › Enable Backups. 20 % del plan (1,45 € al mes con el actual). Copia el disco entero, así que incluye la base, sus volcados y `.env.production`.
- [ ] **[M]** Recomendable, por si se pierde la cuenta de Hetzner: `scp root@skintandem.com:/opt/skintandem/infra/deploy/.env.production .` desde tu ordenador y guardarlo en un gestor de contraseñas.
- [x] Dos moderadores: Marc y Forsa (24-12).
- [x] Segundo factor en Hetzner y cortafuegos (24-12).
- [ ] **[M]** Segundo factor en GitHub, Cloudflare y el correo; SSH solo con clave.
- [ ] **[M]** Avisos de GitHub por correo activados (Settings › Notifications › Actions) y, mejor, un webhook de Discord.
- [ ] **[M]** Un intercambio real completo entre dos personas con la versión que se va a lanzar, y uno rechazado en Steam.

## Muy recomendable

- [ ] **[M]** Revisión legal de condiciones, privacidad y penalizaciones automáticas (restringen a personas sin que intervenga nadie), y edad mínima.
- [ ] **[M]** Contestar a CSFloat o decidir seguir solo con Skinport, y confirmar que sus condiciones permiten enseñar los precios.
- [x] `www.skintandem.com` redirige.
- [ ] **[M]** Mapas de calor: crear el proyecto en clarity.microsoft.com y pasar su identificador (no es secreto). Va en `NEXT_PUBLIC_CLARITY_ID` y hay que reconstruir `web`.
- [x] Tope de 5 ofertas sin responder por destinatario (S26-G).
- [x] DMARC en `_dmarc.skintandem.com` (`p=quarantine`, 24-12).
- [ ] **[M]** Extensión 0.5.0 aprobada en la tienda de Chrome.
- [ ] **[C]** Dar de alta `sitemap.xml` en Google Search Console (**[M]** inicia sesión).

## El día antes

- [ ] Moderación › Launch: todo en verde y con números.
- [ ] `backup.sh verify` en el servidor.
- [ ] Pegar `https://skintandem.com` en X, Discord y Reddit y ver la tarjeta.
- [ ] No desplegar nada más salvo una urgencia.

## Enlaces de campaña

`https://skintandem.com/?utm_source=x&utm_campaign=lanzamiento` (cambia `x` por `discord`, `reddit`…). Moderación › Launch dice cuántas visitas y cuentas trae cada uno, sin cookies.

## El día

- [ ] Mirar Launch cada hora. Lo que importa: visitas → cuentas → con Trade URL → con anuncios → con ofertas.
- [ ] Denuncias en menos de 24 h.
- [ ] Algo falla: [INCIDENT_RESPONSE.md](INCIDENT_RESPONSE.md).
