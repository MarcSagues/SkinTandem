# S26-AE · Relevo

- **ID:** S26-AE · **Estado:** VERIFY · **Autor:** Claude · **Siguiente responsable:** Marc (claves de Apple en GitHub) · **Rama:** `work/S26-AE` · **Base:** `4283d07`

Hasta el lanzamiento, la app solo enseñaba la cuenta atrás: el enlace privado se abre en Safari y la app guarda sus propias cookies.

**Qué hace:** si el servidor responde `X-Site: closed`, la app enseña «Entrar con mi enlace». Lee el portapapeles solo al pulsarlo, o deja pegar el enlace. Toma nada más el código y lo abre en el dominio de la build. Cuando la web abre, el botón no existe.

**Pruebas:** en el simulador, con una web cerrada de mentira: sin enlace, con uno malo, con el bueno y al volver a abrir la app. **Sin probar:** un iPhone de verdad y la subida a TestFlight, que aún no se ha hecho nunca.
