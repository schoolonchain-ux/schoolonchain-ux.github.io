'use strict';
// Pruebas de «Quema y emisión» en otras redes. Sin red: usan series inventadas con cuentas fáciles de comprobar a mano.   Uso: node --test quema-redes.test.cjs
const test = require('node:test'); const assert = require('node:assert/strict');
const Q = require('./quema-redes.cjs');
const DIA = 86400000, masDias = (d, k) => new Date(Date.parse(d + 'T00:00:00Z') + k * DIA).toISOString().slice(0, 10);
const INI = '2021-08-06', N = 1600, HOY = masDias(INI, N);   // HOY = el día de la lectura; el último día cerrado es el anterior

// Ethereum de mentira: la oferta sube 10 ETH al día, se queman 1.000 $ al día a 2 $ por ETH = 500 ETH al día → emisión 510 al día
function entradaEth({ saltar = [], sinQuema = [], extra = {} } = {}) {
  const supply = []; for (let k = 0; k <= N; k++) { const d = masDias(INI, k); if (saltar.includes(d)) continue; supply.push({ supply: 100000000 + 10 * k, timestamp: d + 'T00:00:00Z' }); }
  supply.push({ supply: 100000000 + 10 * N + 3, timestamp: HOY + 'T10:39:11Z' });
  const ingresosUsd = new Map(), precios = new Map(); for (let k = -3; k < N; k++) { const d = masDias(INI, k); if (!sinQuema.includes(d)) ingresosUsd.set(d, 1000); precios.set(d, 2); }
  const totalEth = 500 * N;   // N días cerrados desde INI
  return { supply, ingresosUsd, precios, hoy: HOY, quemaExacta: { since_burn: { sum: { eth: totalEth } }, since_merge: { sum: { eth: 500 * (N - Math.round((Date.parse('2022-09-15') - Date.parse(INI)) / DIA)) } }, d7: { sum: { usd: 7000, eth: 3500 } }, d30: { sum: { usd: 30000, eth: 15000 } } }, ...extra };
}

test('precios: los huecos se rellenan con el último precio conocido y se cuentan', () => {
  const m = new Map([['2026-01-01', 10], ['2026-01-03', 12]]);
  const r = Q.rellenarPrecios(m, '2026-01-01', '2026-01-05');
  assert.equal(r.rellenados, 3); assert.equal(r.precios.get('2026-01-02'), 10); assert.equal(r.precios.get('2026-01-05'), 12);
  const s = Q.rellenarPrecios(new Map([['2026-01-02', 7]]), '2026-01-01', '2026-01-02'); assert.equal(s.precios.get('2026-01-01'), 7, 'si el primer día no tiene precio se usa el primero que haya');
});

test('trimestre: 1-3 es T1, 4-6 T2, 7-9 T3, 10-12 T4', () => {
  assert.deepEqual(['2026-01-01', '2026-03-31', '2026-04-01', '2026-09-30', '2026-12-31'].map(Q.trimestre), ['2026-T1', '2026-T1', '2026-T2', '2026-T3', '2026-T4']);
});

test('Ethereum: emisión = cambio de oferta + quema; neto = cambio de oferta; trimestres y años suman sus días', () => {
  const r = Q.calcularEthereum(entradaEth()); assert.equal(r.valida, true, r.problemas.join(' | '));
  const b = r.bloque; assert.equal(b.dias, N); assert.equal(b.hasta, masDias(HOY, -1)); assert.equal(b.desde, INI);
  assert.equal(b.actual.netoDia, undefined, 'no se publica el neto de un solo día: la fuente revisa su serie'); assert.equal(b.actual.emisionDia, undefined); assert.equal(b.actual.quemaDia, undefined);
  assert.equal(b.actual.neto30d, 300); assert.equal(b.actual.quema30d, 15000); assert.equal(b.actual.emision30d, 15300);
  assert.equal(b.actual.netoAnualPct, Math.round((300 / b.actual.oferta) * (365 / 30) * 100 * 100) / 100);
  assert.equal(b.trimestres.reduce((s, t) => s + t.dias, 0), N); assert.equal(b.anios.reduce((s, t) => s + t.dias, 0), N);
  assert.equal(b.anios.reduce((s, t) => s + t.quema, 0), 500 * N); assert.equal(b.anios.reduce((s, t) => s + t.neto, 0), 10 * N); assert.equal(b.anios.reduce((s, t) => s + t.quemaUsd, 0), 1000 * N);
  assert.equal(b.trimestres[0].q, '2021-T3'); assert.equal(b.trimestres[0].dias, 56, 'del 6-ago al 30-sep de 2021');
  assert.equal(b.regimen.crece, true); assert.equal(b.regimen.desde, masDias(INI, 29), 'la suma de 30 días es positiva desde que hay 30 días');
});

test('Ethereum: se comprueba contra la quema exacta; si se desvía más de 1 % la red no es válida', () => {
  const ok = Q.calcularEthereum(entradaEth()); const lon = ok.bloque.contrastes.find((c) => c.id === 'londres'); assert.equal(lon.difPct, 0);
  const mal = entradaEth(); mal.quemaExacta.since_burn.sum.eth = 500 * N * 1.05;
  const r = Q.calcularEthereum(mal); assert.equal(r.valida, false); assert.match(r.problemas.join(' '), /se desvía/);
  const sin = entradaEth({ extra: { quemaExacta: null } }); const r2 = Q.calcularEthereum(sin); assert.equal(r2.valida, false); assert.match(r2.problemas.join(' '), /no se pudo comprobar/);
  const v30 = entradaEth(); v30.quemaExacta.d30.sum.usd = 20000; const r3 = Q.calcularEthereum(v30); assert.equal(r3.valida, true, 'la ventana de 30 días se enseña pero no invalida (la de la fuente no cuadra con su propio total)'); assert.ok(r3.bloque.contrastes.find((c) => c.id === '30d').difPct > 40);
});

test('Ethereum: la quema de 30 días se contrasta también con la deducida del cambio de oferta y la emisión estimada', () => {
  const e = entradaEth({ extra: { emisionPorSlotGwei: (510 / 7200) * 1e9 } }), r = Q.calcularEthereum(e); assert.equal(r.valida, true, r.problemas.join(' '));
  const c = r.bloque.contrastes.find((x) => x.id === '30d-deducida'); assert.ok(c, 'sale la fila'); assert.equal(c.estimada, true); assert.equal(c.calculado, 15000); assert.equal(c.exacto, 15000); assert.equal(c.difPct, 0);
  const alta = Q.calcularEthereum(entradaEth({ extra: { emisionPorSlotGwei: (600 / 7200) * 1e9 } })).bloque.contrastes.find((x) => x.id === '30d-deducida'); assert.equal(alta.exacto, 600 * 30 - 300); assert.ok(alta.difPct < 0);
  assert.equal(Q.calcularEthereum(entradaEth()).bloque.contrastes.some((x) => x.id === '30d-deducida'), false, 'sin la estimación de la fuente no hay fila');
});

test('Ethereum: un día que la fuente se salta se reparte a partes iguales y se avisa; muchos huecos invalidan; sin quema de un día invalida', () => {
  const d1 = masDias(INI, 800), r = Q.calcularEthereum(entradaEth({ saltar: [d1] })); assert.equal(r.valida, true); assert.equal(r.avisos.length, 1);
  assert.equal(r.bloque.anios.reduce((s, t) => s + t.neto, 0), 10 * N, 'el total no cambia');
  const muchos = Q.calcularEthereum(entradaEth({ saltar: [1, 2, 3, 4, 5, 6, 7].map((k) => masDias(INI, 100 + 2 * k)) })); assert.equal(muchos.valida, false); assert.match(muchos.problemas.join(' '), /faltan 7 días de oferta/);
  const sq = Q.calcularEthereum(entradaEth({ sinQuema: [masDias(INI, 900)] })); assert.equal(sq.valida, false); assert.match(sq.problemas.join(' '), /faltan 1 días de quema/);
  const corta = entradaEth(); corta.supply = corta.supply.slice(0, 100); assert.equal(Q.calcularEthereum(corta).valida, false);
});

test('Solana: emisión con la tasa del nodo (estimada), quema de DefiLlama a precio diario, neto y neto anual', () => {
  const ingresosUsd = new Map(), precios = new Map(); for (let k = 1; k <= 45; k++) { const d = masDias('2026-12-16', -k); ingresosUsd.set(d, 2000); precios.set(d, 100); }
  const r = Q.calcularSolana({ supplyLamports: 600e6 * 1e9, inflacion: { total: 0.0365, epoch: 1000 }, ingresosUsd, precios, hoy: '2026-12-16' });
  assert.equal(r.valida, true, r.problemas.join(' ')); const a = r.bloque.actual;
  assert.equal(a.oferta, 600e6); assert.equal(a.quemaDia, 20); assert.equal(a.quema30d, 600); assert.equal(a.emisionDia, 60000); assert.equal(a.emision30d, 1800000); assert.equal(a.neto30d, 1800000 - 600); assert.equal(a.emisionEstimada, true);
  assert.equal(a.netoAnualPct, Math.round(((1800000 - 600) / 600e6) * (365 / 30) * 100 * 100) / 100); assert.equal(r.bloque.hasta, '2026-12-15');
  assert.equal(Q.calcularSolana({ supplyLamports: 0, inflacion: { total: 0.03 }, ingresosUsd, precios, hoy: '2026-12-16' }).valida, false);
  const poco = new Map([...ingresosUsd].slice(0, 5)); assert.equal(Q.calcularSolana({ supplyLamports: 1e18, inflacion: { total: 0.03 }, ingresosUsd: poco, precios, hoy: '2026-12-16' }).valida, false);
});

test('componer: se publica la primera vez, con un día nuevo o pasadas 24 h; una red que falla conserva la suya (heredada); si fallan todas no se publica', () => {
  const eth = Q.calcularEthereum(entradaEth()), ahora = Date.parse(HOY + 'T12:00:00Z');
  const sol = { id: 'solana', nombre: 'Solana', valida: true, problemas: [], bloque: { id: 'solana', nombre: 'Solana', hasta: masDias(HOY, -1), actual: {} } };
  const lecs = [{ id: 'ethereum', nombre: 'Ethereum', ...eth }, sol];
  const primera = Q.componer(lecs, null, ahora); assert.equal(primera.publicar, true); assert.match(primera.motivo, /todavía no hay nada/); assert.equal(primera.resultado.redes.length, 2);
  const pub = primera.resultado;
  const igual = Q.componer(lecs, pub, ahora + 2 * 3600000); assert.equal(igual.publicar, false, 'mismo día y 2 h después: nada nuevo');
  const dia = Q.componer(lecs.map((l) => ({ ...l, bloque: { ...l.bloque, hasta: masDias(HOY, 0) } })), pub, ahora + 2 * 3600000); assert.equal(dia.publicar, true); assert.match(dia.motivo, /día nuevo/);
  const tarde = Q.componer(lecs, pub, ahora + 25 * 3600000); assert.equal(tarde.publicar, true); assert.match(tarde.motivo, /25\.0 h/);
  const cae = Q.componer([{ id: 'ethereum', nombre: 'Ethereum', ...eth }, { id: 'solana', nombre: 'Solana', valida: false, problemas: ['sin la oferta'] }], pub, ahora + 25 * 3600000);
  assert.equal(cae.publicar, true); const s = cae.resultado.redes.find((r) => r.id === 'solana'); assert.equal(s.heredado, true); assert.match(cae.problemas.join(' '), /Solana: sin la oferta/);
  const todas = Q.componer([{ id: 'ethereum', nombre: 'Ethereum', valida: false, problemas: ['x'] }, { id: 'solana', nombre: 'Solana', valida: false, problemas: ['y'] }], pub, ahora); assert.equal(todas.publicar, false); assert.equal(todas.resultado, null);
  const nueva = Q.componer(lecs, { ...pub, redes: pub.redes.filter((r) => r.id !== 'solana') }, ahora + 3600000); assert.equal(nueva.publicar, true); assert.match(nueva.motivo, /todavía sin publicar: Solana/);
  const inicial = Q.componer([{ id: 'ethereum', nombre: 'Ethereum', valida: false, problemas: ['no'] }, sol], null, ahora); assert.equal(inicial.resultado.redes.length, 1, 'una red nueva que falla simplemente no aparece');
});
