# recuperar-redes · «Recuperar de préstamos» en las redes distintas de TRON

Lector de la pestaña «Recuperar de préstamos» de `herramientas.html`: para cada mercado de préstamo (Aave, Kamino, Compound, Venus, Spark…) cuánto hay **depositado**, cuánto está **prestado** y cuánta **caja** queda (lo que podrían retirar los depositantes en ese momento). Escribe `data/recuperar-redes.json` de la web. JustLend (TRON) se lee en cadena aparte (`..\justlend-panel\`) y la página lo une.

## Es solo la primera capa
El panel de JustLend mira cuatro capas: caja, venta en un DEX, salida oficial y poderes del emisor del token. **Aquí solo se calcula la primera.** Las otras tres se estudiaron a mano para JustLend y no se pueden repetir en cientos de mercados sin inventar. La página lo dice.

## Qué hace
- Una sola petición a DefiLlama (`yields.llama.fi/poolsBorrow`) con todos los protocolos y redes. **Caja = depositado − prestado** (se calcula aquí; no se usa el «tvl» de la fuente).
- **Se descartan y se cuentan** (`descartados`): los mercados de menos de 1 M$ depositado; los que la fuente cuenta por garantía y deuda y no por lo que prestan los depositantes (`mintedCoin`: Morpho, Fluid, Frankencoin, Sky, Inverse FiRM…); JustLend (se lee en cadena); los incoherentes (prestado > depositado, o el «tvl» de la fuente no cuadra con depositado − prestado).
- **Morpho queda fuera**: su API propia sí da la liquidez de cada mercado, pero cualquiera puede crear mercados y entre los mayores salen algunos con cifras absurdas (decenas de miles de millones con todo prestado). Habría que filtrarlos uno a uno antes de publicarlos.

## Cómo se comprueba antes de publicar
- La caja de los mayores mercados de **Aave v3 en Ethereum** se compara con la de la **API propia de Aave**: si se separa más de un 25 % la fuente va atrasada y **no se publica** (en la prueba, 0,7 %). Solo prueba que la fuente está al día, no que cada protocolo esté bien.
- Hace falta un mínimo de 1.000 filas de la fuente, 150 mercados utilizables y 5.000 M$ depositados; si no, no se publica.
- Se publica si no hay nada o si pasaron 2,5 h desde la última lectura publicada.

## Ficheros
| Fichero | Qué es |
|---|---|
| `recuperar-redes.cjs` | el lector y la composición: `node recuperar-redes.cjs <salida.json> [--publicado data/recuperar-redes.json]` |
| `recuperar-redes.test.cjs` | 9 pruebas (`node --test recuperar-redes.test.cjs`); no usan Internet |

La renovación es `..\Actualizar-CifrasRedes.ps1 -Cual recuperar` (cada 6 h; se registra con `..\Registrar-Tareas-CifrasRedes.ps1`). Cuaderno: `..\logs\recuperar-redes.log.jsonl`.
