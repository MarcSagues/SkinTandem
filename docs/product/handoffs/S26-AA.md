# S26-AA · Relevo

- **ID:** S26-AA · **Estado:** VERIFY · **Autor:** Claude · **Siguiente responsable:** Marc (desplegar) · **Rama:** `work/S26-AA` · **Base:** `2a96d6f`

Marc: si el intercambio se aprueba en Steam, que la web lo marque sola como completado. Sustituye a la pregunta de S26-Z, que no llegó a desplegarse.

**Qué hace:** cuando todas las skins acordadas han salido de los dos inventarios públicos después del acuerdo, el intercambio se completa y se avisa a los dos. Un solo inventario no basta. Mira cada 5 minutos las dos primeras horas, cada 15 el primer día y cada 3 horas hasta el día 15, con un máximo de cuatro acuerdos por pasada de 3 minutos.

**Riesgo aceptado:** si los dos venden esas mismas skins por otro lado, saldría como completado. No da reputación, sigue «sin verificar» y se puede denunciar. ADR-016.

**Pruebas:** API y web con inventarios simulados. **Sin probar:** cuentas reales de Steam. Con un inventario privado hay que pulsar el botón.
