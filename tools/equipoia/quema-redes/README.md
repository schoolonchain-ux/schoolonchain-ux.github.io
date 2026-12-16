# quema-redes · «Quema y emisión» en las redes distintas de TRON

Lector de la pestaña «Quema y emisión» de `herramientas.html` para **Ethereum** (con historia: por trimestre y por año) y **Solana** (la foto de los últimos 30 días). TRON lo prepara aparte `quema-trx.cjs` (`data/quema-trx.json`); la página junta las tres. Escribe `data/quema-redes.json` de la web.

## Qué hace
- **Ethereum:** la oferta diaria sale de ultrasound.money (una serie con un punto a las 00:00 UTC desde el 6-ago-2021); la quema diaria, de los ingresos de DefiLlama (comisión base + blobs, en dólares) divididos por el precio diario de ETH. Emisión = lo que cambia la oferta de un día + lo quemado ese día; neto = cambio de la oferta.
- **Solana:** oferta y tasa de inflación del nodo público (`getSupply`, `getInflationRate`); la quema, de los ingresos de DefiLlama entre el precio de SOL. La **emisión de Solana es una estimación** (tasa × oferta) y la página lo dice.
- Solo lectura de servicios públicos y sin clave. No se envía ninguna transacción.

## Cómo se comprueba antes de publicar
- La quema acumulada calculada desde Londres se compara con la **exacta** de ultrasound.money (`burn-sums`): si se separa más de un 1 % **no se publica**. También se compara con la de la fusión y con los últimos 7 y 30 días; esos contrastes se enseñan en la página, incluida la diferencia de los 30 días entre dos fuentes (que no se ha podido explicar y se dice tal cual).
- Si en la serie de oferta de la fuente falta algún punto, el cambio del hueco se reparte a partes iguales y se anota; con más de 5 días de hueco la lectura no vale.
- **No se publican cifras de un solo día de Ethereum** porque la fuente corrige hacia atrás su serie de oferta (en una prueba, 75 puntos cambiaron hasta 1.350 ETH en 10 minutos): solo periodos de 30 días o más.
- Se publica si no hay nada publicado, si hay una red nueva, si hay un día nuevo cerrado o si pasan 24 h.

## Ficheros
| Fichero | Qué es |
|---|---|
| `quema-redes.cjs` | el lector y la composición: `node quema-redes.cjs <salida.json> [--publicado data/quema-redes.json]` (última línea: `{publicar, motivo, problemas}`) |
| `quema-redes.test.cjs` | 8 pruebas (`node --test quema-redes.test.cjs`); no usan Internet |

La renovación es `..\Actualizar-CifrasRedes.ps1 -Cual quema` (una vez al día; se registra con `..\Registrar-Tareas-CifrasRedes.ps1`). Cuaderno: `..\logs\quema-redes.log.jsonl`.

## Lo que NO hace
- No incluye BNB Chain: DefiLlama solo cuenta el 10 % de gas que se quema en cada bloque, no la quema trimestral automática, y la cifra sería falsa.
- No da la quema de un día suelto de Ethereum (ver arriba).
