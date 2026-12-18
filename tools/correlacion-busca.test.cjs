'use strict';
// Pruebas de «buscar un activo y ordenar la cesta por correlación» (assets/correlacion-busca.js): casos de resultado conocido y casos imposibles.
// Uso: node --test tools/correlacion-busca.test.cjs
const test = require('node:test'); const assert = require('node:assert/strict');
const M = require('../assets/mercado-calc.js');
const B = require('../assets/correlacion-busca.js');
const DIA = 86400;
const deRetornos = (r, p0 = 100) => { const c = [p0]; for (const x of r) c.push(c[c.length - 1] * Math.exp(x)); return c; };
const azar = (semilla) => { let s = semilla >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296 - 0.5; }; }; // generador fijo: mismos números siempre
const iso = (seg) => new Date(seg * 1000).toISOString().slice(0, 10);
const seg = (y, m, d, h = 0, mi = 0, s = 0) => Date.UTC(y, m - 1, d, h, mi, s) / 1000;

test('interpretar: dirección, cadena delante, símbolo con o sin par y casos vacíos o raros', () => {
  const wl = '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2';
  assert.deepEqual(B.interpretar(wl), { tipo: 'direccion', direccion: wl, cadenas: B.EVM }); // sin cadena: se prueban todas las de EVM
  assert.deepEqual(B.interpretar('  bsc:' + wl + ' '), { tipo: 'direccion', direccion: wl, cadenas: ['bsc'] });
  assert.equal(B.interpretar('bsc:0x123').tipo, 'invalido'); assert.equal(B.interpretar('0x123').tipo, 'invalido'); assert.equal(B.interpretar('0x' + 'g'.repeat(40)).tipo, 'invalido');
  const tr = 'TSSMHYeV2uE9qYH95DqyoCuNCzEL1NvU3S', so = 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN';
  assert.deepEqual(B.interpretar(tr).cadenas, ['tron', 'solana']); // 34 cifras en base 58 que empiezan por T: puede ser de TRON o de Solana
  assert.deepEqual(B.interpretar('tron:' + tr).cadenas, ['tron']); assert.deepEqual(B.interpretar(so).cadenas, ['solana']);
  assert.equal(B.interpretar('tron:' + so).tipo, 'invalido');
  assert.deepEqual(B.interpretar('FET'), { tipo: 'texto', texto: 'FET', candidatos: ['FET'] });
  assert.deepEqual(B.interpretar(' $fet '), { tipo: 'texto', texto: 'fet', candidatos: ['fet'] });
  assert.deepEqual(B.interpretar('FETUSDT').candidatos, ['FET', 'FETUSDT']); assert.deepEqual(B.interpretar('fet/usdt').candidatos, ['fet', 'fet/usdt']); assert.deepEqual(B.interpretar('ADA-USDT').candidatos, ['ADA', 'ADA-USDT']);
  assert.deepEqual(B.interpretar('USDT').candidatos, ['USDT']); // «USDT» solo no se queda sin nombre
  assert.deepEqual(B.interpretar('bitcoin cash').candidatos, ['bitcoin cash']);
  for (const v of ['', '   ', '$', null, undefined]) assert.equal(B.interpretar(v).tipo, 'vacio');
});

test('símbolos que se pueden pedir a Binance: solo letras y cifras, sin USDT ni nombres con espacios', () => {
  assert.deepEqual(B.simbolosBinance(['fet', 'FETUSDT', 'bitcoin cash', '币安人生', 'USDT', 'a/b', '../x']), ['FET', 'FETUSDT']);
  assert.deepEqual(B.simbolosBinance([]), []); assert.deepEqual(B.simbolosBinance(null), []);
  assert.deepEqual(B.simbolosBinance(['X'.repeat(16)]), []);
});

test('buscar en la cesta: símbolo, nombre exacto o parte del nombre, sin mayúsculas ni tildes', () => {
  const A = [{ s: 'BTC', n: 'Bitcoin' }, { s: 'BCH', n: 'Bitcoin Cash' }, { s: 'ETH', n: 'Ethereum' }, { s: '币安人生', n: '币安人生' }, { s: 'NEAR', n: 'NEAR Protocol' }];
  assert.equal(B.buscarEnCesta(A, ['btc']).a.s, 'BTC'); assert.equal(B.buscarEnCesta(A, ['bitcoin']).a.s, 'BTC'); assert.equal(B.buscarEnCesta(A, ['BITCOIN CASH']).a.s, 'BCH');
  assert.equal(B.buscarEnCesta(A, ['ether']).a.s, 'ETH'); assert.equal(B.buscarEnCesta(A, ['币安人生']).a.s, '币安人生');
  assert.equal(B.buscarEnCesta(A, ['FETUSDT', 'near']).a.s, 'NEAR'); // el segundo candidato acierta
  const v = B.buscarEnCesta(A, ['coin']); assert.equal(v.tipo, 'varios'); assert.deepEqual(v.lista.map((x) => x.s), ['BTC', 'BCH']);
  assert.equal(B.buscarEnCesta(A, ['xyz']), null); assert.equal(B.buscarEnCesta(A, ['bi']), null); assert.equal(B.buscarEnCesta(A, []), null); assert.equal(B.buscarEnCesta(null, ['btc']), null);
});

test('excluidos: se explican los que no se pueden comparar y se siguen probando los que solo faltan por datos', () => {
  for (const m of ['stablecoin (lista de DefiLlama)', 'oro en fichas', 'anclado al dólar: sus últimos 90 cierres no se separan más de un 3 % de 1 $', 'el precio de Binance (118.7) no coincide con el de CoinGecko (359.05): puede ser otro activo con las mismas letras']) assert.equal(B.excluidoDefinitivo({ motivo: m }), true, m);
  for (const m of ['no cotiza contra USDT en Binance', 'menos de 120 días cotizando en Binance (85)']) assert.equal(B.excluidoDefinitivo({ motivo: m }), false, m);
  assert.equal(B.excluidoDefinitivo(null), false);
  const E = [{ s: 'USDT', n: 'Tether', motivo: 'stablecoin' }, { s: 'HYPE', n: 'Hyperliquid', motivo: 'menos de 120 días' }];
  assert.equal(B.buscarExcluido(E, ['usdt']).s, 'USDT'); assert.equal(B.buscarExcluido(E, ['hyperliquid']).s, 'HYPE'); assert.equal(B.buscarExcluido(E, ['fet']), null);
});

test('direcciones web: símbolo y dirección van codificados', () => {
  assert.equal(B.urlBinance('FET'), 'https://data-api.binance.vision/api/v3/klines?symbol=FETUSDT&interval=1d&limit=1000');
  assert.ok(B.urlBinance('A&B=1').includes('A%26B%3D1USDT'));
  assert.equal(B.urlLlamaActual(['ethereum:0xab', 'tron:Tx']), 'https://coins.llama.fi/prices/current/ethereum%3A0xab,tron%3ATx');
  assert.equal(B.urlLlamaGrafico('bsc:0xab', 1731888000.7), 'https://coins.llama.fi/chart/bsc%3A0xab?start=1731888000&span=500&period=1d');
});

test('cierres de Binance: cada vela en su día UTC, sin velas sin terminar, fuera de la rejilla ni cifras malas', () => {
  const dias = ['2026-12-10', '2026-12-11', '2026-12-12']; const ahora = seg(2026, 12, 12, 9) * 1000;
  const vela = (y, m, d, cierre, finMs) => [seg(y, m, d) * 1000, '1', '1', '1', cierre, '5', finMs == null ? seg(y, m, d, 23, 59, 59) * 1000 + 999 : finMs];
  const c = B.cierresBinance([vela(2026, 12, 9, '90'), vela(2026, 12, 10, '100'), vela(2026, 12, 11, 101.5), vela(2026, 12, 12, '102')], dias, ahora);
  assert.deepEqual(c, [100, 101.5, null]); // el 12 aún no ha terminado (son las 9 h); el 9 queda fuera de la rejilla
  assert.deepEqual(B.cierresBinance([vela(2026, 12, 10, '0'), vela(2026, 12, 11, 'abc'), [NaN, 0, 0, 0, 5, 0, 0], null, undefined], dias, ahora), [null, null, null]);
  assert.deepEqual(B.cierresBinance([], dias, ahora), [null, null, null]); assert.deepEqual(B.cierresBinance(null, dias, ahora), [null, null, null]);
  assert.deepEqual(B.cierresBinance([vela(2026, 12, 12, '102')], dias, seg(2026, 12, 13, 1) * 1000), [null, null, 102]); // a la mañana siguiente, ya terminada
});

test('cierres de DefiLlama: el precio de las 00:00 UTC del día siguiente es el cierre del día; gana el punto más cercano a la medianoche', () => {
  const dias = ['2026-12-10', '2026-12-11', '2026-12-12'];
  const P = [
    { timestamp: seg(2026, 12, 10), price: 5 },              // medianoche del 10 = cierre del 9: fuera de la rejilla
    { timestamp: seg(2026, 12, 11), price: 10 },             // cierre del 10
    { timestamp: seg(2026, 12, 11, 23, 59, 57), price: 11 }, // 3 s antes de la medianoche del 12 = cierre del 11
    { timestamp: seg(2026, 12, 12, 0, 0, 2), price: 12 },    // 2 s después: más cerca, gana
    { timestamp: seg(2026, 12, 12, 10), price: 99 },         // a 10 h de la medianoche: un precio suelto, no es un cierre
    { timestamp: seg(2026, 12, 13), price: 13 },             // cierre del 12
    { timestamp: seg(2026, 12, 13, 0, 0, 1), price: 0 }, { timestamp: seg(2026, 12, 13, 0, 0, 1), price: 'x' }, { timestamp: NaN, price: 7 }, null,
  ];
  assert.deepEqual(B.cierresLlama(P, dias), [10, 12, 13]);
  assert.deepEqual(B.cierresLlama(P.filter(Boolean).reverse(), dias), [10, 12, 13]); // el resultado no depende del orden en que lleguen los puntos
  const cercaPrimero = [{ timestamp: seg(2026, 12, 12, 0, 0, 1), price: 12 }, { timestamp: seg(2026, 12, 11, 23, 59, 50), price: 11 }];
  assert.deepEqual(B.cierresLlama(cercaPrimero, dias), [null, 12, null]); // el más cercano (1 s) gana aunque el más lejano (10 s) llegue después
  assert.deepEqual(B.cierresLlama([], dias), [null, null, null]); assert.deepEqual(B.cierresLlama(null, dias), [null, null, null]);
  // ya sin la regla del día anterior habría salido otra serie: el desfase se nota
  assert.notDeepEqual(B.cierresLlama(P, dias), [5, 10, 12]);
});

test('ordenar: de la más parecida a la que se mueve al revés; sin dato aparte; el propio activo no se compara con él mismo', () => {
  const N = 200, az = azar(7); const r = Array.from({ length: N }, () => az() * 0.06);
  const cMio = deRetornos(r);
  const igual = deRetornos(r), reves = deRetornos(r.map((x) => -x)), ruido = deRetornos(r.map((x) => x + az() * 0.06)), libre = deRetornos(Array.from({ length: N }, () => az() * 0.06));
  const corto = cMio.map((x, i) => (i >= N - 20 ? x : null));  // solo 20 días de historia
  const viejo = cMio.map((x, i) => (i <= 150 ? x : null));      // sus datos acaban antes que los demás
  const A = [{ s: 'LIB', c: libre }, { s: 'REV', c: reves }, { s: 'IGU', c: igual }, { s: 'COR', c: corto }, { s: 'VIE', c: viejo }, { s: 'RUI', c: ruido }, { s: 'YO', c: cMio }];
  const L = B.ordenar(M, cMio, A, 30, A[6]);
  assert.deepEqual(L.filas.map((f) => f.a.s)[0], 'IGU'); assert.deepEqual(L.filas.map((f) => f.a.s).slice(-1), ['REV']);
  assert.deepEqual(L.filas.map((f) => f.a.s), ['IGU', 'RUI', 'LIB', 'REV']); // el propio ('YO') no está
  assert.deepEqual(L.sinDato.map((a) => a.s).sort(), ['COR', 'VIE']);
  for (let i = 1; i < L.filas.length; i++) assert.ok(L.filas[i - 1].r >= L.filas[i].r);
  assert.ok(Math.abs(L.filas[0].r - 1) < 1e-9); assert.ok(Math.abs(L.filas.at(-1).r + 1) < 1e-9);
  // el valor de cada fila es el de MCALC para esa pareja, y también el de una cuenta hecha aparte con la fórmula de Pearson
  for (const f of L.filas) assert.equal(f.r, M.corr(cMio, f.a.c, 30));
  const x = r.slice(-30), y = ruido.map((v, i) => (i ? Math.log(v / ruido[i - 1]) : null)).slice(-30);
  const mx = x.reduce((s, v) => s + v, 0) / 30, my = y.reduce((s, v) => s + v, 0) / 30; let sxy = 0, sxx = 0, syy = 0; for (let i = 0; i < 30; i++) { sxy += (x[i] - mx) * (y[i] - my); sxx += (x[i] - mx) ** 2; syy += (y[i] - my) ** 2; }
  assert.ok(Math.abs(L.filas.find((f) => f.a.s === 'RUI').r - sxy / Math.sqrt(sxx * syy)) < 1e-9);
  // con una ventana más larga que su historia, el corto sigue sin dato y con una ventana de 15 días ya entra
  assert.ok(B.ordenar(M, cMio, A, 15, A[6]).filas.some((f) => f.a.s === 'COR'));
  assert.ok(!B.ordenar(M, cMio, A, 90, A[6]).filas.some((f) => f.a.s === 'COR'));
});

test('ordenar: casos imposibles', () => {
  const c = deRetornos(Array.from({ length: 60 }, azar(3)));
  assert.deepEqual(B.ordenar(M, c, [], 30), { filas: [], sinDato: [] }); assert.deepEqual(B.ordenar(M, c, null, 30), { filas: [], sinDato: [] });
  const vacia = new Array(61).fill(null); const L = B.ordenar(M, vacia, [{ s: 'A', c }], 30); assert.equal(L.filas.length, 0); assert.equal(L.sinDato.length, 1); // el buscado no tiene ningún dato
  // empate exacto: se ordena por símbolo y el resultado no depende del orden de entrada
  const t1 = B.ordenar(M, c, [{ s: 'B', c: c.slice() }, { s: 'A', c: c.slice() }], 30).filas.map((f) => f.a.s), t2 = B.ordenar(M, c, [{ s: 'A', c: c.slice() }, { s: 'B', c: c.slice() }], 30).filas.map((f) => f.a.s);
  assert.deepEqual(t1, ['A', 'B']); assert.deepEqual(t2, ['A', 'B']);
});
