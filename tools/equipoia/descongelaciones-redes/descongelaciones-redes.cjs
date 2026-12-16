'use strict';
/* «Descongelaciones» en otras redes: cuánta moneda está saliendo del staking y cuándo queda libre. La de TRON la prepara aparte actualizar-desbloqueos.cjs (data/desbloqueos-trx.json).
   Uso: node descongelaciones-redes.cjs <salida.json> [--publicado data/descongelaciones-redes.json]
        deja el fichero compuesto en <salida> y escribe en la última línea { publicar, motivo, problemas:[..] }. Solo lectura de servicios públicos sin clave.

   QUÉ SE LEE (cada red tiene su propia forma de «salir», y el fichero lo dice con `tipo`):
   · Ethereum (tipo «cola»): los validadores con salida pedida (estado active_exiting) de un nodo público de la capa de consenso, y los que ya pueden retirar y aún
     tienen saldo (withdrawal_possible). Fecha = «época en que pueden retirar» convertida a día UTC. Se contrasta con un SEGUNDO nodo independiente.
   · Cosmos Hub (tipo «cola»): las desvinculaciones en curso de todos los validadores (fecha de fin = completion_time; el plazo de la red es el que dé /params).
   · Avalanche (tipo «bloqueo»): no hay cola de salida: todo el stake tiene una fecha de fin fijada de antemano (la del validador o la de cada delegación). Lo que acaba
     NO es una salida segura: muchos lo renuevan. Por eso se calcula y se rotula como «fin de bloqueo».
   · Solana (tipo «enfriamiento»): el sistema solo publica, por época, cuánto stake se está enfriando en total (historial de stake de la red); no hay lista por cuenta barata.
   Cada cantidad lleva su fecha de lectura, y el total en staking de cada red sale de su propia fuente para dar el porcentaje. */
const fs = require('node:fs');

const DIA_MS = 86400000;
const GENESIS_ETH = 1606824023, EPOCA_S = 384;          // 32 bloques de 12 s
const LEJOS = 1e15;                                       // «época lejana» (FAR_FUTURE_EPOCH): no es una fecha
const TOLERANCIA_ETH_PCT = 1;                             // diferencia máxima entre los dos nodos de Ethereum
const URLS = {
  ethA: 'https://ethereum-beacon-api.publicnode.com', ethB: 'https://lodestar-mainnet.chainsafe.io',
  ultraPartes: 'https://ultrasound.money/api/v2/fees/supply-parts',
  avax: ['https://avalanche-p-chain-rpc.publicnode.com', 'https://api.avax.network/ext/bc/P'],   // el oficial se queda sin cuota si se le piden cientos de consultas seguidas (429 con «vuelve en ~1 h»)
  cosmos: ['https://cosmos-rest.publicnode.com', 'https://rest.cosmos.directory/cosmoshub'],
  solana: 'https://api.mainnet-beta.solana.com',
  precios: 'https://coins.llama.fi/prices/current/coingecko:ethereum,coingecko:avalanche-2,coingecko:cosmos,coingecko:solana,coingecko:tron',
};
const IDS_PRECIO = { ethereum: 'coingecko:ethereum', avalanche: 'coingecko:avalanche-2', cosmos: 'coingecko:cosmos', solana: 'coingecko:solana', tron: 'coingecko:tron' };

const dia = (ms) => new Date(ms).toISOString().slice(0, 10);
const suma = (a) => a.reduce((s, x) => s + x, 0);
const redondea = (x, d = 0) => Math.round(x * 10 ** d) / 10 ** d;
const ventana = (cal, hoy, n) => { const fin = dia(Date.parse(hoy + 'T00:00:00Z') + n * DIA_MS); const v = cal.filter((c) => c.dia >= hoy && c.dia < fin); return { cantidad: redondea(suma(v.map((c) => c.cantidad)), 1), entradas: suma(v.map((c) => c.entradas)) }; };
// calendario por día a partir de [{dia, cantidad}], recortado a `max` días (lo posterior se suma en masTarde)
function calendarioDe(items, hoy, max) {
  const m = new Map(); for (const it of items) { const a = m.get(it.dia) || { cantidad: 0, entradas: 0 }; a.cantidad += it.cantidad; a.entradas += it.entradas || 1; m.set(it.dia, a); }
  const orden = [...m].sort((a, b) => (a[0] < b[0] ? -1 : 1)), limite = dia(Date.parse(hoy + 'T00:00:00Z') + max * DIA_MS);
  const cal = orden.filter(([d]) => d < limite).map(([d, a]) => ({ dia: d, cantidad: redondea(a.cantidad, 1), entradas: a.entradas }));
  const resto = orden.filter(([d]) => d >= limite); const masTarde = resto.length ? { cantidad: redondea(suma(resto.map(([, a]) => a.cantidad)), 1), entradas: suma(resto.map(([, a]) => a.entradas)), desde: limite } : null;
  return { cal, masTarde };
}
function top(m, n, f) { return [...m].sort((a, b) => b[1].cantidad - a[1].cantidad).slice(0, n).map(([k, a]) => f(k, a)); }

/* ---------- Ethereum ---------- */
const epocaAMs = (e) => (GENESIS_ETH + e * EPOCA_S) * 1000;
const lecturaEth = (lista) => { const v = Array.isArray(lista) ? lista : []; return { cuentas: v.length, eth: suma(v.map((x) => Number(x.balance) / 1e9)) }; };

/* ent = { salientes:[validadores active_exiting], posibles:[withdrawal_possible], segunda:[validadores active_exiting de OTRO nodo]|null, stakingGwei, precio, ahoraMs } */
function calcularEthereum(ent) {
  const problemas = [], avisos = [], hoy = dia(ent.ahoraMs);
  if (!Array.isArray(ent.salientes) || !Array.isArray(ent.posibles)) return { valida: false, problemas: ['el nodo no devolvió las listas de validadores'] };
  if (!(ent.stakingGwei > 0)) return { valida: false, problemas: ['sin el total en staking de Ethereum'] };
  const items = [], grupos = new Map(); let sinFecha = 0;
  for (const v of ent.salientes) {
    const eth = Number(v.balance) / 1e9, e = Number(v.validator && v.validator.withdrawable_epoch);
    if (!(eth >= 0) || !Number.isFinite(e) || e >= LEJOS) { sinFecha++; continue; }
    const d0 = dia(epocaAMs(e)), d = d0 < hoy ? hoy : d0; items.push({ dia: d, cantidad: eth });
    const cred = String(v.validator.withdrawal_credentials || ''), clave = /^0x0[12]/.test(cred) ? '0x' + cred.slice(-40) : 'sin dirección de retirada (credencial 0x00)';
    const g = grupos.get(clave) || { cantidad: 0, entradas: 0 }; g.cantidad += eth; g.entradas++; grupos.set(clave, g);
  }
  if (sinFecha) problemas.push(sinFecha + ' validadores sin fecha de retirada legible');
  // contraste con el segundo nodo
  let contraste = null; const A = lecturaEth(ent.salientes);
  if (Array.isArray(ent.segunda)) {
    const B = lecturaEth(ent.segunda), dif = Math.max(A.eth, B.eth) > 0 ? ((B.eth - A.eth) / Math.max(A.eth, B.eth)) * 100 : 0;
    contraste = { nodoA: { cuentas: A.cuentas, eth: redondea(A.eth) }, nodoB: { cuentas: B.cuentas, eth: redondea(B.eth) }, difPct: redondea(dif, 3) };
    if (Math.abs(dif) > TOLERANCIA_ETH_PCT) problemas.push('los dos nodos no coinciden: ' + A.cuentas + ' validadores / ' + redondea(A.eth) + ' ETH frente a ' + B.cuentas + ' / ' + redondea(B.eth) + ' ETH (' + redondea(dif, 2) + ' %)');
  } else avisos.push('sin segunda lectura de otro nodo: la cifra no se ha contrastado');
  const staking = ent.stakingGwei / 1e9, total = A.eth;
  const { cal, masTarde } = calendarioDe(items, hoy, 120);
  const posEth = suma(ent.posibles.map((v) => Number(v.balance) / 1e9));
  const bloque = {
    id: 'ethereum', nombre: 'Ethereum', simbolo: 'ETH', tipo: 'cola', plazo: 'Cola de salida de validadores: pueden retirar desde la fecha indicada y reciben el pago en el siguiente barrido automático de la red (puede tardar varios días más).',
    precioUsd: ent.precio || null, enStaking: redondea(staking),
    saliendo: { cantidad: redondea(total, 1), entradas: A.cuentas, unidad: 'validadores', pctStaking: redondea((total / staking) * 100, 2) },
    yaLibres: { cantidad: redondea(posEth, 1), entradas: ent.posibles.length, nota: 'Validadores que ya pueden retirar y todavía tienen saldo: el barrido automático de la red se lo va pagando por turnos.' },
    ventanas: { d7: ventana(cal, hoy, 7), d14: ventana(cal, hoy, 14), d30: ventana(cal, hoy, 30) },
    calendario: cal, masTarde,
    principales: top(grupos, 10, (k, a) => ({ id: k, cantidad: redondea(a.cantidad, 1), entradas: a.entradas, url: /^0x[0-9a-f]{40}$/i.test(k) ? 'https://etherscan.io/address/' + k : null })),
    contraste, hoy,
  };
  return { valida: problemas.length === 0, problemas, avisos, bloque };
}

/* ---------- Cosmos Hub ---------- */
/* ent = { desvinculaciones:[{delegator_address, validator_address, entries:[{completion_time, balance}]}], bondedUatom, plazoS, validadores, precio, ahoraMs } */
function calcularCosmos(ent) {
  const problemas = [], avisos = [], hoy = dia(ent.ahoraMs);
  if (!Array.isArray(ent.desvinculaciones)) return { valida: false, problemas: ['sin la lista de desvinculaciones'] };
  if (!(ent.bondedUatom > 0)) return { valida: false, problemas: ['sin el total en staking de Cosmos Hub'] };
  if (!(ent.validadores >= 50)) return { valida: false, problemas: ['solo ' + ent.validadores + ' validadores leídos: la lista está incompleta'] };
  const items = [], grupos = new Map(); let malas = 0;
  for (const u of ent.desvinculaciones) for (const e of u.entries || []) {
    const t = Date.parse(e.completion_time), atom = Number(e.balance) / 1e6;
    if (!Number.isFinite(t) || !(atom >= 0)) { malas++; continue; }
    items.push({ dia: dia(t), cantidad: atom });
    const g = grupos.get(u.delegator_address) || { cantidad: 0, entradas: 0 }; g.cantidad += atom; g.entradas++; grupos.set(u.delegator_address, g);
  }
  if (malas) problemas.push(malas + ' entradas de desvinculación sin fecha o cantidad legible');
  const staking = ent.bondedUatom / 1e6, total = suma(items.map((x) => x.cantidad)), { cal, masTarde } = calendarioDe(items, hoy, 120);
  const dias = ent.plazoS ? Math.round(ent.plazoS / 86400) : null;
  return { valida: problemas.length === 0, problemas, avisos, bloque: {
    id: 'cosmos', nombre: 'Cosmos Hub', simbolo: 'ATOM', tipo: 'cola', plazo: 'Cola de desvinculación' + (dias ? ' de ' + dias + ' días' : '') + ': cada entrada queda libre en su fecha de fin.',
    precioUsd: ent.precio || null, enStaking: redondea(staking),
    saliendo: { cantidad: redondea(total, 1), entradas: items.length, unidad: 'entradas', pctStaking: redondea((total / staking) * 100, 2) }, yaLibres: null,
    ventanas: { d7: ventana(cal, hoy, 7), d14: ventana(cal, hoy, 14), d30: ventana(cal, hoy, 30) }, calendario: cal, masTarde,
    principales: top(grupos, 10, (k, a) => ({ id: k, cantidad: redondea(a.cantidad, 1), entradas: a.entradas, url: 'https://www.mintscan.io/cosmos/address/' + k })), contraste: null, hoy,
  } };
}

/* ---------- Avalanche ---------- */
/* ent = { validadores:[{weight, endTime, delegatorCount, nodeID}], delegadoresPorNodo: Map(nodeID → { delegadores:[{weight,endTime}], delegatorWeight }), precio, ahoraMs }
   Cada lista de delegadores se comprueba contra el delegatorWeight de LA MISMA respuesta (la lista general del servidor va unos segundos por detrás: comparar con ella daba falsas alarmas de un delegador recién llegado). */
function calcularAvalanche(ent) {
  const problemas = [], avisos = [], hoy = dia(ent.ahoraMs);
  if (!Array.isArray(ent.validadores) || ent.validadores.length < 100) return { valida: false, problemas: ['solo ' + (ent.validadores || []).length + ' validadores leídos: la lista está incompleta'] };
  const items = []; let totalPropio = 0, totalDel = 0, sinLeer = 0;
  for (const v of ent.validadores) {
    const w = Number(v.weight) / 1e9, fin = Number(v.endTime) * 1000;
    if (!(w >= 0) || !Number.isFinite(fin)) { sinLeer++; continue; }
    totalPropio += w; items.push({ dia: dia(fin), cantidad: w });
    if (Number(v.delegatorCount) > 0) {
      const ds = ent.delegadoresPorNodo && ent.delegadoresPorNodo.get(v.nodeID);
      if (!ds || !Array.isArray(ds.delegadores)) { sinLeer++; continue; }
      let s = 0; for (const d of ds.delegadores) { const x = Number(d.weight) / 1e9; s += x; items.push({ dia: dia(Number(d.endTime) * 1000), cantidad: x }); }
      totalDel += s;
      if (Math.abs(s - Number(ds.delegatorWeight) / 1e9) > 1) problemas.push('los delegadores de ' + v.nodeID + ' suman ' + redondea(s) + ' AVAX y la misma respuesta del nodo dice ' + redondea(Number(ds.delegatorWeight) / 1e9));
    }
  }
  if (sinLeer) problemas.push(sinLeer + ' validadores o listas de delegadores sin leer');
  const staking = totalPropio + totalDel, { cal, masTarde } = calendarioDe(items, hoy, 120);
  return { valida: problemas.length === 0, problemas, avisos, bloque: {
    id: 'avalanche', nombre: 'Avalanche', simbolo: 'AVAX', tipo: 'bloqueo', plazo: 'No hay cola de salida: cada validador y cada delegación tienen una fecha de fin fijada de antemano. Lo que acaba queda libre, pero muchos lo renuevan: no es una salida segura.',
    precioUsd: ent.precio || null, enStaking: redondea(staking), saliendo: null, yaLibres: null,
    ventanas: { d7: ventana(cal, hoy, 7), d14: ventana(cal, hoy, 14), d30: ventana(cal, hoy, 30) }, calendario: cal, masTarde, principales: null, contraste: null, hoy,
    detalle: { validadores: ent.validadores.length, propio: redondea(totalPropio), delegado: redondea(totalDel), duracionMinDias: redondea(Math.min(...ent.validadores.map((v) => (Number(v.endTime) - Number(v.startTime)) / 86400)), 1), duracionMaxDias: redondea(Math.max(...ent.validadores.map((v) => (Number(v.endTime) - Number(v.startTime)) / 86400)), 1) },
  } };
}

/* ---------- Solana ---------- */
/* ent = { historia:[{epoch, effective, activating, deactivating}] (lamports), epoca:{epoch, inicioMs}, duracionEpocaS, precio, ahoraMs } */
function calcularSolana(ent) {
  const problemas = [], avisos = [], hoy = dia(ent.ahoraMs);
  const h = (ent.historia || []).slice().sort((a, b) => a.epoch - b.epoch);
  if (h.length < 100) return { valida: false, problemas: ['solo ' + h.length + ' épocas en el historial de stake'] };
  if (!(ent.duracionEpocaS > 3600 && ent.duracionEpocaS < 10 * 86400)) return { valida: false, problemas: ['no se pudo medir la duración de una época'] };
  const u = h[h.length - 1], staking = u.effective / 1e9, enf = u.deactivating / 1e9;
  const historia = h.slice(-60).map((x) => ({ epoca: x.epoch, desactivando: redondea(x.deactivating / 1e9), activando: redondea(x.activating / 1e9), efectivo: redondea(x.effective / 1e9), fecha: dia(ent.epoca.inicioMs - (ent.epoca.epoch - x.epoch) * ent.duracionEpocaS * 1000) }));
  return { valida: true, problemas, avisos: avisos.concat(['las fechas de las épocas son aproximadas: se calculan con la duración medida de las últimas épocas']), bloque: {
    id: 'solana', nombre: 'Solana', simbolo: 'SOL', tipo: 'enfriamiento', plazo: 'Solana solo publica, por época, cuánto stake se está enfriando en total (no hay lista por cuenta). Una cuenta que se desactiva tarda al menos una época completa en quedar libre; una época dura unas ' + redondea(ent.duracionEpocaS / 3600, 0) + ' horas.',
    precioUsd: ent.precio || null, enStaking: redondea(staking), saliendo: { cantidad: redondea(enf), entradas: null, unidad: null, pctStaking: redondea((enf / staking) * 100, 2), epoca: u.epoch },
    yaLibres: null, ventanas: null, calendario: null, masTarde: null, principales: null, contraste: null, hoy,
    historia, duracionEpocaH: redondea(ent.duracionEpocaS / 3600, 1),
  } };
}

/* Une las lecturas con lo ya publicado, red por red (la que falla conserva su bloque anterior, marcado «heredado»). */
function componer(lecturas, publicado, ahoraMs, opciones = {}) {
  const problemas = [], bloques = [], horasMin = opciones.horasMin != null ? opciones.horasMin : 5;
  for (const l of lecturas) {
    const previo = publicado && Array.isArray(publicado.redes) ? publicado.redes.find((r) => r.id === l.id) : null;
    if (l.valida && l.bloque) bloques.push({ ...l.bloque, leidoEn: new Date(ahoraMs).toISOString(), avisos: l.avisos && l.avisos.length ? l.avisos : undefined });
    else { problemas.push(l.nombre + ': ' + (l.problemas || []).join(' ; ')); if (previo) bloques.push({ ...previo, heredado: true }); }
  }
  const nuevas = lecturas.filter((l) => l.valida && l.bloque);
  if (!nuevas.length) return { resultado: null, publicar: false, motivo: 'ninguna red se leyó bien: no se publica y se deja lo anterior', problemas };
  const precios = opciones.precios && Object.keys(opciones.precios).length ? { ...opciones.precios, leidoEn: new Date(ahoraMs).toISOString() } : (publicado && publicado.precios) || null;   // el de TRX sirve para comparar TRON en dólares
  const resultado = { version: 1, precios, leidoEn: new Date(Math.min(...bloques.map((b) => Date.parse(b.leidoEn)))).toISOString(), ultimaLectura: new Date(Math.max(...bloques.map((b) => Date.parse(b.leidoEn)))).toISOString(), redes: bloques };
  if (!publicado || !Array.isArray(publicado.redes) || !publicado.redes.length) return { resultado, publicar: true, motivo: 'todavía no hay nada publicado', problemas };
  const sinPublicar = nuevas.filter((l) => !publicado.redes.some((r) => r.id === l.id)).map((l) => l.nombre);
  if (sinPublicar.length) return { resultado, publicar: true, motivo: 'todavía sin publicar: ' + sinPublicar.join(', '), problemas };
  const horas = (ahoraMs - Date.parse(publicado.ultimaLectura || publicado.leidoEn)) / 3600000;
  if (horas >= horasMin) return { resultado, publicar: true, motivo: 'han pasado ' + horas.toFixed(1) + ' h desde la última lectura publicada', problemas };
  return { resultado, publicar: false, motivo: 'lectura reciente (hace ' + horas.toFixed(1) + ' h): no se republica todavía', problemas };
}

/* ---------- lectura de la red ---------- */
async function http(url, opciones = {}) {
  let motivo = 'sin intentos';
  for (let k = 1; k <= (opciones.intentos || 4); k++) {
    try {
      const r = await fetch(url, { method: opciones.cuerpo ? 'POST' : 'GET', headers: { accept: 'application/json', ...(opciones.cuerpo ? { 'content-type': 'application/json' } : {}) }, body: opciones.cuerpo ? JSON.stringify(opciones.cuerpo) : undefined, signal: AbortSignal.timeout(opciones.timeoutMs || 90000) });
      if (r.status === 429 || r.status >= 500) { motivo = 'HTTP ' + r.status; await new Promise((s) => setTimeout(s, 2000 * k)); continue; }
      if (!r.ok) throw new Error('HTTP ' + r.status + ' en ' + url.slice(0, 80));
      return await r.json();
    } catch (e) { motivo = (e.cause && e.cause.code) || e.message; if (/HTTP 4\d\d/.test(motivo)) throw e; await new Promise((s) => setTimeout(s, 2000 * k)); }
  }
  throw new Error('no respondió (' + motivo + '): ' + url.slice(0, 90));
}
// ejecuta f sobre cada elemento con como mucho `n` a la vez
async function enParalelo(lista, n, f) { const out = new Array(lista.length); let i = 0; await Promise.all(Array.from({ length: Math.min(n, lista.length) }, async () => { while (i < lista.length) { const k = i++; out[k] = await f(lista[k], k); } })); return out; }
const rpcAvax = (pedir, base, method, params) => pedir(base, { cuerpo: { jsonrpc: '2.0', id: 1, method, params } }).then((j) => { if (j.error || !j.result) throw new Error('Avalanche: ' + JSON.stringify(j.error || j).slice(0, 120)); return j.result; });
const rpcSol = (pedir, method, params) => pedir(URLS.solana, { cuerpo: { jsonrpc: '2.0', id: 1, method, params } }).then((j) => { if (j.error || j.result === undefined) throw new Error('Solana ' + method + ': ' + JSON.stringify(j.error || j).slice(0, 120)); return j.result; });

async function leerCosmos(pedir) {
  let ultimo = null;
  for (const base of URLS.cosmos) {
    try {
      const vs = await pedir(base + '/cosmos/staking/v1beta1/validators?pagination.limit=1000'); const lista = vs.validators || [];
      const [pool, par] = await Promise.all([pedir(base + '/cosmos/staking/v1beta1/pool'), pedir(base + '/cosmos/staking/v1beta1/params')]);
      const porValidador = await enParalelo(lista, 4, async (v) => {
        const salida = []; let clave = null;
        for (let pag = 0; pag < 50; pag++) {
          const j = await pedir(base + '/cosmos/staking/v1beta1/validators/' + v.operator_address + '/unbonding_delegations?pagination.limit=500' + (clave ? '&pagination.key=' + encodeURIComponent(clave) : ''));
          salida.push(...(j.unbonding_responses || [])); clave = j.pagination && j.pagination.next_key; if (!clave) break;
        }
        return salida;
      });
      return { desvinculaciones: porValidador.flat(), bondedUatom: Number(pool.pool.bonded_tokens), plazoS: parseInt(par.params.unbonding_time, 10), validadores: lista.length };
    } catch (e) { ultimo = e; }
  }
  throw ultimo || new Error('Cosmos: ningún servidor respondió');
}

async function leer(pedir = http, ahoraMs = Date.now()) {
  const lecturas = [];
  const intento = async (id, nombre, f) => { try { const r = await f(); lecturas.push({ id, nombre, ...r }); } catch (e) { lecturas.push({ id, nombre, valida: false, problemas: [String(e.message).slice(0, 220)] }); } };
  let precios = {};
  try { const j = await pedir(URLS.precios); for (const [k, id] of Object.entries(IDS_PRECIO)) if (j.coins && j.coins[id]) precios[k] = j.coins[id].price; } catch { precios = {}; }
  await intento('ethereum', 'Ethereum', async () => {
    const q = (b, st) => pedir(b + '/eth/v1/beacon/states/head/validators?status=' + st, { timeoutMs: 180000 }).then((j) => j.data);
    const [salientes, posibles, partes] = await Promise.all([q(URLS.ethA, 'active_exiting'), q(URLS.ethA, 'withdrawal_possible'), pedir(URLS.ultraPartes)]);
    let segunda = null; try { segunda = await q(URLS.ethB, 'active_exiting'); } catch { segunda = null; }
    return calcularEthereum({ salientes, posibles, segunda, stakingGwei: Number(partes.beaconBalancesSum), precio: precios.ethereum, ahoraMs });
  });
  await intento('cosmos', 'Cosmos Hub', async () => calcularCosmos({ ...(await leerCosmos(pedir)), precio: precios.cosmos, ahoraMs }));
  await intento('avalanche', 'Avalanche', async () => {
    let ultimo = null;
    for (const base of URLS.avax) {
      try {
        const r = await rpcAvax(pedir, base, 'platform.getCurrentValidators', {}), vs = r.validators, con = vs.filter((v) => Number(v.delegatorCount) > 0);
        const mapa = new Map(); await enParalelo(con, 4, async (v) => { const x = await rpcAvax(pedir, base, 'platform.getCurrentValidators', { nodeIDs: [v.nodeID] }); const y = (x.validators || [])[0]; mapa.set(v.nodeID, y && Array.isArray(y.delegators) ? { delegadores: y.delegators, delegatorWeight: y.delegatorWeight } : null); });
        return calcularAvalanche({ validadores: vs, delegadoresPorNodo: mapa, precio: precios.avalanche, ahoraMs });
      } catch (e) { ultimo = e; }
    }
    throw ultimo || new Error('Avalanche: ningún servidor respondió');
  });
  await intento('solana', 'Solana', async () => {
    const [cuenta, e] = await Promise.all([rpcSol(pedir, 'getAccountInfo', ['SysvarStakeHistory1111111111111111111111111', { encoding: 'jsonParsed' }]), rpcSol(pedir, 'getEpochInfo', [])]);
    const info = cuenta && cuenta.value && cuenta.value.data && cuenta.value.data.parsed && cuenta.value.data.parsed.info; if (!Array.isArray(info)) throw new Error('Solana: el historial de stake no tiene el formato esperado');
    const ini = e.absoluteSlot - e.slotIndex, antes = ini - 10 * e.slotsInEpoch;
    const [t1, t0] = await Promise.all([rpcSol(pedir, 'getBlockTime', [ini]), rpcSol(pedir, 'getBlockTime', [antes])]);
    return calcularSolana({ historia: info.map((x) => ({ epoch: x.epoch, effective: Number(x.stakeHistory.effective), activating: Number(x.stakeHistory.activating), deactivating: Number(x.stakeHistory.deactivating) })), epoca: { epoch: e.epoch, inicioMs: t1 * 1000 }, duracionEpocaS: (t1 - t0) / 10, precio: precios.solana, ahoraMs });
  });
  lecturas.precios = precios;
  return lecturas;
}

module.exports = { calcularEthereum, calcularCosmos, calcularAvalanche, calcularSolana, componer, leer, ventana, calendarioDe, enParalelo, epocaAMs, TOLERANCIA_ETH_PCT };

if (require.main === module) {
  const salida = process.argv[2]; if (!salida) { console.error('Uso: node descongelaciones-redes.cjs <salida.json> [--publicado actual.json]'); process.exit(2); }
  const i = process.argv.indexOf('--publicado'); let pub = null; if (i > 0 && fs.existsSync(process.argv[i + 1])) { try { pub = JSON.parse(fs.readFileSync(process.argv[i + 1], 'utf8').replace(/^﻿/, '')); } catch { pub = null; } }
  leer().then((lecs) => {
    const r = componer(lecs, pub, Date.now(), { precios: lecs.precios });
    for (const l of lecs) console.log(l.id.padEnd(10), l.valida ? 'bien' + (l.avisos && l.avisos.length ? ' (avisos: ' + l.avisos.join(' ; ') + ')' : '') : 'FALLA: ' + (l.problemas || []).join(' ; '));
    if (r.resultado) { const tmp = salida + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(r.resultado)); fs.renameSync(tmp, salida); }
    console.log(JSON.stringify({ publicar: r.publicar, motivo: r.motivo, problemas: r.problemas }));
    process.exit(r.resultado ? 0 : 1);
  }).catch((e) => { console.error('FALLO: ' + (e && e.stack || e)); process.exit(1); });
}
