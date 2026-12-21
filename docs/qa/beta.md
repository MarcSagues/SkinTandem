# S23-A · Decisión de beta privada · 21 de diciembre de 2026

**WAIT. No abrir todavía.** Revisión defensiva de b392f86 y del diseño de despliegue. El entorno de Marc no se ha modificado. No hay prueba de configuración activa de producción. S18-A espera S07-A y S08-A.

## Evidencia y límites

| Área | Comprobado en código y pruebas | Antes de admitir usuarios |
| --- | --- | --- |
| Acceso | Compose de producción configura Steam, un proxy de confianza y puertos públicos solo en Caddy. La API separa demo y Steam. Pruebas de sesión, CSRF, origen, revocación y control de participantes. | Verificar HTTPS, cookies, dominio, callback y que una cuenta sin invitación no pueda entrar. El Compose por sí solo no demuestra un perímetro privado. Limitar el acceso en el entorno de beta y comprobarlo con dos participantes autorizados. |
| Privacidad | Logs de acceso por plantilla, sin cuerpos ni consultas. Pruebas de métricas sin identidad. El Trade URL tiene acceso limitado y la interfaz distingue cierre declarado de verificación. | Confirmar redacción también en el proxy y el destino de logs. Fijar retención, permisos y borrado. No introducir valores privados en NEXT_PUBLIC, capturas, tickets ni logs. Mantener proveedores opcionales apagados salvo autorización. |
| Operación | Readiness exige las migraciones hasta 020_user_settings. La prueba de caída de conexión y las carreras de reserva usan PostgreSQL en CI. S23-B corrige el modo fijo de liveness. | Confirmar modo con auth/capabilities, readiness con steamVerification=false y acceso restringido a métricas desde red de administración. Designar responsable e interlocutor de soporte y segundo moderador para apelaciones. |
| Ofertas | Una reserva ganadora. Los informes de usuario no acreditan un resultado de Steam. | Mantener S16-A bloqueada. Ningún rechazo, reversión o penalización a partir de inventario, tiempo o precio. Sin custodia ni fondos. |

Evidencia de referencia en [CI PostgreSQL y validación de #27](https://github.com/MarcSagues/SkinTandem/actions/runs/50768466476), [Chrome en demo](https://github.com/MarcSagues/SkinTandem/actions/runs/50768466612), [modelo de amenazas](../security/threat-model.md) y [manual operativo](../runbook.md). Las PR de corrección requieren revisión y prueba conjunta en la versión candidata. No se realizó una auditoría de infraestructura externa.

## Señales y respuesta

- Antes de abrir, comprobar que el panel interno recibe skintandem_http_requests_total, skintandem_http_request_duration_seconds, skintandem_rate_limited_total, skintandem_db_idle_client_errors_total y skintandem_moderation_oldest_open_seconds. Probar recepción de alertas y acordar umbrales con datos de referencia. No se ha verificado un panel conectado.
- Comprobar aparte el último éxito de precios, errores por etapa, cuota y porcentaje con precio. Diferenciar catálogo sin trabajo, sin comparables y proveedor inaccesible. Un fallo de precios no debe impedir negociar sin estimación. No publicar métricas identificables.
- Pausar admisiones y escrituras ante una doble reserva, exposición de datos, pérdida de autorización o esquema incompatible. Conservar evidencia mínima sin secretos. Si falla solo el proveedor, aislar el worker y verificar que no se presentan datos vencidos como recientes.

## Marcha atrás

1. Anotar SHA, imágenes inmutables de web, API y worker, esquema previo, responsable y ventana. Tomar copia protegida antes de migrar y probar su restauración en una base aislada. Medir duración y pérdida máxima aceptada. No registrar valores de configuración.
2. Detener nuevas escrituras y worker antes de la recuperación. Conservar la base actual y acotar cambios desde la copia, sobre todo reservas, cierres y revisiones. Un binario anterior que responde ready no garantiza compatibilidad con categorías nuevas.
3. Volver a imágenes anteriores solo si se verificó compatibilidad. Si no, restaurar en otra base, conciliar cambios posteriores y validar el conjunto antes de redirigir tráfico. No borrar volúmenes ni deshacer migraciones a mano. Preferir corrección hacia delante si no se pueden reconciliar las escrituras.
4. Verificar esquema esperado por ese binario, autenticación sin demo, inventario, anuncios, revisiones y reservas, permisos y métricas. Reabrir de forma controlada y comprobar el worker por separado. La restauración nunca confirma un resultado externo.

[Ensayo propuesto para esta rama](https://github.com/MarcSagues/SkinTandem/actions?query=workflow%3A%22Restore+demo+database%22). PostgreSQL 16 sin red externa, datos ficticios y bases desechables. Comprueba restauración 015, actualización a 020 y restauración 020 con preferencias. No mide la ventana real ni prueba accesos, custodia de copias, sesiones ni conciliación de operaciones reales. Para autorizar la beta faltan el resultado de S18-A, la comprobación de accesos privados, alertas, restauración del entorno candidato y la decisión de Marc.

Ampliación (Claude, 2026-12-21): el ensayo de restauración del workflow `restore-demo.yml` aplica ahora 016–021. La migración 021 (S08-F, respaldo de Skinport) solo cambia el cálculo de la vista: los datos de la demo restaurados coinciden antes y después.
