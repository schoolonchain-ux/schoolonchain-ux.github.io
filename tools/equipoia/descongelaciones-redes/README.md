# descongelaciones-redes · «Descongelaciones» en las redes distintas de TRON

Lector de la pestaña «Descongelaciones» de `herramientas.html` para **Ethereum, Cosmos Hub, Avalanche y Solana**. TRON lo prepara aparte `actualizar-desbloqueos.cjs` (`data/desbloqueos-trx.json`). Escribe `data/descongelaciones-redes.json` de la web.

Cada red «sale» de una forma distinta y el fichero lo dice (`tipo`): no se mezclan como si fueran lo mismo.

| Red | Tipo | Qué se lee |
|---|---|---|
| Ethereum | cola de salida | validadores con salida pedida (nodo de consenso público) y los que ya pueden retirar; fecha = época de retirada pasada a día UTC; grupos por dirección de retirada (los 10 mayores, con enlace al explorador) |
| Cosmos Hub | cola de desvinculación | todas las desvinculaciones en curso de todos los validadores (`completion_time`); el plazo sale de `/params` |
| Avalanche | fin de bloqueo | no hay cola: cada validador y cada delegación tiene una fecha de fin fijada de antemano; **no es una salida segura** (muchos renuevan) |
| Solana | enfriamiento | solo se publican totales por época (historial de stake): cuánto se enfría; no hay lista por cuenta; fechas aproximadas (época ≈ 25,7 h medida) |

## Cómo se comprueba antes de publicar
- **Ethereum** se lee en **dos nodos independientes** y se compara el total en cola: si se separan más de un 1 % **la red no se publica** (en la prueba: 65.641 frente a 65.642 validadores). El total en staking sale de ultrasound.money.
- **Avalanche**: los delegadores de cada validador se suman y se comparan con el `delegatorWeight` **de esa misma respuesta**; si no cuadran, no se publica.
- Cosmos Hub necesita al menos 50 validadores; si falla el servidor principal se usa el de reserva.
- **Cada red se juzga por separado**: si una falla se conserva su lectura anterior con su fecha (`heredado`) y la página lo avisa.
- Se publica si no hay nada, si hay red nueva o si pasaron 5 h desde la última lectura publicada.
- Los precios para valorar en dólares salen de DefiLlama (`coins.llama.fi`).

## Ficheros
| Fichero | Qué es |
|---|---|
| `descongelaciones-redes.cjs` | el lector y la composición: `node descongelaciones-redes.cjs <salida.json> [--publicado data/descongelaciones-redes.json]` (unos 20 s; Ethereum baja unos 30 MB) |
| `descongelaciones-redes.test.cjs` | 8 pruebas (`node --test descongelaciones-redes.test.cjs`); no usan Internet |

La renovación es `..\Actualizar-CifrasRedes.ps1 -Cual descongelaciones` (cada 6 h; se registra con `..\Registrar-Tareas-CifrasRedes.ps1`). Cuaderno: `..\logs\descongelaciones-redes.log.jsonl`.

## Lección de cuota
El servidor oficial de Avalanche (`api.avax.network`) te corta una hora (HTTP 429) si le pides cientos de consultas seguidas. Se usa primero un servidor público con más margen y el oficial queda de reserva.
