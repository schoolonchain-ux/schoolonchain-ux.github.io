# liquidez-redes · «Cuánto cuesta vender» en las redes distintas de TRON

Lector de la ficha «Cuánto cuesta vender» de `herramientas.html` para **Ethereum, Base, Arbitrum, BNB Chain y Solana** (TRON lo calcula `..\liquidez-sunswap\`, pool a pool). Escribe `data/liquidez-redes.json` de la web.

## Qué hace
Para cada moneda de `redes.json` (32 en total) pregunta, para 13 importes (de 100 $ a 10 M$), cuánto devolvería venderla por la moneda estable de su red (USDC):

- **Ethereum, Base, Arbitrum y BNB Chain:** a **ParaSwap** y a **KyberSwap** (dos agregadores independientes). De cada importe se usa la mejor cotización y se anota la otra (`otras`).
- **Solana:** solo a **Jupiter** (no hay otro agregador libre que la cubra; DFlow, Titan y OpenOcean no sirven).
- El importe se valora al precio de referencia de **DefiLlama** (que también da los decimales).
- Solo lectura de servicios públicos y sin clave. KyberSwap pide un identificador de cliente: se envía `web-liquidez` (genérico, sin datos de nadie). No se envía ninguna transacción.

Es una **cotización**, no una simulación propia: no se contrasta con los contratos como en TRON. Los repartos por plataforma son los nombres que da cada servicio (algunos son creadores de mercado privados).

## Ficheros
| Fichero | Qué es |
|---|---|
| `redes.json` | redes, monedas (con su dirección), moneda estable, fuentes, explorador y los 13 importes |
| `urls.js` | construye la consulta exacta a cada servicio; la página usa **la misma copia** (`assets/liquidez-redes-urls.js`, una prueba comprueba que son idénticas) para que cada cifra enlace a la consulta |
| `fuentes.cjs` | cliente HTTP (pausa entre peticiones, reintentos) y lectores de ParaSwap, KyberSwap y Jupiter |
| `curvas.cjs` | convierte las respuestas en la curva de cada moneda (mejor cotización por importe, «sin mercado», referencia dudosa) |
| `liquidez-redes.cjs` | el lector: `node liquidez-redes.cjs <salida.json>` (unos 8-10 min) |
| `decidir.cjs` | decide qué se publica: `node decidir.cjs <nuevo> [publicado] [--previa f] [--salida resultado.json]` |
| `liquidez-redes.test.cjs` | 23 pruebas (`node --test liquidez-redes.test.cjs`); no usan Internet |

La renovación horaria es `..\Actualizar-LiquidezRedes.ps1` (tarea de Windows en el minuto :30, `..\Registrar-Tarea-LiquidezRedes.ps1`). Cuaderno: `..\logs\liquidez-redes.log.jsonl`.

## Reglas
- **Cada red se juzga por separado.** Una red con la lectura incompleta o dudosa (sin precio de referencia, referencia que los agregadores valoran más de un 25 % distinta, ninguna fuente que contestase) **no se publica**: conserva su lectura anterior marcada `heredado` y con su propia fecha, y la página avisa de las horas que tiene. `generado` del fichero es el de la red MÁS antigua (así el vigilante avisa si alguna se queda atrás).
- Una moneda **sin mercado** (1.000 $ cuestan un 10 % o más) solo se publica cuando la lectura de la hora anterior lo confirma.
- Se publica si no hay nada publicado, si hay una red o una moneda que ya se lee bien y todavía no está publicada, si cambia algún veredicto «Sí/Caro/No» (con un cambio de coste de al menos 0,4 puntos) y han pasado 1,5 h, o si pasan 2,5 h desde la última publicación.
- **Importes sin lectura ≠ «no cabe»**: si un servicio falla o se agota su tiempo, ese importe queda «sin leer» (la página dice «Sin dato») y se reintenta en la siguiente lectura. Un servicio que dice «sin ruta» con 10.000 $ o más (pérdida de más del 90 %, ruta inexistente o por encima de su máximo) no vuelve a ser preguntado por los importes mayores de esa moneda (se anotan como «sin ruta» inferido).
- Cada red lleva `lecturas` por servicio (`ok`, `sinruta`, `error`, `total`) y la página lo cuenta («KyberSwap respondió en 99 de 104 consultas»).

## Lo que se midió (16-dic-2026)
- **Tiempos:** 8-12 min por lectura completa. KyberSwap en Ethereum contesta «service temporarily overloaded» (503, en 0,1 s) a muchas consultas y las que salen tardan 3-9 s; por eso reintenta pronto (1-4 s), usa dos consultas a la vez por red con la pausa de 0,6 s entre salidas (común a todas las redes) y tiene un tope de 12 min por red. Cada red de KyberSwap va por su propio carril y a la vez que las demás: el 16-dic, con una sola cola, el tope de tiempo cortó las últimas consultas, que eran las de BNB Chain, y esa red no se publicó (la causa se encontró en el reparto de turnos y se arregló; hay una prueba que lo reproduce). Con tres consultas a la vez KyberSwap contesta 429 (demasiadas peticiones). OpenOcean contesta en 0,5 s pero daba peores cotizaciones que ParaSwap y KyberSwap en todos los casos probados, así que no se usa.
- **Segunda fuente:** de 325 importes en redes de tipo Ethereum, KyberSwap dio la mejor cotización en 216 y ParaSwap en 109. Con 10 M$ de WETH en Arbitrum ParaSwap daba 3,3 M$ y KyberSwap 4,4 M$.
- **Interpolación:** 36 importes intermedios (20 mil, 150 mil y 2 M$ en 12 monedas) frente a una lectura nueva: con costes menores del 5 %, diferencia mediana 0,15 puntos (p90 0,41; máx. 1,35); con costes altos hasta 6,9 puntos. Dos lecturas completas con 20 minutos de diferencia difieren, en costes menores del 5 %, 0,15 puntos de mediana (máx. 1,54): por debajo de ~0,3 % no hay diferencias significativas.
- **Jupiter** falla de forma estable con importes concretos (p. ej. JUP con 1 M$: «la ruta no consume todo el importe») aunque los vecinos funcionen: ese importe sale «Sin dato».

## Qué NO hace
No simula pools, no contrasta con contratos, no usa mercados de futuros ni libros de órdenes (Hyperliquid, dYdX, GMX, Drift, Vertex quedan fuera: no miden vender la moneda), no cubre 1inch (pide clave) y Lifinity ya no sale en las rutas de Jupiter.

Para añadir una moneda o una red: `redes.json` (dirección verificada contra DefiLlama), pasar las pruebas y comprobar una lectura real.
