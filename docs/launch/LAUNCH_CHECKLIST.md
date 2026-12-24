# SkinTandem · Checklist del 12 de enero de 2027

**[M]** solo puede hacerlo Marc. **[C]** lo puede hacer Claude con su permiso.

## Imprescindible antes de la campaña

- [ ] **[C]** Desplegar `main` (migraciones 031 y 032), con copia previa y vuelta atrás preparada.
- [ ] **[M]** Copias fuera del servidor: activar las copias automáticas de Hetzner (de pago, en torno al 20 % del servidor; confírmalo al activarlo) o sacar una cada día.
- [ ] **[M]** Guardar `infra/deploy/.env.production` cifrado fuera del servidor. Sin `TRADE_LINK_KEY` no se recuperan los Trade URL.
- [ ] **[M]** Dos cuentas de moderador que hayan entrado una vez. Sin la segunda nadie puede resolver apelaciones sobre sanciones de la primera.
- [ ] **[M]** Segundo factor en Hetzner, GitHub, dominio y correo; cortafuegos solo con 80, 443 y SSH con clave.
- [ ] **[M]** Avisos de GitHub por correo activados (Settings › Notifications › Actions) y, mejor, un webhook de Discord.
- [ ] **[M]** Un intercambio real completo entre dos personas con la versión que se va a lanzar, y uno rechazado en Steam.

## Muy recomendable

- [ ] **[M]** Revisión legal de condiciones, privacidad y penalizaciones automáticas (restringen a personas sin que intervenga nadie), y edad mínima.
- [ ] **[M]** Contestar a CSFloat o decidir seguir solo con Skinport, y confirmar que sus condiciones permiten enseñar los precios.
- [ ] **[M]** `www.skintandem.com`: no responde. Crear el registro DNS; después **[C]** añadir la redirección.
- [ ] **[M]** Decidir un tope de ofertas sin responder por destinatario (spam).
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
