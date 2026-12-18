# School On-Chain · Informes on-chain

**Blockchain intelligence. Evidence over speculation.**
Sin hype. Sin señales. Sin conclusiones sin demostrar.

Web con informes de trazabilidad on-chain pensados para que los entienda cualquiera: gráficos que se pueden pulsar, una ficha por cada dirección, cada cifra con su nivel de evidencia y todo el método a la vista.

- Web (GitHub Pages): https://schoolonchain-ux.github.io/
- Telegram: https://t.me/SchoolOnChainIntel
- X: [@School_On_Chain](https://x.com/School_On_Chain) · [@TRX_TRONSCHOOL](https://x.com/TRX_TRONSCHOOL)

## Informe publicado

**Caso Binance Hack · 29 oct 2026** — trazabilidad del robo en TRON y Ethereum (informe v0.7, datos hasta el 2-nov-2026 09:23 UTC).
Se lee de arriba abajo en 8 capítulos: lo esencial, cómo leer, el caso, dónde está el dinero, cómo se movió en TRON, a dónde salió, qué tan fiable es, y método y fuentes.

## Qué hay en este repositorio

| Carpeta | Contenido |
|---|---|
| `index.html`, `report.html`, `assets/` | La web (HTML, CSS y JavaScript sin servidor; gráficos con Chart.js y D3, copias locales en `assets/vendor/`). En pantallas anchas la portada lleva dos laterales (`assets/lados.js`): a la izquierda los artículos de Medium de School On-Chain rotando (`data/medium.json`), las descongelaciones de TRX de los próximos 7 días y los últimos bloqueos de Tether; a la derecha un comprobador rápido de bloqueos, la paridad de USDT/USDC/DAI/USDD, el estado de los casos y accesos a las demás herramientas. Todo sale de los ficheros de datos o de lecturas en vivo, con su hora; en pantallas normales y en el móvil esos bloques van debajo de los informes. |
| `reports/<informe>/` | Datos de cada informe: `data.json` (resumen), `detalle.json` (tablas de detalle), `libro/` (libro mayor completo: direcciones y movimientos) e `informe-completo.html` (el informe original). |
| `herramientas.html`, `data/` | Herramientas en vivo, ordenadas en cinco zonas (fichas arriba, enlaces antiguos como `#paridad-stablecoins` o `#desbloqueos` siguen funcionando): 1 Comprobar (bloqueo de Tether en 21 redes, cuenta o contrato, hackeos documentados en `data/incidentes-defi.json` y ficha), 2 Tether y stablecoins (últimos bloqueos, paridad y USDT0: `data/usdt0.json`), 3 Mi cartera (riesgo de un día, prueba de estrés con las mismas posiciones y coste de salida), 4 Mercado (precios, miedo y codicia) y 5 TRX y otras redes (antes «TRX en cifras»; calendario de descongelaciones `data/desbloqueos-trx.json`, reparto `data/reparto-trx.json` (con la lista de las mayores cuentas sin nombre y `data/direcciones-conocidas.json`, lo que dicen de cada dirección nuestros informes, con su fuente) y quema y emisión `data/quema-trx.json`, lecturas diarias de EquipoIA). Todo sin IA. Las consultas a TronGrid van en fila para no pasarse del límite. |
| `pares.html`, `assets/pares*.js`, `assets/pares.css` | «¿Qué rango pongo en mi pool?»: dos monedas, cierres diarios (Binance o DefiLlama), ratio, diez bandas de liquidez concentrada, correlación y los pools de la pareja (GeckoTerminal). Todo se calcula en el navegador, sin IA. Pruebas: `node --test tools/pares-calc.test.cjs tools/pares-pools.test.cjs`. |
| `fundamentales.html`, `assets/fundamentales.js`, `assets/fundamentales.css` | «Laboratorio de fundamentales» (desde el 10-nov-2026): escribes un token y el cuadro de mando se monta en el navegador con fuentes públicas (CoinGecko, DefiLlama con su texto de método, Coin Metrics comunidad, TronScan/TronGrid, ultrasound.money, GitHub): cinco tarjetas con minigráfico, gráfico de un año con cada serie en porcentaje sobre su primer día, tarta de a quién pertenece el token, la pregunta guía en cinco cifras, tabla por los seis pasos (economía del token → actividad y demanda → monetización → captura de valor → sostenibilidad → valoración y riesgo), tres relaciones entre métricas, múltiplos con sus cuatro etiquetas (numerador, denominador, periodo, beneficiario) y, aparte, las aplicaciones de su cadena. Compara hasta cuatro tokens en columnas (`?comparar=a,b`). Cada cifra, fila, punto y trozo se pulsa y lleva a su serie y a la respuesta en bruto de la fuente; lo que no hay gratis se dice. Sin nota ni recomendaciones. El único fichero diario es `data/fundamentales-indice.json` (token → cadena y protocolos de DefiLlama, cobertura de Coin Metrics y cambios de método o cobertura detectados comparando `data/fundamentales-metodos.json` con el del día anterior). |
| `datos.html` | «Datos y método»: de dónde sale cada cifra, cada cuánto se actualiza, qué se comprueba antes de publicarla y el estado (hora de lectura) de cada fichero diario. |
| `feed.xml`, `sitemap.xml`, `robots.txt` | RSS de novedades (lo genera el publicador diario; solo cambia si hay una novedad nueva), mapa del sitio y robots. |
| `tools/` | Herramientas para generar los datos de un informe nuevo (Node 18 o superior, sin dependencias). `tools/equipoia/` actualiza cada día el calendario, el reparto y la quema de TRX (desde el 10-nov-2026 con los últimos 400 días día a día), USDT0 (circulación, respaldo y lo que anota el vigilante), el seguimiento del caso Vaneck, la lista de artículos de Medium y el índice del Laboratorio de fundamentales (`fundamentales-indice.cjs`), y genera `feed.xml` (RSS) desde `data/novedades.json` (`data/medium.json`, leída de la lista pública `medium.com/feed/@SchoolOnChain`, que Medium no deja leer desde el navegador); necesita EquipoIA. `tools/equipoia/exportar-incidentes.cjs` (a mano, no diario) genera la lista fija de hackeos `data/incidentes-defi.json`. |
| `investigacion/` | El código, los documentos y la evidencia de la investigación, tal como estaban en el repositorio de trabajo. Ver abajo. |

### `investigacion/`

- `blockchain-investigator/`: generador del informe de trazabilidad y su libro mayor.
- `research/auditoria-adversarial-2026-10-31/`: el seguimiento por tramos (copias congeladas v03 de los tramos 5 y 6), las dos vías de pureza con su método y huellas SHA-256, las rondas de revisión adversarial y el informe entregado.
- `research/binance-0x5227-2026-10-30/`: datos y trazas de la investigación original.
- `research/polytrop-2026-11-03/`: cruce con las listas de Polytrop y la exportación de Arkham.
- `docs/`: informes, catálogo, grafos y artículos del caso.

**No incluido por tamaño o por ser borrador:** las lecturas en bruto de Etherscan (`resultados/eth-raw`, unos 390 MB), las carpetas de trabajo `tramo4`, `tramo5` y `tramo6` y las copias intermedias v01 y v02. Se pueden volver a leer de la cadena.
Los scripts guardan rutas absolutas de la máquina donde se ejecutaron (`C:/EquipoIA/...`); hay que ajustarlas para repetirlos en otro equipo.

## Cómo añadir un informe (para quien mantiene el sitio)

Solo pueden publicar en este repositorio las cuentas con permiso de escritura; cualquiera puede hacer un fork y probarlo en su copia.

```bash
node tools/add-report.mjs ruta/al/INFORME.html --slug mi-informe --titulo "Título corto" --resumen "Una frase" --caso "Nombre del caso"
git add . && git commit -m "Nuevo informe" && git push
```

El informe debe llevar sus datos en `window.DATOS` (el formato que produce `blockchain-investigator`). Después se publica solo con GitHub Pages.

## Aviso

Proyecto independiente. Las marcas de terceros que aparecen (Binance, TRON, Tether…) pertenecen a sus titulares; este sitio no está afiliado a ellas. Nada de lo publicado es consejo de inversión. Una dirección no es una persona: el informe sigue dinero entre direcciones y no identifica a nadie. Las cifras en dólares son estimaciones salvo donde se marcan como VERIFICADO.

## Mantenimiento

Antes de cada commit que cambie algo de `assets/`, ejecuta `node tools/version-assets.mjs`: añade a cada enlace de la web una huella del contenido (`?v=…`) para que nadie vea una versión vieja guardada en su navegador. Es idempotente.

## Novedades (desde el 4-nov-2026)

Cada vez que se publica o amplía un informe, una nota o una página, se añade una entrada en `data/novedades.json` (la más reciente primero: fecha UTC, caso, título de una línea y enlace). La portada muestra la lista general y la última actualización de cada caso; cada página de caso muestra las suyas. Lo que no esté en ese fichero no aparece como novedad.
