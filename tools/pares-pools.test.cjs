// Pruebas del lector de pools: node --test tools/pares-pools.test.cjs
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const G = require('../assets/pares-pools.js');

const ficha = (id, simbolo, gecko, direccion) => ({ type: 'token', id, attributes: { symbol: simbolo, coingecko_coin_id: gecko, address: direccion || id } });
const pool = (red, dir, dex, base, cotizada, precioBase, precioCot, volumen, dinero) => ({
  id: red + '_' + dir,
  attributes: { address: dir, name: base + ' / ' + cotizada, base_token_price_usd: String(precioBase), quote_token_price_usd: String(precioCot), volume_usd: { h24: String(volumen) }, reserve_in_usd: String(dinero) },
  relationships: { dex: { data: { id: dex } }, base_token: { data: { id: base } }, quote_token: { data: { id: cotizada } } },
});
const cuerpo = (pools) => ({ data: pools, included: [ficha('WETH', 'WETH', 'ethereum-wormhole'), ficha('SOL', 'SOL', 'wrapped-solana'), ficha('cbBTC', 'cbBTC', 'coinbase-wrapped-btc'), ficha('xSOL', 'xSOL', null), ficha('Jito', 'JitoSOL', 'jito-staked-sol', 'J1to')] });
const SOL = { simbolo: 'SOL', precio: 58, id: 'coingecko:solana' }, ETH = { simbolo: 'ETH', precio: 1480, id: null };

test('consulta: las versiones envueltas se buscan por su nombre principal', () => {
  assert.strictEqual(G.consulta('weth', 'cbbtc'), 'ETH BTC');
  assert.strictEqual(G.consulta('SOL', 'JITOSOL'), 'SOL JITOSOL');
});

test('plataformas: las tres del estudio frente a las demás', () => {
  assert.deepStrictEqual(G.plataforma('uniswap_v3_arbitrum'), { nombre: 'Uniswap v3', principal: true });
  assert.deepStrictEqual(G.plataforma('uniswap-v4-ethereum'), { nombre: 'Uniswap v4', principal: true });
  assert.strictEqual(G.plataforma('uniswap_v2').principal, false);
  assert.strictEqual(G.plataforma('meteora-dlmm-pro').nombre, 'Meteora');
  assert.strictEqual(G.plataforma('aerodrome-base').principal, false);
  assert.deepStrictEqual(G.plataforma('sunswap-v3'), { nombre: 'sun.io V3', principal: true });
  assert.deepStrictEqual(G.plataforma('sunswap-v2'), { nombre: 'sun.io V2', principal: false });
  assert.strictEqual(G.plataforma('sushiswap-v2-tron').principal, false);
});

test('leer: la red con guion bajo y la razón volumen / dinero', () => {
  const [p] = G.leer(cuerpo([pool('polygon_pos', '0xabc', 'uniswap_v3_polygon_pos', 'SOL', 'WETH', 58, 1480, 200, 100)]));
  assert.strictEqual(p.red, 'polygon_pos');
  assert.strictEqual(p.redNombre, 'Polygon');
  assert.strictEqual(p.porDolar, 2);
  assert.strictEqual(p.enlace, 'https://www.geckoterminal.com/polygon_pos/pools/0xabc');
  assert.strictEqual(p.pocoDinero, true);
});

test('filtrar: acepta la pareja en cualquier orden y descarta la moneda falsa con el mismo nombre', () => {
  const lista = G.leer(cuerpo([
    pool('solana', 'A', 'orca', 'WETH', 'SOL', 1482, 57.7, 1000, 50000),
    pool('eth', 'B', 'uniswap_v3', 'SOL', 'WETH', 58.2, 1490, 3000, 50000),
    pool('solana', 'C', 'meteora', 'WETH', 'SOL', 0.0004, 57.7, 999999, 50000),   // «WETH» falso
    pool('x-layer', 'D', 'uniswap-v3-x-layer', 'xSOL', 'WETH', 58, 1480, 5, 5),   // otro nombre
    pool('solana', 'A', 'orca', 'WETH', 'SOL', 1482, 57.7, 1000, 50000),          // repetido
  ]));
  const r = G.filtrar(lista, SOL, ETH);
  assert.deepStrictEqual(r.pools.map((p) => p.direccion), ['B', 'A']);
  assert.strictEqual(r.descartados, 1);
});

test('filtrar: una moneda por contrato se reconoce por la dirección', () => {
  const lista = G.leer(cuerpo([pool('solana', 'E', 'orca', 'Jito', 'SOL', 76, 58, 10, 20000)]));
  assert.strictEqual(G.filtrar(lista, { simbolo: 'RARO', precio: 76, id: 'solana:J1to' }, SOL).pools.length, 1);
  assert.strictEqual(G.filtrar(lista, { simbolo: 'RARO', precio: 76, id: 'solana:OTRA' }, SOL).pools.length, 0);
});

test('buscar: cualquier fallo de lectura es «frenado»', async () => {
  await assert.rejects(G.buscar(SOL, ETH, { pedir: () => Promise.reject(new TypeError('Failed to fetch')) }), /FRENADO/);
  await assert.rejects(G.buscar(SOL, ETH, { pedir: async () => ({ status: 429, json: async () => ({}) }) }), /FRENADO/);
});

test('diario: ordena, no usa el día en curso y hace las medias por días de calendario', async () => {
  const reloj = Date.UTC(2026, 0, 10, 12), hoy = Math.floor(reloj / 86400000);
  const fila = (d, v) => [d * 86400, 1, 1, 1, 1, v];
  const pedir = async () => ({ status: 200, json: async () => ({ data: { attributes: { ohlcv_list: [fila(hoy, 999), fila(hoy - 1, 30), fila(hoy - 2, 10), fila(hoy - 40, 500)] } } }) });
  const r = await G.diario({ red: 'solana', direccion: 'A' }, { pedir, reloj });
  assert.deepStrictEqual(r.dias.map((d) => d.volumen), [500, 10, 30]);
  assert.deepStrictEqual(G.media(r.dias, 30), { media: 20, dias: 2 });
});

test('leer: la dirección también puede llevar guion bajo (NEAR)', () => {
  const [p] = G.leer(cuerpo([pool('near', 'nep141:tron-abc.omft.near_nep141:wrap.near', 'near-intents', 'SOL', 'WETH', 58, 1480, 1, 20000)]));
  assert.strictEqual(p.red, 'near');
});
