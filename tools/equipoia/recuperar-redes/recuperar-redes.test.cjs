'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const R = require('./recuperar-redes.cjs');

const fila = (o = {}) => ({ chain: 'Ethereum', project: 'aave-v3', symbol: 'USDC', tvlUsd: 40e6, totalSupplyUsd: 100e6, totalBorrowUsd: 60e6, pool: 'p-' + Math.random(), underlyingTokens: ['0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48'], borrowable: true, mintedCoin: null, poolMeta: null, ...o });
const muchas = (n, f) => Array.from({ length: n }, (_, i) => fila({ symbol: 'T' + i, pool: 'id-' + i, underlyingTokens: ['0x' + String(i).padStart(40, '0')], ...(f ? f(i) : {}) }));
const AHORA = Date.parse('2026-12-16T12:00:00Z');

test('caja = depositado − prestado, y no se fía del «tvl» de la fuente', () => {
  const { mercados, descartados } = R.seleccionar([fila(), fila({ pool: 'x2', tvlUsd: 100e6 /* la fuente cuenta otra cosa */ })]);
  assert.equal(mercados.length, 1);
  assert.equal(mercados[0].caja, 40e6);
  assert.equal(mercados[0].cobertura, 0.4);
  assert.equal(descartados.incoherentes, 1);
});

test('se descartan JustLend, los de colateral/CDP (mintedCoin), los pequeños y los que prestan más de lo depositado', () => {
  const { mercados, descartados } = R.seleccionar([
    fila({ project: 'justlend-v1', chain: 'Tron' }), fila({ project: 'morpho-blue', mintedCoin: 'USDC' }), fila({ project: 'frankencoin', mintedCoin: 'ZCHF' }),
    fila({ totalSupplyUsd: 0.5e6, totalBorrowUsd: 0.1e6, tvlUsd: 0.4e6 }), fila({ totalSupplyUsd: 10e6, totalBorrowUsd: 12e6, tvlUsd: 0 }), fila({ pool: 'bien' })]);
  assert.equal(mercados.length, 1); assert.equal(mercados[0].id, 'bien');
  assert.deepEqual(descartados, { cdp: 2, justlend: 1, pequenos: 1, incoherentes: 1, sinNumeros: 0, cdpProtocolos: ['Morpho Blue', 'Frankencoin'] });
});

test('un número roto no entra y se cuenta aparte; los nombres de red se traducen', () => {
  const { mercados, descartados } = R.seleccionar([fila({ totalBorrowUsd: undefined }), fila({ chain: 'BSC', pool: 'b' }), fila({ chain: 'OP Mainnet', pool: 'o' })]);
  assert.equal(descartados.sinNumeros, 1);
  assert.deepEqual(mercados.map((m) => m.red).sort(), ['BNB Chain', 'Optimism']);
});

test('contraste con Aave: separa por dirección del token y por símbolo, y mide la diferencia', () => {
  const ms = R.seleccionar(muchas(4)).mercados;
  const api = ms.map((m) => ({ simbolo: m.simbolo, direccion: m.token, disponibleUsd: m.caja * 1.02 }));
  const c = R.contrastarAave(ms, api);
  assert.equal(c.mercados.length, 4); assert.ok(Math.abs(c.difPct + 1.96) < 0.1, 'dif ' + c.difPct);
  assert.equal(R.contrastarAave(ms, api.slice(0, 2)), null, 'con menos de 3 mercados comparables no hay contraste');
  assert.equal(R.contrastarAave(ms, null), null);
});

test('una lectura buena es válida; una que se separa de Aave más del 25 % NO se publica', () => {
  const filas = muchas(1200, (i) => ({ pool: 'q' + i, totalSupplyUsd: i < 200 ? 50e6 : 0.2e6, totalBorrowUsd: i < 200 ? 20e6 : 0.1e6, tvlUsd: i < 200 ? 30e6 : 0.1e6 }));
  const ms = R.seleccionar(filas).mercados.filter((m) => m.protocolo === 'aave-v3' && m.red === 'Ethereum').slice(0, 6);
  const apiBien = ms.map((m) => ({ simbolo: m.simbolo, direccion: m.token, disponibleUsd: m.caja }));
  const ok = R.calcular({ filas, aave: apiBien, ahoraMs: AHORA });
  assert.equal(ok.valida, true, JSON.stringify(ok.problemas)); assert.equal(ok.resultado.resumen.mercados, 200); assert.equal(ok.resultado.resumen.caja, 200 * 30e6);
  const mal = R.calcular({ filas, aave: apiBien.map((x) => ({ ...x, disponibleUsd: x.disponibleUsd * 2 })), ahoraMs: AHORA });
  assert.equal(mal.valida, false); assert.match(mal.problemas.join(' '), /atrasada/);
  const sin = R.calcular({ filas, aave: null, ahoraMs: AHORA });
  assert.equal(sin.valida, true); assert.match(sin.avisos.join(' '), /sin contraste/);
});

test('una fuente incompleta no se publica: pocas filas, pocos mercados o un total absurdo', () => {
  assert.equal(R.calcular({ filas: muchas(100), aave: null, ahoraMs: AHORA }).valida, false);
  assert.equal(R.calcular({ filas: muchas(1200, () => ({ totalSupplyUsd: 0.2e6, totalBorrowUsd: 0.1e6, tvlUsd: 0.1e6 })), aave: null, ahoraMs: AHORA }).valida, false);
  const poco = R.calcular({ filas: muchas(1200, (i) => (i < 200 ? { totalSupplyUsd: 2e6, totalBorrowUsd: 1e6, tvlUsd: 1e6 } : { totalSupplyUsd: 0.2e6, totalBorrowUsd: 0.1e6, tvlUsd: 0.1e6 })), aave: null, ahoraMs: AHORA });
  assert.equal(poco.valida, false); assert.match(poco.problemas.join(' '), /demasiado bajo/);
});

test('resumen por protocolo: suma, redes distintas y enlace conocido', () => {
  const filas = muchas(1200, (i) => (i < 160 ? { pool: 'a' + i, project: i < 100 ? 'aave-v3' : 'kamino-lend', chain: i < 50 ? 'Ethereum' : i < 100 ? 'Base' : 'Solana', totalSupplyUsd: 50e6, totalBorrowUsd: 20e6, tvlUsd: 30e6 } : { totalSupplyUsd: 0.2e6, totalBorrowUsd: 0.1e6, tvlUsd: 0.1e6 }));
  const r = R.calcular({ filas, aave: null, ahoraMs: AHORA }); assert.equal(r.valida, true);
  const aave = r.resultado.protocolos.find((p) => p.protocolo === 'aave-v3');
  assert.equal(aave.mercados, 100); assert.equal(aave.depositado, 100 * 50e6); assert.deepEqual(aave.redes, ['Base', 'Ethereum']); assert.match(aave.url, /^https:\/\/app\.aave\.com/);
  assert.equal(r.resultado.resumen.protocolos, 2); assert.equal(r.resultado.resumen.redes, 3);
});

test('componer: publica si no hay nada, si pasaron horas, y no si es reciente o la lectura falla', () => {
  const lec = { valida: true, problemas: [], avisos: [], resultado: { mercados: [{ id: 1 }], resumen: {}, protocolos: [], descartados: {} } };
  assert.equal(R.componer(lec, null, AHORA).publicar, true);
  const pub = { leidoEn: new Date(AHORA - 3600000).toISOString(), mercados: [{ id: 1 }] };
  assert.equal(R.componer(lec, pub, AHORA).publicar, false);
  assert.equal(R.componer(lec, { ...pub, leidoEn: new Date(AHORA - 3 * 3600000).toISOString() }, AHORA).publicar, true);
  const mal = R.componer({ valida: false, problemas: ['x'] }, pub, AHORA); assert.equal(mal.publicar, false); assert.equal(mal.resultado, null);
});

test('leer: si la fuente no responde devuelve lectura NO válida, y si solo falla Aave sigue con aviso', async () => {
  const caida = await R.leer(async () => { throw new Error('boom'); }, AHORA);
  assert.equal(caida.valida, false); assert.match(caida.problemas[0], /no respondió/);
  const filas = muchas(1200, (i) => (i < 200 ? { pool: 'z' + i, totalSupplyUsd: 50e6, totalBorrowUsd: 20e6, tvlUsd: 30e6 } : { totalSupplyUsd: 0.2e6, totalBorrowUsd: 0.1e6, tvlUsd: 0.1e6 }));
  const sinAave = await R.leer(async (u) => { if (/aave/.test(u)) throw new Error('aave caída'); return { data: filas }; }, AHORA);
  assert.equal(sinAave.valida, true); assert.match(sinAave.avisos.join(' '), /sin contraste/);
});
