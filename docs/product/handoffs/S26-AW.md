# S26-AW · Relevo

- **ID:** S26-AW · **Estado:** VERIFY · **Autor:** Claude · **Siguiente responsable:** Marc · **Rama:** `work/S26-AW` · **Base:** `d5ff82e`

**Cambios que pidió Marc (27/12)**
- La barra de Ajustes y la de Inventario flotan: el pie ya no se mueve.
- El Mercado busca skins, con su imagen, y ya no traders. «Skin concreta» usa la misma lista que Busco y hay que elegir una de verdad.
- Ficha: en el ordenador solo baja la lista de la derecha, que carga la siguiente tanda al llegar al final.
- Solo se ofrecen los desgastes en los que existe cada skin (`cs2-catalog.json`). El servidor rechaza el resto (422). Una skin más nueva que el catálogo se permite. Una búsqueda antigua imposible avisa y lleva a editarla.
- Cinco huecos de pegatinas, sin orden y contando repetidas. «Especial» es excluyente. «Ocultar mis skins».
- Busco: la tarjeta usa el corte del logo.
- Traders: aparece quien tenga skins publicadas, salvo que lo apague (migración 039; ADR-019 y privacidad al día: interés legítimo en vez de consentimiento).
- Corazón a la derecha en la vista de lista.

**Evidencia:** pruebas del servidor con PostgreSQL 16, web, esquema y staging; recorrido de Chrome; ficha con 151 anuncios y pie medido en Ajustes e Inventario, en móvil y ordenador, con datos de demostración.

**Sin probar:** cuentas reales de Steam.

**Marcha atrás:** la 039 deja `show_in_traders` vacío en quien lo tenía apagado; el código anterior lo lee como apagado.
