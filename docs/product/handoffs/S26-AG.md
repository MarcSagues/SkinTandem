# S26-AG · Relevo

- **ID:** S26-AG · **Estado:** VERIFY · **Autor:** Claude · **Siguiente responsable:** Marc · **Rama:** `work/S26-AG` · **Base:** `faa840c`

En el móvil, la barra del Mercado (buscar, filtros, Skins/Inventarios y orden) se va con el scroll, como en el ordenador. La cabecera con el logo y la cuenta sigue fija. La app de iOS carga la web: no necesita una build nueva.

**Pruebas:** `test:web`, `typecheck` y `browser-smoke.py`, que ahora comprueba las dos barras en el móvil. **Sin probar:** un iPhone real.
