import {DISCORD_URL} from '../site';
export default function Spanish(){return <>
 <p className="lead">SkinTandem es donde los jugadores de CS2 acuerdan cambiarse skins entre ellos. Aquí negociáis y el intercambio lo hacéis en Steam. Nunca guardamos tus skins ni tu dinero, y es gratis.</p>
 <p><a className="btn primary" href="/market">Ver el mercado</a></p>
 <h2>Un intercambio, paso a paso</h2>
 <ol className="steps"><li><strong>Entra con Steam y añade tu Trade URL.</strong> Tienes que tener 18 años o más. Tu inventario tiene que estar en público en Steam: así llegan aquí tus skins.</li>
  <li><strong>Publica tus skins o busca una.</strong> Cada anuncio enseña un precio estimado, el desgaste, el patrón y qué acepta su dueño.</li>
  <li><strong>Haz una oferta.</strong> Elige tus skins y las suyas. Contraofertad y hablad por el chat hasta aceptar los dos lo mismo.</li>
  <li><strong>Intercambiad en Steam.</strong> Cualquiera de los dos envía la oferta en Steam, el primero que llegue. La otra persona revisa allí los objetos y acepta. El plazo es de 24 horas.</li></ol>
 <h2 id="safety">Para ir seguro</h2>
 <ul><li><strong>Solo cuenta lo que enseña Steam.</strong> Antes de aceptar allí, mira quién es y repasa los objetos uno por uno.</li>
  <li><strong>Nunca te pedimos la contraseña de Steam, los códigos de Steam Guard ni la clave API.</strong> Nadie de SkinTandem te va a escribir por Steam o Discord para «verificar» tus skins. Quien lo haga, es un estafador.</li>
  <li><strong>Inicia sesión solo en steamcommunity.com.</strong> Mira la dirección antes de escribir nada.</li>
  <li><strong>No pagues ni envíes skins «por adelantado».</strong> Lo de los dos va en la misma oferta de Steam, o no hay intercambio.</li>
  <li><strong>«Verificado con Steam»</strong> solo quiere decir que la cuenta ha entrado con Steam. No dice nada de si la persona es de fiar.</li>
  <li><strong>¿Algo raro?</strong> Denuncia a la persona desde su perfil, o el mensaje desde el chat. Lo revisa una persona. También puedes bloquear a cualquiera.</li></ul>
 <h2>Preguntas frecuentes</h2>
 <h3>¿Cuánto cuesta?</h3><p>Nada. No hay comisiones, depósitos, saldo ni compras.</p>
 <h3>¿Puedo vender skins por dinero?</h3><p>No. Aquí solo se cambian skins por skins.</p>
 <h3>¿De dónde salen los precios?</h3><p>Son estimaciones de otros mercados, para comparar las dos partes. No son ofertas de compra, y un patrón, un float o unas pegatinas raras pueden valer más o menos. Para esos casos, el dueño puede poner un precio fijo; el balance del intercambio sigue usando las estimaciones.</p>
 <h3>¿Y si acordamos y la otra persona no lo envía?</h3><p>Pasadas 24 horas puedes cancelar sin que te cueste nada. Una persona revisa qué pasó y escucha a la otra parte antes de decidir. Si lo confirma: primero un aviso; después, 2, 7 y 30 días sin intercambiar. No hay sanciones automáticas y todas se pueden apelar.</p>
 <h3>¿Podéis deshacer un intercambio?</h3><p>No. Pasa en Steam, así que solo Steam puede. Durante los siete días siguientes, Steam deja a cada parte revertirlo.</p>
 <h3>¿Necesito la extensión de Chrome?</h3><p>No, es opcional. Cuando abres la oferta desde el intercambio, añade las skins acordadas; cuando pulsas «Comprobar en Steam», mira una vez cómo va. Para saber si el intercambio está hecho no hace falta: SkinTandem lo ve en los dos inventarios públicos y lo marca solo. La extensión nunca abre Steam por su cuenta ni envía o acepta nada por ti. Valve no la ha autorizado ni revisado, y Steam puede limitar las cuentas que usan herramientas de terceros: sin ella puedes hacer lo mismo a mano.</p>
 <h3>¿Es de Valve?</h3><p>No. SkinTandem es independiente y no tiene relación con Valve ni con Steam.</p>
 {DISCORD_URL&&<><h3>¿Dónde pregunto lo que no sale aquí?</h3><p>En nuestro <a href={DISCORD_URL} target="_blank" rel="noopener noreferrer">Discord</a>. Nadie de SkinTandem te pedirá allí contraseñas, tu clave de API ni tus skins.</p></>}
</>}
