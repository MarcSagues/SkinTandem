# S26-AJ · Relevo

- **ID:** S26-AJ · **Estado:** VERIFY · **Autor:** Claude · **Siguiente responsable:** Marc (permiso de avisos en Apple, clave en el servidor y build nueva) · **Rama:** `work/S26-AJ` · **Base:** `work/S26-AI`

- **Avisos en el iPhone** (ADR-020): la app se registra en Apple y el servidor le manda qué frase enseñar y qué intercambio abrir. Nunca nombres, skins, precios ni mensajes. Se activan en Ajustes › Dispositivo o en la invitación del Mercado, y «Enviarme una prueba» recorre todo el camino.
- **Sin la clave** no cambia nada para nadie: la app dice que aún no están disponibles. La build 2, sin esta parte, pide actualizar.
- **«Recordarme»** dura 180 días y en la app viene marcado. En el navegador sigue siendo elección de cada uno. Las sesiones abiertas conservan su fecha.
- **Privacidad** actualizada en los dos idiomas. No hay tablas nuevas.

**Pruebas:** servidor contra un Apple simulado en HTTP/2, la web con el puente de la app simulado, y la compilación y el puente en el simulador. **Sin probar:** un aviso real en un iPhone.

**Pasos de Marc:** docs/ios.md › Avisos. Sin el perfil nuevo, la build falla en «Archive».
