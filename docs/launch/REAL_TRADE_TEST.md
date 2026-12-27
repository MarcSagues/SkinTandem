# Prueba con dos cuentas reales de Steam

Unos 30 minutos entre dos personas (Marc y Forsa), cada una con su Steam y el enlace privado de la web. Usa skins baratas: las que cambian de manos quedan bloqueadas 7 días por Steam. Cada uno confirma en su propia app de Steam.

Marca lo que va bien y haz una captura de lo que no. **No enseñes** en las capturas la Trade URL ni el enlace privado.

## Preparar (los dos)

- [ ] Entrar con Steam. Arriba pone `steamcommunity.com`.
- [ ] Poner la Trade URL y sincronizar. Salen las skins intercambiables, con precio.
- [ ] Ordenador: la extensión es la **0.7.0** (`chrome://extensions`).
- [ ] Publicar una skin barata cada uno. La otra persona la ve en el Mercado.

## A · Un intercambio que sale bien

- [ ] Marc abre la skin de Forsa y pulsa **Hacer oferta** con una suya.
- [ ] A Forsa le llega el aviso. Hace una contraoferta y Marc la acepta.
- [ ] Las dos skins dejan de poder ofrecerse a otros.
- [ ] Uno pulsa el botón de Steam. La extensión pone **exactamente** las skins acordadas. Compruébalas antes de enviar.
- [ ] La otra persona acepta en Steam y los dos confirman en el móvil.
- [ ] En unos 5 minutos, sin tocar nada, la web lo marca como completado. Apunta cuánto tarda.
- [ ] Las skins ya no salen a nombre de quien las tenía, y el historial es correcto para los dos.

## B · Uno que se rechaza en Steam

- [ ] Mismo camino con otras dos skins, pero la otra persona **rechaza** en Steam.
- [ ] La web **no** lo da por completado.
- [ ] Al pulsar «Comprobar en Steam», enseña el estado de la oferta.
- [ ] Se puede cerrar o cancelar, y las skins vuelven a estar libres.

## C · Desde el iPhone

- [ ] Entrar, hacer una oferta y abrir Steam desde la web y desde la app.
- [ ] Inspeccionar una skin con pegatinas: foto, 3D y en la mano. En Ajustes, apunta qué nivel de gráficos sale y si va fluido.

## Al acabar

`sh scripts/launch.sh check` en el servidor debe decir que hay un intercambio completado. Si algo falla, manda la captura, la hora y el código del intercambio (`ST-…`).
