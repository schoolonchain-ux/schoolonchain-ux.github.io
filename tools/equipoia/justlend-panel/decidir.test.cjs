'use strict';
// Pruebas de la regla de publicación (decidir.cjs). Uso: node --test decidir.test.cjs
const test = require('node:test'), assert = require('node:assert/strict');
const { decidir } = require('./decidir.cjs');
const AHORA = Date.parse('2026-12-14T12:00:00Z');
const curva = Array.from({ length: 95 }, (_, i) => [100 * (i + 1), 0.5, 99 * (i + 1)]);
const conMercado = () => ({ esUSDT: false, sinMercado: false, curva });
const sinMercado = () => ({ esUSDT: false, sinMercado: true, curva: [] });
const mercados = (venta0) => Array.from({ length: 24 }, (_, i) => ({ jToken: 'J' + i, simbolo: 'j' + i, token: 'T' + i, abierto: true, caja: 1, cajaUSD: 2e7, reclamoUSD: 2e7, venta: i === 0 ? venta0 : conMercado() }));
const lectura = (venta0, minutosAntes = 0, extra = {}) => ({ version: 1, ok: true, errores: [], generado: new Date(AHORA - minutosAntes * 6e4).toISOString(), bloque: { ts: new Date(AHORA - minutosAntes * 6e4).toISOString() }, mercados: mercados(venta0), totales: { cajaUSD: 4.8e8 }, cambios: [], psm: { usdtEnPSM: 5e7 }, poderes: {}, ...extra });
const publicado = () => lectura(conMercado(), 600);

test('una sola lectura sin mercado: pendiente, no se publica', () => {
  const d = decidir(lectura(sinMercado()), publicado(), AHORA, null);
  assert.equal(d.publicar, false); assert.deepEqual(d.pendientes, ['j0']); assert.deepEqual(d.problemas, []);
});
test('dos lecturas completas seguidas sin mercado: se publica y se dice', () => {
  const d = decidir(lectura(sinMercado()), publicado(), AHORA, lectura(sinMercado(), 60));
  assert.equal(d.publicar, true); assert.deepEqual(d.problemas, []); assert.match(d.cambios[0], /^j0: sin mercado de venta suficiente/);
});
test('la anterior no confirma si es muy reciente, muy vieja, tenía errores o sí veía mercado', () => {
  for (const previa of [lectura(sinMercado(), 5), lectura(sinMercado(), 400), lectura(sinMercado(), 60, { errores: ['x'] }), lectura(sinMercado(), 60, { ok: false }), lectura(conMercado(), 60)]) {
    const d = decidir(lectura(sinMercado()), publicado(), AHORA, previa);
    assert.equal(d.publicar, false); assert.deepEqual(d.pendientes, ['j0']);
  }
});
test('una curva recortada sin perder el mercado sigue bloqueando', () => {
  const corta = { esUSDT: false, sinMercado: false, curva: curva.slice(0, 30) };
  const d = decidir(lectura(corta), publicado(), AHORA, lectura(corta, 60));
  assert.equal(d.publicar, false); assert.match(d.problemas[0], /curva de venta pasa de 95 a 30/);
});
test('los demás controles siguen: errores, mercados que faltan y lectura vieja', () => {
  const previa = lectura(sinMercado(), 60);
  for (const mala of [lectura(sinMercado(), 0, { errores: ['fallo'] }), lectura(sinMercado(), 0, { mercados: mercados(sinMercado()).slice(1) }), lectura(sinMercado(), 45)]) {
    const d = decidir(mala, publicado(), AHORA, previa);
    assert.equal(d.publicar, false); assert.ok(d.problemas.length > 0);
  }
});
