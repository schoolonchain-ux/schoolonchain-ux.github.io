// Pruebas del estudio de parejas: node --test tools/pares-calc.test.cjs
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const P = require('../assets/pares-calc.js');
const D = require('../assets/pares-datos.js');

const serie = (valores, desde = 20000) => valores.map((c, k) => ({ dia: desde + k, c })).filter((p) => p.c != null);
const cerca = (a, b, tol = 1e-9) => assert.ok(Math.abs(a - b) <= tol, a + ' ≠ ' + b);
// pareja cuyo ratio es exactamente la lista dada (B siempre vale 1)
const conRatio = (ratios) => P.alinear(serie(ratios), serie(ratios.map(() => 1)));

test('alinear: solo los días con las dos, sin rellenar huecos', () => {
  const al = P.alinear(serie([10, 11, null, 13, 14]), serie([2, null, 2, 2, 2]));
  assert.strictEqual(al.n, 3);
  assert.strictEqual(al.calendario, 5);
  assert.deepStrictEqual(al.R, [5, null, null, 6.5, 7]);
  assert.strictEqual(al.faltan.length, 2);
});

test('alinear: recorta a los últimos N días de calendario', () => {
  const al = P.alinear(serie([1, 2, 3, 4, 5]), serie([1, 1, 1, 1, 1]), 3);
  assert.deepStrictEqual(al.R, [3, 4, 5]);
});

test('eficiencia: coincide con el valor de una posición real de Uniswap v3', () => {
  for (const pct of P.BANDAS) {
    const p = 7.3, pa = p * (1 - pct / 100), pb = p * (1 + pct / 100), L = 1;
    const x = L * (1 / Math.sqrt(p) - 1 / Math.sqrt(pb)), y = L * (Math.sqrt(p) - Math.sqrt(pa));
    const conRango = x * p + y, sinRango = 2 * L * Math.sqrt(p);
    cerca(P.eficiencia(pct), sinRango / conRango, 1e-9);
  }
  cerca(P.eficiencia(20), 10.3788, 1e-3);
});

test('Pearson y Spearman con valores conocidos', () => {
  cerca(P.pearson([1, 2, 3, 4], [2, 4, 6, 8]), 1);
  cerca(P.spearman([1, 2, 3, 4], [1, 8, 27, 64]), 1);
  // con empates: scipy.stats.spearmanr([1,2,2,3],[1,3,2,4]) = 0.9486832980505138
  cerca(P.spearman([1, 2, 2, 3], [1, 3, 2, 4]), 0.9486832980505138);
  assert.strictEqual(P.pearson([1, 1, 1], [1, 2, 3]), null);
});

test('banda: cuenta días, salidas, vueltas, duración y distancia', () => {
  //            d0    d1    d2    d3    d4    d5    d6    d7
  const al = conRatio([100, 110, 121, 130, 119, 100, 79, 78]);
  const b = P.banda(al, 20);
  assert.strictEqual(b.min, 80);
  assert.strictEqual(b.max, 120);
  assert.strictEqual(b.diasDentro, 4);
  assert.strictEqual(b.diasFuera, 4);
  assert.strictEqual(b.salidas, 2);
  assert.strictEqual(b.maxDiasFuera, 2);
  assert.strictEqual(b.periodos[0].salida, al.fechas[2]);
  assert.strictEqual(b.periodos[0].ultimoFuera, al.fechas[3]);
  assert.strictEqual(b.periodos[0].vuelta, al.fechas[4]);
  assert.strictEqual(b.periodos[0].lado, 'arriba');
  cerca(b.periodos[0].masAllaDelBorde, 0.10);
  assert.strictEqual(b.periodos[1].lado, 'abajo');
  assert.strictEqual(b.periodos[1].vuelta, null);
  assert.strictEqual(b.fueraAlFinal, true);
  cerca(b.pctDentro + b.pctFuera, 1);
});

test('banda: el borde exacto cuenta como dentro', () => {
  const b = P.banda(conRatio([100, 120, 80]), 20);
  assert.strictEqual(b.diasFuera, 0);
});

test('dar la vuelta a la pareja no cambia los días dentro (precios mínimo y máximo invertidos)', () => {
  const r = [100, 119, 121, 83, 79, 100];
  const l = P.limites(100, 20);
  const directo = r.map((x) => x >= l.min && x <= l.max);
  const invertido = r.map((x) => 1 / x >= 1 / l.max - 1e-15 && 1 / x <= 1 / l.min + 1e-15);
  assert.deepStrictEqual(directo, invertido);
});

test('ratio: desviaciones, subida y bajada acumuladas y variación diaria', () => {
  const al = conRatio([100, 90, 135, 108, 120]);
  const r = P.ratio(al);
  cerca(r.maximo.desviacion, 0.35);
  cerca(r.minimo.desviacion, -0.10);
  cerca(r.subidaAcumulada.cambio, 0.5);
  cerca(r.caidaAcumulada.cambio, -0.2);
  cerca(r.variacion.mayorSubida.cambio, 0.5);
  cerca(r.variacion.mayorBajada.cambio, -0.2);
  cerca(r.cambioTotal, 0.2);
  cerca(r.bandaSinSalir, 0.35);
  assert.strictEqual(P.banda(al, 35.0001).salidas, 0);
  assert.strictEqual(P.banda(al, 34.9).salidas, 1);
});

test('tramos: separa subidas y bajadas de 15 % o más', () => {
  const al = conRatio([100, 130, 140, 100, 105, 90, 130]);
  const t = P.tramos(al, 0.15);
  assert.deepStrictEqual(t.map((x) => Math.sign(x.cambio)), [1, -1, 1]);
  assert.strictEqual(t[0].hasta, al.fechas[2]);
  assert.strictEqual(t[1].hasta, al.fechas[5]);
});

test('los rendimientos no cruzan huecos', () => {
  const al = P.alinear(serie([100, 101, null, 150, 151]), serie([10, 10.1, 10.2, 15, 15.1]));
  const c = P.correlacion(al);
  assert.strictEqual(c.n, 2);
  assert.strictEqual(P.ratio(al).variacion.n, 2);
});

test('si una moneda no se mueve, la correlación no aplica', () => {
  const c = P.correlacion(conRatio([100, 101, 99, 102]));
  assert.strictEqual(c.quieta, true);
  assert.strictEqual(c.pearson, null);
});

test('entradas: cada día de entrada con su propio centro', () => {
  const al = conRatio([100, 100, 100, 150, 150, 150, 150]);
  const e = P.entradas(al, 20, 2);
  assert.strictEqual(e.casos, 5);
  cerca(e.sinSalir, 3 / 5);
});

test('conclusiones: reglas de cada banda', () => {
  const ratios = []; for (let i = 0; i < 200; i++) ratios.push(100 * (1 + 0.28 * Math.sin(i / 20)));
  const al = conRatio(ratios), bs = P.bandas(al), c = P.conclusiones(bs, P.robustez(al));
  assert.strictEqual(c.eficiente, 20);
  assert.strictEqual(c.permanencia, 30);        // la más estrecha con el 100 % de los días
  assert.strictEqual(c.sinSalidas, 30);
  assert.ok(c.equilibrio === 25 || c.equilibrio === 30);
});

test('estudiar: con menos de 180 días no hay conclusiones', () => {
  const s = []; for (let i = 0; i < 100; i++) s.push(10 + Math.sin(i));
  const e = P.estudiar(serie(s), serie(s.map((x) => x * 2 + 1)));
  assert.strictEqual(e.ok, true);
  assert.strictEqual(e.suficiente, false);
  assert.strictEqual(e.conclusiones, null);
});

/* ---------- lectura de precios, con un servidor de mentira ---------- */
const AHORA = Date.UTC(2026, 0, 10, 12);                  // 10-ene-2026 12:00 UTC
const HOY = Math.floor(AHORA / 86400000);
const respuesta = (status, cuerpo) => Promise.resolve({ status, json: async () => cuerpo });
function binanceFalso(listadas, pedidas = []) {
  return (url) => {
    if (url.includes('/ticker/price')) return respuesta(200, Object.keys(listadas).map((k) => ({ symbol: k + 'USDT', price: '1' })));
    pedidas.push(url);
    const u = new URL(url), s = u.searchParams.get('symbol').replace(/USDT$/, '');
    if (!listadas[s]) return Promise.reject(new TypeError('Failed to fetch'));
    const fin = Number(u.searchParams.get('endTime')), lim = Number(u.searchParams.get('limit'));
    const ult = Math.floor(fin / 86400000), velas = [];
    for (let d = Math.max(ult - lim + 1, HOY - 1500); d <= ult; d++) velas.push([d * 86400000, '1', '1', '1', String(listadas[s](d))]);
    return respuesta(200, velas);
  };
}

test('Binance: pide hacia atrás en lotes de 1.000 y no usa el día en curso', async () => {
  const pedidas = [];
  const r = await D.pareja('aaa', 'bbb', 1200, { reloj: AHORA, pedir: binanceFalso({ AAA: () => 10, BBB: () => 5 }, pedidas) });
  assert.strictEqual(r.fuente, 'Binance');
  assert.strictEqual(r.a.serie.length, 1200);
  assert.strictEqual(r.a.serie[r.a.serie.length - 1].dia, HOY - 1);
  assert.strictEqual(pedidas.length, 4);
});

test('Binance con USDT: el ratio es el precio de la otra moneda', async () => {
  const r = await D.pareja('AAA', 'USDT', 30, { reloj: AHORA, pedir: binanceFalso({ AAA: () => 7 }) });
  const al = P.alinear(r.a.serie, r.b.serie);
  assert.ok(al.R.every((x) => x === 7));
});

test('si una no está en Binance, las DOS se leen de DefiLlama y se descartan precios lejos de medianoche', async () => {
  const pedir = (url) => {
    if (url.includes('/ticker/price')) return respuesta(200, [{ symbol: 'AAAUSDT', price: '2' }]);
    if (url.includes('binance')) return Promise.reject(new TypeError('Failed to fetch'));
    const id = decodeURIComponent(url.split('/chart/')[1].split('?')[0]);
    const prices = [];
    for (let d = HOY - 5; d <= HOY; d++) prices.push({ timestamp: d * 86400 + (d === HOY - 2 && id.endsWith('zzz') ? 3600 : 5), price: 3 });
    return respuesta(200, { coins: { [id]: { symbol: 'X', prices } } });
  };
  const indice = { top: [['aaa', 'AAA', 'Triple A', 1], ['zzz', 'ZZZ', 'Zeta', 2]], tokens: {} };
  const r = await D.pareja('AAA', 'ZZZ', 5, { reloj: AHORA, pedir, indice });
  assert.strictEqual(r.fuente, 'DefiLlama');
  assert.strictEqual(r.a.serie.length, 6);                // cierres de HOY−6 … HOY−1
  assert.strictEqual(r.b.serie.length, 5);                // uno descartado por desfase
  assert.strictEqual(r.b.descartados, 1);
  assert.strictEqual(r.motivo, 'Binance no tiene el par de ZZZ contra USDT');
  assert.strictEqual(r.a.serie[r.a.serie.length - 1].dia, HOY - 1);
});

test('si Binance no responde o el par está parado, se usa la otra fuente y se dice', async () => {
  const otra = (url) => {
    const id = decodeURIComponent(url.split('/chart/')[1].split('?')[0]);
    return respuesta(200, { coins: { [id]: { prices: [HOY - 2, HOY - 1, HOY].map((d) => ({ timestamp: d * 86400, price: 4 })) } } });
  };
  const indice = { top: [['aaa', 'AAA', 'Triple A', 1], ['bbb', 'BBB', 'Doble B', 2]], tokens: {} };
  const caida = await D.pareja('AAA', 'BBB', 3, { reloj: AHORA, indice, pedir: (u) => (u.includes('binance') ? Promise.reject(new TypeError('Failed to fetch')) : otra(u)) });
  assert.strictEqual(caida.fuente, 'DefiLlama');
  assert.strictEqual(caida.motivo, 'Binance no ha respondido');
  const parado = binanceFalso({ AAA: () => 1, BBB: () => 1 });
  const viejo = (u) => (u.includes('/klines') && u.includes('BBBUSDT') ? respuesta(200, [[(HOY - 40) * 86400000, '1', '1', '1', '2']]) : u.includes('binance') ? parado(u) : otra(u));
  const r = await D.pareja('AAA', 'BBB', 3, { reloj: AHORA, indice, pedir: viejo });
  assert.strictEqual(r.fuente, 'DefiLlama');
  assert.strictEqual(r.motivo, 'Binance no da cierres recientes de BBB');
});

test('moneda recién llegada a Binance: se usa la otra fuente si da más días y es la misma moneda', async () => {
  const indice = { top: [['aaa', 'AAA', 'Triple A', 1], ['bbb', 'BBB', 'Doble B', 2]], tokens: {} };
  const corto = binanceFalso({ AAA: () => 4, BBB: () => 4 });
  const solo10 = (u) => (u.includes('/klines') && u.includes('BBBUSDT') ? respuesta(200, Array.from({ length: 10 }, (_, i) => [(HOY - 10 + i) * 86400000, '1', '1', '1', '4'])) : corto(u));
  const otra = (precio) => (u) => {
    const id = decodeURIComponent(u.split('/chart/')[1].split('?')[0]);
    return respuesta(200, { coins: { [id]: { prices: Array.from({ length: 101 }, (_, i) => ({ timestamp: (HOY - 100 + i) * 86400, price: precio })) } } });
  };
  const con = (precio) => D.pareja('AAA', 'BBB', 100, { reloj: AHORA, indice, pedir: (u) => (u.includes('binance') ? solo10(u) : otra(precio)(u)) });
  const larga = await con(4);
  assert.strictEqual(larga.fuente, 'DefiLlama');
  assert.strictEqual(larga.motivo, 'Binance solo tiene 10 días de BBB');
  const homonima = await con(9);                          // mismo símbolo, otra moneda: no se cambia
  assert.strictEqual(homonima.fuente, 'Binance');
  assert.strictEqual(homonima.b.serie.length, 10);
});

test('entrada: símbolo, contrato o nada', () => {
  assert.deepStrictEqual(D.leerEntrada(' sol '), { simbolo: 'SOL', contrato: null });
  assert.strictEqual(D.leerEntrada('solana:J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn').contrato, 'solana:J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn');
  assert.strictEqual(D.leerEntrada('coingecko:jito-staked-sol').contrato, 'coingecko:jito-staked-sol');
  assert.strictEqual(D.leerEntrada('<script>'), null);
});
