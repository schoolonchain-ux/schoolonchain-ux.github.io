'use strict';
// Pruebas de «Descongelaciones» en otras redes. Sin red: datos inventados con cuentas fáciles de comprobar a mano.   Uso: node --test descongelaciones-redes.test.cjs
const test = require('node:test'); const assert = require('node:assert/strict');
const D = require('./descongelaciones-redes.cjs');
const AHORA = Date.parse('2026-12-16T12:00:00Z'), HOY = '2026-12-16', DIA = 86400000;
const diaDe = (ms) => new Date(ms).toISOString().slice(0, 10);
const epocaDe = (fechaIso) => Math.round((Date.parse(fechaIso) / 1000 - 1606824023) / 384);   // época que cae en esa fecha (a las 00:00 UTC)

// ---------- Ethereum ----------
const val = (balanceEth, fechaIso, cred = '0x01' + '0'.repeat(22) + 'a'.repeat(40)) => ({ balance: String(balanceEth * 1e9), status: 'active_exiting', validator: { withdrawable_epoch: String(epocaDe(fechaIso) + 5), withdrawal_credentials: cred, effective_balance: '32000000000' } });
const entEth = (extra = {}) => ({ salientes: [val(32, '2026-12-17T00:00:00Z'), val(32, '2026-12-17T00:00:00Z'), val(33, '2026-12-20T00:00:00Z', '0x01' + '0'.repeat(22) + 'b'.repeat(40)), val(32.5, '2027-01-05T00:00:00Z'), val(32, '2026-12-10T00:00:00Z')],
  posibles: [{ balance: String(32e9) }, { balance: String(35e9) }], stakingGwei: 44e6 * 1e9, precio: 1000, ahoraMs: AHORA, ...extra });

test('Ethereum: calendario por día (con fechas, no vacío), ventanas y total; el que dice una fecha pasada cuenta hoy', () => {
  const r = D.calcularEthereum(entEth({ segunda: null })); assert.equal(r.valida, true, r.problemas.join(' | ')); const b = r.bloque;
  assert.ok(b.calendario.length >= 3, 'el calendario tiene días (fallo que se coló una vez: comparar fechas con Math.max dejaba el calendario vacío)');
  assert.equal(b.saliendo.cantidad, 32 + 32 + 33 + 32.5 + 32); assert.equal(b.saliendo.entradas, 5);
  assert.deepEqual(b.calendario.find((c) => c.dia === '2026-12-17'), { dia: '2026-12-17', cantidad: 64, entradas: 2 });
  assert.equal(b.calendario[0].dia, HOY, 'la fecha ya pasada se cuenta en el día de la lectura'); assert.equal(b.calendario[0].cantidad, 32);
  assert.equal(b.ventanas.d7.cantidad, 32 + 64 + 33, 'hoy + 17 + 20 dentro de 7 días'); assert.equal(b.ventanas.d30.cantidad, 32 + 64 + 33 + 32.5);
  assert.equal(b.ventanas.d14.cantidad, b.ventanas.d7.cantidad);
  assert.equal(b.yaLibres.cantidad, 67); assert.equal(b.yaLibres.entradas, 2);
  assert.equal(b.enStaking, 44e6); assert.equal(b.saliendo.pctStaking, Math.round((b.saliendo.cantidad / 44e6) * 100 * 100) / 100);
  assert.equal(b.principales[0].id, '0x' + 'a'.repeat(40)); assert.equal(b.principales[0].url, 'https://etherscan.io/address/0x' + 'a'.repeat(40)); assert.equal(b.principales[0].entradas, 4);
  assert.deepEqual(r.avisos.length, 1, 'avisa de que no se contrastó con un segundo nodo');
});

test('Ethereum: dos nodos que coinciden se anotan; si discrepan más de 1 % la red no es válida; la credencial 0x00 se agrupa aparte', () => {
  const e = entEth(); e.segunda = e.salientes.slice(); const ok = D.calcularEthereum(e); assert.equal(ok.valida, true); assert.equal(ok.bloque.contraste.difPct, 0);
  const e2 = entEth(); e2.segunda = e2.salientes.slice(0, 3); const mal = D.calcularEthereum(e2); assert.equal(mal.valida, false); assert.match(mal.problemas.join(' '), /no coinciden/);
  const e3 = entEth(); e3.salientes.push(val(32, '2026-12-18T00:00:00Z', '0x00' + '0'.repeat(62))); e3.segunda = e3.salientes.slice(); const g = D.calcularEthereum(e3); assert.ok(g.bloque.principales.some((p) => /credencial 0x00/.test(p.id) && p.url === null));
  assert.equal(D.calcularEthereum({ ...entEth(), stakingGwei: 0 }).valida, false); assert.equal(D.calcularEthereum({ ...entEth(), salientes: null }).valida, false);
  const lejos = entEth(); lejos.salientes[0].validator.withdrawable_epoch = '18446744073709551615'; const l = D.calcularEthereum(lejos); assert.equal(l.valida, false); assert.match(l.problemas.join(' '), /sin fecha/);
});

// ---------- Cosmos ----------
const des = (deleg, entradas) => ({ delegator_address: deleg, validator_address: 'cosmosvaloper1x', entries: entradas.map(([f, atom]) => ({ completion_time: f + 'T10:00:00.5Z', balance: String(atom * 1e6) })) });
test('Cosmos: suma por día y por titular, en ATOM (6 decimales), con su plazo', () => {
  const r = D.calcularCosmos({ desvinculaciones: [des('cosmos1aaa', [['2026-12-17', 100], ['2026-12-28', 50]]), des('cosmos1bbb', [['2026-12-17', 20]])], bondedUatom: 1000 * 1e6, plazoS: 1814400, validadores: 180, precio: 2, ahoraMs: AHORA });
  assert.equal(r.valida, true, r.problemas.join(' ')); const b = r.bloque;
  assert.equal(b.saliendo.cantidad, 170); assert.equal(b.saliendo.entradas, 3); assert.equal(b.saliendo.pctStaking, 17); assert.equal(b.enStaking, 1000);
  assert.deepEqual(b.calendario.map((c) => [c.dia, c.cantidad]), [['2026-12-17', 120], ['2026-12-28', 50]]); assert.equal(b.ventanas.d7.cantidad, 120); assert.equal(b.ventanas.d14.cantidad, 170); assert.equal(D.ventana(b.calendario, HOY, 12).cantidad, 120, 'el 28 es el día 13: queda fuera de 12 días y dentro de 14');
  assert.equal(b.principales[0].id, 'cosmos1aaa'); assert.equal(b.principales[0].cantidad, 150); assert.match(b.principales[0].url, /mintscan\.io\/cosmos\/address\/cosmos1aaa$/); assert.match(b.plazo, /21 días/);
  assert.equal(D.calcularCosmos({ desvinculaciones: [], bondedUatom: 1e9, plazoS: 1814400, validadores: 20, ahoraMs: AHORA }).valida, false, 'pocos validadores = lista incompleta');
  assert.equal(D.calcularCosmos({ desvinculaciones: [des('c', [['fecha-mala', 1]])], bondedUatom: 1e9, plazoS: 1, validadores: 100, ahoraMs: AHORA }).valida, false);
  assert.equal(D.calcularCosmos({ desvinculaciones: [], bondedUatom: 1e9, plazoS: 1, validadores: 100, ahoraMs: AHORA }).valida, true, 'una cola vacía es una cola vacía');
});

// ---------- Avalanche ----------
const seg = (iso) => String(Date.parse(iso) / 1000);
const nAvax = (x) => String(x * 1e9);
const vs = (n) => Array.from({ length: n }, (_, i) => ({ nodeID: 'NodeID-' + i, weight: nAvax(2000), startTime: seg('2026-12-10T05:00:00Z'), endTime: seg('2026-12-20T05:00:00Z'), delegatorWeight: '0', delegatorCount: '0' }));
test('Avalanche: el propio stake acaba con el validador y cada delegación con su fecha; el total en staking suma ambos', () => {
  const v = vs(120); v[0].delegatorCount = '2'; v[0].delegatorWeight = nAvax(300); const mapa = new Map([['NodeID-0', { delegadores: [{ weight: nAvax(100), endTime: seg('2026-12-18T00:00:00Z') }, { weight: nAvax(200), endTime: seg('2027-06-01T00:00:00Z') }], delegatorWeight: nAvax(300) }]]);
  const r = D.calcularAvalanche({ validadores: v, delegadoresPorNodo: mapa, precio: 5, ahoraMs: AHORA }); assert.equal(r.valida, true, r.problemas.join(' ')); const b = r.bloque;
  assert.equal(b.tipo, 'bloqueo'); assert.equal(b.saliendo, null, 'no hay cola de salida'); assert.equal(b.enStaking, 120 * 2000 + 300);
  assert.equal(b.ventanas.d7.cantidad, 120 * 2000 + 100); assert.equal(b.masTarde.cantidad, 200, 'más allá de 120 días');
  assert.equal(b.detalle.propio, 240000); assert.equal(b.detalle.delegado, 300); assert.equal(b.detalle.duracionMinDias, 10); assert.equal(b.detalle.duracionMaxDias, 10);
  const sinLista = D.calcularAvalanche({ validadores: v, delegadoresPorNodo: new Map(), ahoraMs: AHORA }); assert.equal(sinLista.valida, false); assert.match(sinLista.problemas.join(' '), /sin leer/);
  const malSuma = D.calcularAvalanche({ validadores: v, delegadoresPorNodo: new Map([['NodeID-0', { ...mapa.get('NodeID-0'), delegatorWeight: nAvax(999) }]]), ahoraMs: AHORA }); assert.equal(malSuma.valida, false); assert.match(malSuma.problemas.join(' '), /suman/);
  // la lista general puede ir unos segundos por detrás: su delegatorWeight NO se usa para comprobar (fallo real del 16-dic: 275 AVAX de un delegador de hacía 47 s)
  const atrasada = D.calcularAvalanche({ validadores: v.map((x, i) => (i === 0 ? { ...x, delegatorWeight: nAvax(25) } : x)), delegadoresPorNodo: mapa, ahoraMs: AHORA }); assert.equal(atrasada.valida, true, atrasada.problemas.join(' '));
  assert.equal(D.calcularAvalanche({ validadores: vs(10), delegadoresPorNodo: new Map(), ahoraMs: AHORA }).valida, false, 'lista corta = incompleta');
});

// ---------- Solana ----------
test('Solana: el stake en enfriamiento de la última época, su porcentaje y fechas aproximadas con la duración medida de la época', () => {
  const hist = Array.from({ length: 200 }, (_, i) => ({ epoch: 900 + i, effective: 400e6 * 1e9, activating: 2e6 * 1e9, deactivating: (1e6 + i * 1000) * 1e9 }));
  const r = D.calcularSolana({ historia: hist, epoca: { epoch: 1100, inicioMs: AHORA - 3 * 3600000 }, duracionEpocaS: 93600, precio: 50, ahoraMs: AHORA }); assert.equal(r.valida, true, r.problemas.join(' ')); const b = r.bloque;
  assert.equal(b.saliendo.cantidad, 1e6 + 199 * 1000); assert.equal(b.saliendo.epoca, 1099); assert.equal(b.enStaking, 400e6); assert.equal(b.saliendo.pctStaking, Math.round(((1e6 + 199e3) / 400e6) * 100 * 100) / 100);
  assert.equal(b.historia.length, 60); assert.equal(b.historia[59].epoca, 1099); assert.equal(b.duracionEpocaH, 26); assert.equal(b.ventanas, null); assert.equal(b.calendario, null);
  assert.equal(b.historia[59].fecha, diaDe(AHORA - 3 * 3600000 - 1 * 93600 * 1000), 'la época 1099 empezó una época antes que la 1100');
  assert.ok(r.avisos.some((a) => /aproximadas/.test(a)));
  assert.equal(D.calcularSolana({ historia: hist.slice(0, 10), epoca: { epoch: 1, inicioMs: 0 }, duracionEpocaS: 93600, ahoraMs: AHORA }).valida, false);
  assert.equal(D.calcularSolana({ historia: hist, epoca: { epoch: 1100, inicioMs: AHORA }, duracionEpocaS: 5, ahoraMs: AHORA }).valida, false, 'duración de época absurda');
});

// ---------- composición y lectura ----------
test('componer: publica la primera vez, red nueva o pasadas 5 h; una red que falla conserva la suya (heredada); si fallan todas no publica', () => {
  const eth = D.calcularEthereum(entEth({ segunda: null })), cos = D.calcularCosmos({ desvinculaciones: [], bondedUatom: 1e9, plazoS: 1814400, validadores: 100, ahoraMs: AHORA });
  const lecs = [{ id: 'ethereum', nombre: 'Ethereum', ...eth }, { id: 'cosmos', nombre: 'Cosmos Hub', ...cos }];
  const primera = D.componer(lecs, null, AHORA); assert.equal(primera.publicar, true); assert.equal(primera.resultado.redes.length, 2); const pub = primera.resultado;
  assert.equal(D.componer(lecs, pub, AHORA + 2 * 3600000).publicar, false); assert.equal(D.componer(lecs, pub, AHORA + 6 * 3600000).publicar, true);
  const cae = D.componer([lecs[0], { id: 'cosmos', nombre: 'Cosmos Hub', valida: false, problemas: ['sin servidor'] }], pub, AHORA + 6 * 3600000); assert.equal(cae.resultado.redes.find((r) => r.id === 'cosmos').heredado, true); assert.match(cae.problemas.join(' '), /Cosmos Hub: sin servidor/);
  assert.equal(D.componer([{ id: 'ethereum', nombre: 'Ethereum', valida: false, problemas: ['x'] }], pub, AHORA).resultado, null);
  assert.match(D.componer(lecs, { ...pub, redes: pub.redes.slice(0, 1) }, AHORA + 3600000).motivo, /todavía sin publicar: Cosmos Hub/);
});

test('enParalelo: respeta el máximo de tareas a la vez y devuelve en orden', async () => {
  let activas = 0, maxima = 0; const r = await D.enParalelo([1, 2, 3, 4, 5, 6, 7, 8], 3, async (x) => { activas++; maxima = Math.max(maxima, activas); await new Promise((s) => setTimeout(s, 15)); activas--; return x * 2; });
  assert.deepEqual(r, [2, 4, 6, 8, 10, 12, 14, 16]); assert.ok(maxima <= 3 && maxima >= 2, 'máximo a la vez ' + maxima);
});

test('leer: con un servidor falso, las cuatro redes salen y cada una pide lo que toca (un segundo nodo para Ethereum, el de respaldo si falla el primero)', async () => {
  const llamadas = []; const nodoValidadores = (lista) => ({ data: lista });
  const salientes = entEth().salientes, posibles = entEth().posibles, hist = Array.from({ length: 150 }, (_, i) => ({ epoch: 900 + i, stakeHistory: { effective: 4e17, activating: 1e15, deactivating: 1e15 } }));
  const nodosAvax = vs(130).map((v, i) => (i === 0 ? { ...v, delegatorCount: '1', delegatorWeight: nAvax(50) } : v));
  const pedir = async (url, op = {}) => {
    llamadas.push(url.replace(/\?.*/, '') + (op.cuerpo ? ' ' + op.cuerpo.method : ''));
    if (url.includes('coins.llama.fi')) return { coins: { 'coingecko:ethereum': { price: 1000 }, 'coingecko:cosmos': { price: 1 }, 'coingecko:avalanche-2': { price: 5 }, 'coingecko:solana': { price: 50 }, 'coingecko:tron': { price: 0.28 } } };
    if (url.startsWith('https://ethereum-beacon-api.publicnode.com') && url.includes('active_exiting')) return nodoValidadores(salientes);
    if (url.startsWith('https://ethereum-beacon-api.publicnode.com') && url.includes('withdrawal_possible')) return nodoValidadores(posibles);
    if (url.startsWith('https://lodestar-mainnet.chainsafe.io')) return nodoValidadores(salientes);
    if (url.includes('supply-parts')) return { beaconBalancesSum: String(44e6 * 1e9) };
    if (url.startsWith('https://cosmos-rest.publicnode.com')) throw new Error('HTTP 503 en el primer servidor');   // fuerza el de respaldo
    if (url.startsWith('https://rest.cosmos.directory/cosmoshub')) {
      if (url.includes('/validators?')) return { validators: Array.from({ length: 100 }, (_, i) => ({ operator_address: 'cosmosvaloper' + i })) };
      if (url.endsWith('/pool')) return { pool: { bonded_tokens: String(1000 * 1e6) } }; if (url.endsWith('/params')) return { params: { unbonding_time: '1814400s' } };
      return { unbonding_responses: [], pagination: {} };
    }
    if (url.includes('avalanche-p-chain-rpc.publicnode.com')) {
      if (op.cuerpo.params.nodeIDs) return { result: { validators: [{ ...nodosAvax[0], delegators: [{ weight: nAvax(50), endTime: seg('2026-12-19T00:00:00Z') }], delegatorWeight: nAvax(50) }] } };
      return { result: { validators: nodosAvax } };
    }
    if (url.includes('api.mainnet-beta.solana.com')) {
      const m = op.cuerpo.method;
      if (m === 'getAccountInfo') return { result: { value: { data: { parsed: { info: hist } } } } };
      if (m === 'getEpochInfo') return { result: { epoch: 1050, absoluteSlot: 10000000, slotIndex: 100, slotsInEpoch: 432000 } };
      if (m === 'getBlockTime') return { result: op.cuerpo.params[0] > 0 ? Math.floor(AHORA / 1000) - 3600 * 5 - (10000000 - 100 - op.cuerpo.params[0]) / 432000 * 93600 : null };
    }
    throw new Error('petición no prevista: ' + url);
  };
  const lecs = await D.leer(pedir, AHORA); assert.deepEqual(lecs.map((l) => l.id + ':' + l.valida), ['ethereum:true', 'cosmos:true', 'avalanche:true', 'solana:true'], lecs.map((l) => (l.problemas || []).join(' ')).join(' | '));
  assert.ok(llamadas.some((u) => u.startsWith('https://lodestar-mainnet.chainsafe.io')), 'contrasta con el segundo nodo'); assert.equal(lecs[0].bloque.contraste.difPct, 0);
  assert.ok(llamadas.some((u) => u.startsWith('https://rest.cosmos.directory')), 'usó el servidor de respaldo de Cosmos');
  assert.equal(llamadas.filter((u) => u.includes('avalanche-p-chain-rpc') && u.includes('getCurrentValidators')).length, 2, 'una lista general y una consulta por cada validador con delegadores');
  assert.ok(!llamadas.some((u) => u.includes('api.avax.network')), 'el servidor oficial de Avalanche no se toca si el otro responde');
  assert.equal(lecs[0].bloque.precioUsd, 1000); assert.equal(lecs.precios.tron, 0.28, 'el precio de TRX se guarda para comparar TRON en dólares');
  const comp = D.componer(lecs, null, AHORA, { precios: lecs.precios }); assert.equal(comp.resultado.precios.tron, 0.28); assert.ok(comp.resultado.precios.leidoEn);
  assert.equal(D.componer(lecs, comp.resultado, AHORA + 1000, { precios: {} }).resultado.precios.tron, 0.28, 'si el precio no se pudo leer se conserva el anterior');
});
