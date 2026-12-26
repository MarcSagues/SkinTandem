# S26-AF · Relevo

- **ID:** S26-AF · **Estado:** VERIFY · **Autor:** Claude · **Siguiente responsable:** Marc · **Rama:** `work/S26-AF` · **Base:** `3d50a7d`

- **Ajustes:** nada cambia hasta «Guardar cambios». Una barra abajo dice cuántos cambios hay y deja descartarlos. El modo y el color se ven al momento y vuelven atrás si no se guardan. Salir, volver atrás o recargar con cambios avisa. Si falla una parte, lo demás se guarda y esa parte sigue pendiente. La Trade URL, las sesiones, los datos y la marca de trader conservan sus propios botones. La moneda del menú de la cuenta sigue cambiando al momento.
- **Diseño de Ajustes:** cinco apartados cortos (Perfil, Steam, Anuncios, Dispositivo, Cuenta) en vez de una página larga; vista de cómo te ven los demás, el precio dibujado con el margen y la rebaja, e interruptores. Un punto marca el apartado con cambios.
- **Inventario:** «Mis skins» y «Mi stall» son las dos mitades del logo, con su valor. Cada carta dice cuánto pediría con tu margen. Lo que aún no se puede publicar va al final, aparte.
- **Traders:** una tarjeta por trader con sus mejores skins en grande, también en el móvil. El orden no cambia.
- **Intercambios:** tarjetas con las skins grandes y su nombre, el corte con lo que vale cada lado, el estado y qué toca ahora.
- **Marca de trader confirmado:** se pide también en Ajustes, y hay un enlace junto al filtro de Traders. La cuenta de un moderador ya no ve un botón que siempre daba error: se le explica que no puede pedirla.

**Pruebas:** `test:web`, `browser-smoke.py` en Chrome y un recorrido de Ajustes en ordenador y móvil, claro y oscuro, sin desbordes a 320 px: deshacer a mano, descartar, valores mal escritos, fallo de una parte, idioma y moneda, salir y volver atrás. **Sin probar:** activar los avisos del navegador con permiso real y cuentas reales de Steam.
