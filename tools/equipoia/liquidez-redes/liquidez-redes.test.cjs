'use strict';
// Pruebas de «Cuánto cuesta vender» (otras redes): direcciones de consulta, lectura de las respuestas de los agregadores (con respuestas guardadas), mejor de dos fuentes,
// fallos de una fuente, y las reglas de decidir.cjs. Sin red: nada de esto llama a servicios de verdad.   Uso: node --test liquidez-redes.test.cjs
const test = require('node:test'); const assert = require('node:assert/strict'); const fs = require('fs'); const path = require('path');
const URLS = require('./urls.js'), F = require('./fuentes.cjs'), C = require('./curvas.cjs'), { leer } = require('./liquidez-redes.cjs'), { decidir, validaRed } = require('./decidir.cjs');

const ETH = { id: 'ethereum', nombre: 'Ethereum', chainId: 1, llama: 'ethereum', estable: { direccion: '0xUSDC', decimales: 6 } };
const BSC = { ...ETH, id: 'bsc', chainId: 56, llama: 'bsc', estable: { direccion: '0xUSDC', decimales: 18 } };
const SOL = { id: 'solana', nombre: 'Solana', chainId: null, llama: 'solana', estable: { direccion: 'USDCmint', decimales: 6 } };

test('direcciones: cada servicio lleva red, importe y decimales; KyberSwap llama «bsc» a BNB Chain; la página usa el mismo fichero', () => {
  const tok = { direccion: '0xWETH', decimales: 18 };
  const p = URLS.paraswap(ETH, tok, '1000000000000000000');
  assert.match(p, /^https:\/\/api\.paraswap\.io\/prices\?srcToken=0xWETH&destToken=0xUSDC&amount=1000000000000000000&srcDecimals=18&destDecimals=6&side=SELL&network=1&maxImpact=90$/);
  assert.match(URLS.kyber(BSC, tok, '5'), /aggregator-api\.kyberswap\.com\/bsc\/api\/v1\/routes\?tokenIn=0xWETH&tokenOut=0xUSDC&amountIn=5$/);
  assert.match(URLS.jupiter(SOL, { direccion: 'SOLmint', decimales: 9 }, '7'), /lite-api\.jup\.ag\/swap\/v1\/quote\?inputMint=SOLmint&outputMint=USDCmint&amount=7&slippageBps=50$/);
  assert.equal(URLS.precios(ETH, ['0xA', '0xB']), 'https://coins.llama.fi/prices/current/ethereum:0xA,ethereum:0xB');
  // la copia que carga la página debe ser idéntica; se busca junto al borrador de la web (EquipoIA) o en la raíz de la web (copia de transparencia en tools/equipoia/liquidez-redes)
  const web = [path.join(__dirname, '..', 'borrador-pares', 'assets', 'liquidez-redes-urls.js'), path.join(__dirname, '..', '..', '..', 'assets', 'liquidez-redes-urls.js')].find((p) => fs.existsSync(p));
  if (web) assert.equal(fs.readFileSync(web, 'utf8'), fs.readFileSync(path.join(__dirname, 'urls.js'), 'utf8'), 'la copia de la web debe ser idéntica');
});

test('cantidad en unidad mínima: sin notación científica y de vuelta da el importe', () => {
  for (const [usd, precio, dec] of [[100, 44246.2, 8], [1e7, 3.4953975e-6, 18], [1000, 1392.42, 18], [5e6, 1.8e-6, 5], [250000, 55.25, 9]]) {
    const b = C.brutoDe(usd, precio, dec); assert.match(b, /^\d+$/);
    assert.ok(Math.abs(Number(b) / 10 ** dec * precio / usd - 1) < 1e-6, usd + ' $ a ' + precio);
  }
});

test('ParaSwap: cotización, reparto, «sin ruta» y fallos', () => {
  const ok = F.leerParaSwap({ status: 200, json: { priceRoute: { destAmount: '997934000000', srcUSD: '1000.5', bestRoute: [{ percent: 100, swaps: [{ swapExchanges: [{ exchange: 'UniswapV3', percent: 60 }, { exchange: 'titan', percent: 40 }] }] }] } } }, ETH);
  assert.equal(ok.estado, 'ok'); assert.equal(ok.salida, 997934); assert.equal(ok.usdEntrada, 1000.5); assert.deepEqual(ok.partes, [['Uniswap V3', 0.6], ['titan', 0.4]]);
  assert.equal(F.leerParaSwap({ status: 400, json: { error: 'ESTIMATED_LOSS_GREATER_THAN_MAX_IMPACT' } }, ETH).estado, 'sinruta');
  assert.equal(F.leerParaSwap({ status: 400, json: { error: 'Bad USD price' } }, ETH).estado, 'error');
  assert.equal(F.leerParaSwap({ status: 0, json: null, texto: 'ECONNRESET' }, ETH).estado, 'error');
  assert.equal(F.leerParaSwap({ status: 200, json: { priceRoute: {} } }, ETH).estado, 'error', 'una respuesta sin importe no es una cotización');
});

test('KyberSwap: cotización con reparto por caminos, «sin ruta» (4008/4009) y fallos', () => {
  const rs = { tokenIn: '0xAAA', amountIn: '1000000000000000000', amountOut: '1385000000', amountInUsd: '1390.1', route: [[{ swapAmount: '600000000000000000', exchange: 'uniswapv3', tokenIn: '0xaaa' }], [{ swapAmount: '400000000000000000', exchange: 'curve', tokenIn: '0xAAA' }], [{ exchange: 'x', swapAmount: '400000000000000000', tokenIn: '0xBBB' }]] };
  const ok = F.leerKyber({ status: 200, json: { data: { routeSummary: rs } } }, ETH);
  assert.equal(ok.estado, 'ok'); assert.equal(ok.salida, 1385); assert.equal(ok.usdEntrada, 1390.1);
  assert.deepEqual(ok.partes, [['Uniswap V3', 0.6], ['curve', 0.4]], 'solo el primer salto de cada camino (el segundo, «x», no cuenta)');
  assert.equal(F.leerKyber({ status: 400, json: { code: 4009, message: 'amountIn is greater than max allowed' } }, ETH).estado, 'sinruta');
  assert.equal(F.leerKyber({ status: 400, json: { code: 4008, message: 'route not found' } }, ETH).estado, 'sinruta');
  assert.equal(F.leerKyber({ status: 400, json: { code: 4001, message: 'invalid token' } }, ETH).estado, 'error');
});

test('Jupiter: cotización, «sin ruta» y el error de simulación (que NO es «no cabe»)', () => {
  const ok = F.leerJupiter({ status: 200, json: { inputMint: 'SOLmint', outAmount: '55277000000', routePlan: [{ percent: 70, swapInfo: { label: 'Meteora DLMM', inputMint: 'SOLmint' } }, { percent: 30, swapInfo: { label: 'Raydium', inputMint: 'SOLmint' } }, { percent: 100, swapInfo: { label: 'Orca', inputMint: 'OTRA' } }] } }, SOL);
  assert.equal(ok.salida, 55277); assert.deepEqual(ok.partes, [['Meteora DLMM', 0.7], ['Raydium', 0.3]]); assert.equal(ok.usdEntrada, null);
  assert.equal(F.leerJupiter({ status: 400, json: { error: 'No routes found', errorCode: 'NO_ROUTES_FOUND' } }, SOL).estado, 'sinruta');
  assert.equal(F.leerJupiter({ status: 400, json: { error: 'The route plan does not consume all the amount, please lower the amount' } }, SOL).estado, 'error');
});

test('reparto: los 5 mayores y «otras» con el resto', () => {
  const m = new Map([['a', 40], ['b', 20], ['c', 10], ['d', 10], ['e', 8], ['f', 6], ['g', 6]]);
  const r = F.resumeReparto(m); assert.equal(r.length, 6); assert.deepEqual(r[5], ['otras', 0.12]); assert.equal(r[0][0], 'a');
});

test('punto de la curva: gana la fuente que más da y se anota la otra; «sin ruta» solo si todas lo dicen; el resto no es «no cabe»', () => {
  const A = { estado: 'ok', salida: 980, partes: [['u', 1]] }, B = { estado: 'ok', salida: 990, partes: [['v', 1]] }, S = { estado: 'sinruta' }, E = { estado: 'error' };
  const f = ['ParaSwap', 'KyberSwap'];
  let p = C.puntoDe(1000, '5', { ParaSwap: A, KyberSwap: B }, f);
  assert.equal(p.fuente, 'KyberSwap'); assert.equal(p.salidaUsdt, 990); assert.equal(p.costePct, 1); assert.deepEqual(p.otras, { ParaSwap: 980 }); assert.deepEqual(p.partes, [['v', 1]]);
  p = C.puntoDe(1000, '5', { ParaSwap: A, KyberSwap: E }, f); assert.equal(p.fuente, 'ParaSwap'); assert.deepEqual(p.otras, { KyberSwap: null });
  p = C.puntoDe(1000, '5', { ParaSwap: S, KyberSwap: S }, f); assert.equal(p.salidaUsdt, null); assert.equal(p.motivo, 'sin ruta');
  assert.equal(C.puntoDe(1000, '5', { ParaSwap: S, KyberSwap: E }, f), null, 'una dice que no cabe y la otra falló: no se sabe');
  assert.equal(C.puntoDe(1000, '5', { ParaSwap: E }, f), null, 'una fuente sin lectura cuenta como fallo');
  p = C.puntoDe(1000, '5', { ParaSwap: { estado: 'ok', salida: 1003, partes: [] }, KyberSwap: S }, f); assert.equal(p.costePct, 0, 'si se recibe más que el importe, el coste es 0');
});

test('ficha de la moneda: sin mercado si 1.000 $ cuestan 10 % o más; referencia dudosa si los agregadores la valoran muy distinta', () => {
  const info = { precio: 2, decimales: 18 }, f = ['ParaSwap'];
  const mk = (sal1000, usdEntrada) => ({ 100: { bruto: '1', resultados: { ParaSwap: { estado: 'ok', salida: 99, partes: [] } } }, 1000: { bruto: '2', resultados: { ParaSwap: { estado: 'ok', salida: sal1000, partes: [], usdEntrada } } } });
  let t = C.armarToken({ simbolo: 'T', direccion: '0x1' }, info, [100, 1000], mk(990, 1001), f); assert.equal(t.sinMercado, false); assert.equal(t.referenciaDudosa, false); assert.deepEqual(t.sinLeer, []);
  t = C.armarToken({ simbolo: 'T', direccion: '0x1' }, info, [100, 1000], mk(850, 1001), f); assert.equal(t.sinMercado, true);
  t = C.armarToken({ simbolo: 'T', direccion: '0x1' }, info, [100, 1000], mk(990, 1500), f); assert.equal(t.referenciaDudosa, true);
  t = C.armarToken({ simbolo: 'T', direccion: '0x1' }, info, [100, 1000, 5000], mk(990, 1001), f); assert.deepEqual(t.sinLeer, [5000], 'un importe que no se pidió queda «sin leer»');
});

// ---- el lector completo, con servicios de mentira ----
const CFG = { tamanosUsd: [100, 500, 1000, 5000, 10000, 50000], redes: [{ ...ETH, fuentes: ['ParaSwap', 'KyberSwap'], estable: { simbolo: 'USDC', direccion: '0xUSDC', decimales: 6 }, explorador: { url: 'x/', nombre: 'X' }, tokens: [{ simbolo: 'AAA', direccion: '0xAAA' }, { simbolo: 'BBB', direccion: '0xBBB' }] }] };
const llama = async () => ({ status: 200, json: { coins: { 'ethereum:0xAAA': { price: 2, decimals: 18, symbol: 'AAA', confidence: 0.99 }, 'ethereum:0xBBB': { price: 0.5, decimals: 8, symbol: 'BBB', confidence: 0.99 } } }, texto: '' });
const cotiza = (fraccion) => async (url) => { const m = /amount=(\d+)/.exec(url) || /amountIn=(\d+)/.exec(url), dec = /srcDecimals=(\d+)/.exec(url), tokenB = /0xBBB/.test(url); const unidades = Number(m[1]) / 10 ** (dec ? Number(dec[1]) : (tokenB ? 8 : 18)); const usd = unidades * (tokenB ? 0.5 : 2); const salida = Math.round(usd * fraccion * 1e6);
  return url.includes('paraswap') ? { status: 200, json: { priceRoute: { destAmount: String(salida), srcUSD: String(usd), bestRoute: [{ percent: 100, swaps: [{ swapExchanges: [{ exchange: 'UniswapV3', percent: 100 }] }] }] } }, texto: '' }
    : { status: 200, json: { data: { routeSummary: { amountIn: m[1], amountOut: String(salida), amountInUsd: String(usd), route: [[{ swapAmount: m[1], exchange: 'curve' }]] } } }, texto: '' }; };
const caida = async () => ({ status: 0, json: null, texto: 'ECONNRESET' });

test('lector: dos fuentes que responden dan la mejor de cada importe y todas las monedas', async () => {
  const d = await leer(CFG, { DefiLlama: llama, ParaSwap: cotiza(0.99), KyberSwap: cotiza(0.995) }, { ahora: () => Date.UTC(2026, 11, 16, 10) });
  const r = d.redes[0]; assert.equal(d.version, 2); assert.equal(r.tokens.length, 2); assert.deepEqual(r.fuentesCaidas, []);
  for (const t of r.tokens) { assert.equal(t.curva.length, 6); assert.deepEqual(t.sinLeer, []); assert.equal(t.sinMercado, false); for (const p of t.curva) { assert.equal(p.fuente, 'KyberSwap'); assert.equal(p.costePct, 0.5); assert.ok(p.otras.ParaSwap > 0); } }
  assert.deepEqual(validaRed(r, CFG.redes[0]), []);
});

test('lector: si una fuente cae, la otra basta; si caen las dos, los importes quedan «sin leer» y la red no es válida', async () => {
  const una = await leer(CFG, { DefiLlama: llama, ParaSwap: caida, KyberSwap: cotiza(0.995) }, { ahora: () => 1 });
  assert.deepEqual(una.redes[0].fuentesCaidas, ['ParaSwap']); assert.equal(una.redes[0].tokens[0].curva[0].fuente, 'KyberSwap'); assert.equal(una.redes[0].tokens[0].curva[0].otras.ParaSwap, null);
  assert.deepEqual(validaRed(una.redes[0], CFG.redes[0]), []);
  const dos = await leer(CFG, { DefiLlama: llama, ParaSwap: caida, KyberSwap: caida }, { ahora: () => 1 });
  assert.equal(dos.redes[0].tokens[0].curva.length, 0); assert.equal(dos.redes[0].tokens[0].sinLeer.length, 6); assert.deepEqual(dos.redes[0].fuentesCaidas, ['ParaSwap', 'KyberSwap']);
  assert.ok(validaRed(dos.redes[0], CFG.redes[0]).length > 0);
});

test('lector: sin precio de referencia no se inventa nada', async () => {
  const d = await leer(CFG, { DefiLlama: async () => ({ status: 503, json: null, texto: 'caído' }), ParaSwap: cotiza(1), KyberSwap: cotiza(1) }, { ahora: () => 1 });
  assert.equal(d.redes[0].tokens.length, 0); assert.match(d.redes[0].errores[0], /DefiLlama/); assert.ok(validaRed(d.redes[0], CFG.redes[0]).length > 0);
});

// ---- decidir ----
const CD = { redes: [{ id: 'a', nombre: 'Red A', fuentes: ['X', 'Y'], tokens: [{ simbolo: 'T1' }, { simbolo: 'T2' }] }, { id: 'b', nombre: 'Red B', fuentes: ['X'], tokens: [{ simbolo: 'T3' }] }] };
const TAM = [100, 1000, 1e4, 1e5, 1e6, 1e7];
const curva = (coste) => TAM.map((usd) => { const c = coste(usd); return { usd, bruto: '1', salidaUsdt: Math.round(usd * (1 - c / 100) * 100) / 100, costePct: c, ruta: 'agregador', fuente: 'X', otras: {}, partes: [] }; });
const barata = () => curva(() => 0.05), sube = () => curva((u) => (u >= 1e7 ? 3 : 0.05));
const ficha = (s, c = barata, extra = {}) => ({ simbolo: s, direccion: '0x' + s, decimales: 18, precioReferencia: 1, curva: c(), sinLeer: [], sinMercado: false, referenciaDudosa: false, desvioReferencia: 0.01, ...extra });
const bloque = (id, simbolos, gen, mod = {}) => ({ id, nombre: id, fuentes: id === 'a' ? ['X', 'Y'] : ['X'], fuentesCaidas: [], generado: gen, tokens: simbolos.map((s) => ficha(s)), errores: [], ...mod });
const lectura = (gen, bs) => ({ version: 2, generado: gen, tamanosUsd: TAM, redes: bs, segundos: 100 });
const T = (h) => new Date(Date.UTC(2026, 11, 16, 12) - h * 36e5).toISOString(), AHORA = Date.UTC(2026, 11, 16, 12);
const buena = (gen) => lectura(gen, [bloque('a', ['T1', 'T2'], gen), bloque('b', ['T3'], gen)]);

test('decidir: la primera lectura válida se publica; una lectura sin formato no', () => {
  const d = decidir(buena(T(0)), null, AHORA, null, CD); assert.equal(d.publicar, true); assert.equal(d.resultado.redes.length, 2); assert.equal(d.resultado.generado, T(0));
  assert.equal(decidir({ version: 1 }, null, AHORA, null, CD).publicar, false);
});
test('decidir: sin cambios y con publicación reciente no se publica; a las 2,5 h sí', () => {
  assert.equal(decidir(buena(T(0)), buena(T(0.8)), AHORA, null, CD).publicar, false);
  const d = decidir(buena(T(0)), buena(T(2.6)), AHORA, null, CD); assert.equal(d.publicar, true); assert.match(d.motivo, /2\.6 h/);
});
test('decidir: un cambio de veredicto se publica si han pasado 1,5 h o más, y no antes', () => {
  const pub = (h) => lectura(T(h), [bloque('a', ['T1', 'T2'], T(h)), bloque('b', ['T3'], T(h))]);
  const nueva = lectura(T(0), [bloque('a', ['T1', 'T2'], T(0), { tokens: [ficha('T1', sube), ficha('T2')] }), bloque('b', ['T3'], T(0))]);
  assert.equal(decidir(nueva, pub(1), AHORA, null, CD).publicar, false);
  const d = decidir(nueva, pub(2), AHORA, null, CD); assert.equal(d.publicar, true); assert.ok(d.cambios.some((c) => c.startsWith('a:T1 · 10000000 $')), d.cambios.join('|'));
});
test('decidir: una red que falla conserva su lectura anterior («heredado», con su fecha) y las demás se publican', () => {
  const pub = lectura(T(3), [bloque('a', ['T1', 'T2'], T(3)), bloque('b', ['T3'], T(3))]);
  const nueva = lectura(T(0), [bloque('a', ['T1', 'T2'], T(0), { tokens: [ficha('T1', barata, { sinLeer: [1000] }), ficha('T2')] }), bloque('b', ['T3'], T(0))]);
  const d = decidir(nueva, pub, AHORA, null, CD); assert.equal(d.publicar, true);
  const a = d.resultado.redes.find((r) => r.id === 'a'), b = d.resultado.redes.find((r) => r.id === 'b');
  assert.equal(a.heredado, true); assert.equal(a.generado, T(3)); assert.equal(b.generado, T(0)); assert.equal(b.heredado, undefined);
  assert.equal(d.resultado.generado, T(3), 'la fecha del fichero es la de la red más antigua'); assert.equal(d.resultado.ultimaLectura, T(0));
  assert.match(d.problemas[0], /Red A.*T1.*1\.000 \$/);
});
test('decidir: una red o una moneda que ya se lee bien y aún no está publicada se publica sin esperar (el 16-dic BNB Chain quedó fuera y la regla de las 1,5 h la habría dejado así)', () => {
  const nuevo = buena(T(0.2));
  const sinB = lectura(T(0.5), [bloque('a', ['T1', 'T2'], T(0.5))]);
  const r1 = decidir(nuevo, sinB, AHORA, null, CD); assert.equal(r1.publicar, true); assert.match(r1.motivo, /todavía sin publicar: Red B/);
  const todo = decidir(nuevo, buena(T(0.5)), AHORA, null, CD); assert.equal(todo.publicar, false, 'con todo ya publicado y sin cambios no se vuelve a publicar');
  const sinMon = lectura(T(0.5), [bloque('a', ['T1'], T(0.5)), bloque('b', ['T3'], T(0.5))]);
  const r3 = decidir(nuevo, sinMon, AHORA, null, CD); assert.equal(r3.publicar, true); assert.match(r3.motivo, /Red A · T2/);
});

test('decidir: si ninguna red se lee bien no se publica nada', () => {
  const mala = lectura(T(0), [bloque('a', ['T1'], T(0)), bloque('b', ['T3'], T(0), { errores: ['precios de referencia: caído'] })]);
  const d = decidir(mala, buena(T(5)), AHORA, null, CD); assert.equal(d.publicar, false); assert.equal(d.resultado, null); assert.match(d.motivo, /ninguna red/);
});
test('decidir: una red nueva (sin lectura publicada) que falla no aparece; con referencia dudosa tampoco es válida', () => {
  const nueva = lectura(T(0), [bloque('a', ['T1', 'T2'], T(0)), bloque('b', ['T3'], T(0), { tokens: [ficha('T3', barata, { referenciaDudosa: true, desvioReferencia: 0.4 })] })]);
  const d = decidir(nueva, null, AHORA, null, CD); assert.equal(d.resultado.redes.length, 1); assert.match(d.problemas[0], /dudosa.*40 %/);
});
test('decidir: perder el mercado solo se publica con dos lecturas completas que lo repiten', () => {
  const pub = lectura(T(2), [bloque('a', ['T1', 'T2'], T(2)), bloque('b', ['T3'], T(2))]);
  const sinM = (gen) => lectura(gen, [bloque('a', ['T1', 'T2'], gen, { tokens: [ficha('T1', () => curva(() => 90), { sinMercado: true }), ficha('T2')] }), bloque('b', ['T3'], gen)]);
  let d = decidir(sinM(T(0)), pub, AHORA, null, CD); assert.equal(d.publicar, false, 'con una sola lectura no cambia nada publicable: T1 conserva su ficha anterior');
  assert.deepEqual(d.pendientes, ['Red A · T1']); const t1 = d.resultado.redes[0].tokens.find((t) => t.simbolo === 'T1'); assert.equal(t1.sinMercado, false); assert.equal(t1.generado, T(2));
  d = decidir(sinM(T(0)), pub, AHORA, sinM(T(1)), CD); assert.deepEqual(d.pendientes, []); assert.ok(d.cambios.some((c) => /T1: ha perdido su mercado/.test(c)));
  assert.equal(d.resultado.redes[0].tokens.find((t) => t.simbolo === 'T1').sinMercado, true);
  d = decidir(sinM(T(0)), pub, AHORA, sinM(T(0.05)), CD); assert.deepEqual(d.pendientes, ['Red A · T1'], 'una lectura de hace 3 minutos no cuenta como independiente');
});

test('lector: poda (a una fuente que dice «sin ruta» con 10.000 $ o más no se le preguntan los importes mayores) y recuento por fuente', async () => {
  const preguntas = []; const cfg = { ...CFG, tamanosUsd: [100, 1000, 10000, 100000, 1000000] };
  const sinRutaDesde10k = async (url) => { const r = await cotiza(0.99)(url); const m = /amount=(\d+)/.exec(url) || /amountIn=(\d+)/.exec(url), dec = /srcDecimals=(\d+)/.exec(url), tokenB = /0xBBB/.test(url); const usd = (Number(m[1]) / 10 ** (dec ? Number(dec[1]) : (tokenB ? 8 : 18))) * (tokenB ? 0.5 : 2); preguntas.push(Math.round(usd)); return usd >= 9000 && /paraswap/.test(url) ? { status: 400, json: { error: 'ESTIMATED_LOSS_GREATER_THAN_MAX_IMPACT' }, texto: '' } : r; };
  const d = await leer(cfg, { DefiLlama: llama, ParaSwap: sinRutaDesde10k, KyberSwap: caida }, { ahora: () => 1 });
  const r = d.redes[0]; assert.deepEqual(r.lecturas.ParaSwap, { ok: 4, sinruta: 6, error: 0, total: 10 }); assert.deepEqual(r.lecturas.KyberSwap, { ok: 0, sinruta: 0, error: 10, total: 10 });
  assert.deepEqual(r.fuentesCaidas, ['KyberSwap']);
  assert.equal(preguntas.filter((u) => u >= 9000).length, 2, 'solo se pregunta 10.000 $ una vez por moneda; 100.000 y 1.000.000 se infieren');
  assert.equal(r.tokens[0].sinLeer.length, 3, 'mayores de 10.000 $: ParaSwap dice «sin ruta» pero KyberSwap no se pudo leer → sin leer, no «no cabe»');
});

test('lector: cada red de KyberSwap va por su carril; una red lenta agota SU tiempo sin cortar a las demás (así se quedó sin leer BNB Chain el 16-dic)', async () => {
  let reloj = 0; const ahora = () => reloj, avisos = [];
  const llamaDos = async () => ({ status: 200, json: { coins: { 'ethereum:0xAAA': { price: 2, decimals: 18, symbol: 'AAA', confidence: 0.99 }, 'ethereum:0xBBB': { price: 0.5, decimals: 8, symbol: 'BBB', confidence: 0.99 }, 'bsc:0xAAA': { price: 2, decimals: 18, symbol: 'AAA', confidence: 0.99 }, 'bsc:0xBBB': { price: 0.5, decimals: 8, symbol: 'BBB', confidence: 0.99 } } }, texto: '' });
  const comun = { explorador: { url: 'x/', nombre: 'X' }, fuentes: ['KyberSwap'], tokens: [{ simbolo: 'AAA', direccion: '0xAAA' }, { simbolo: 'BBB', direccion: '0xBBB' }] };
  const cfg = { tamanosUsd: [100, 500, 1000, 5000, 10000, 50000], redes: [{ ...ETH, ...comun }, { ...BSC, ...comun }] };
  // Ethereum tarda: cada consulta suma 4 minutos de reloj (tope de 10): solo caben 4 de las 12. BNB Chain responde al momento y debe leerse entera.
  const kyber = async (url) => { if (url.includes('/ethereum/')) { await new Promise((r) => setTimeout(r, 25)); reloj += 4 * 60000; } return cotiza(0.995)(url); };
  const d = await leer(cfg, { DefiLlama: llamaDos, ParaSwap: caida, KyberSwap: kyber }, { ahora, minPorFuente: 10, log: (x) => avisos.push(x) });
  const eth = d.redes.find((r) => r.id === 'ethereum'), bsc = d.redes.find((r) => r.id === 'bsc');
  assert.deepEqual(eth.lecturas.KyberSwap, { ok: 4, sinruta: 0, error: 8, total: 12 });
  assert.deepEqual(bsc.lecturas.KyberSwap, { ok: 12, sinruta: 0, error: 0, total: 12 });
  assert.deepEqual(bsc.tokens.map((x) => x.sinLeer), [[], []]);
  assert.ok(avisos.some((x) => /CAÍDA: ethereum: se agotaron los 10 minutos/.test(x)) && !avisos.some((x) => /bsc: se agotaron/.test(x)), avisos.join(' | '));
});

test('cliente: aunque varias peticiones esperen a la vez, salen separadas por la pausa; el «sobrecargado» (5xx) se reintenta pronto y el 429 espera más', async () => {
  const salidas = []; let n = 0; const orig = global.fetch;
  global.fetch = async () => { salidas.push(Date.now()); n++; return n === 2 ? { status: 503, text: async () => '{"code":50301}' } : { status: 200, text: async () => '{"ok":1}' }; };
  try {
    const pedir = F.crearCliente({ esperaMs: 150 });
    const t0 = Date.now(); const rs = await Promise.all([pedir('http://x/1', { intentos: 4 }), pedir('http://x/2', { intentos: 4 }), pedir('http://x/3', { intentos: 4 })]);
    assert.deepEqual(rs.map((r) => r.status), [200, 200, 200]);
    const orden = salidas.slice().sort((a, b) => a - b); for (let i = 1; i < orden.length; i++) assert.ok(orden[i] - orden[i - 1] >= 100,  'separadas por la pausa: ' + (orden[i] - orden[i - 1]) + ' ms');
    assert.ok(Date.now() - t0 < 5000, 'el 503 se reintentó con espera corta');
  } finally { global.fetch = orig; }
});

test('decidir: un cambio de veredicto con menos de 0,4 puntos de diferencia de coste es ruido y no cuenta; con más, sí', () => {
  const pub = (h) => lectura(T(h), [bloque('a', ['T1', 'T2'], T(h), { tokens: [ficha('T1', () => curva(() => 0.45)), ficha('T2')] }), bloque('b', ['T3'], T(h))]);
  const con = (c) => lectura(T(0), [bloque('a', ['T1', 'T2'], T(0), { tokens: [ficha('T1', () => curva(() => c)), ficha('T2')] }), bloque('b', ['T3'], T(0))]);
  const ruido = decidir(con(0.6), pub(2), AHORA, null, CD);   // cruza el umbral del 0,5 % pero solo se mueve 0,15 puntos
  assert.deepEqual(ruido.cambios, []); assert.equal(ruido.publicar, false, 'a 2 h y sin cambios reales no se publica (el tope es 2,5 h)');
  const real = decidir(con(1.2), pub(2), AHORA, null, CD);    // se mueve 0,75 puntos
  assert.ok(real.cambios.length > 0); assert.equal(real.publicar, true);
});
