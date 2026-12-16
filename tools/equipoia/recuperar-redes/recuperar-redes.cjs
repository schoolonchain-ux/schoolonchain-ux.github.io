'use strict';
/* «Recuperar de préstamos» en otras redes: para cada mercado de préstamo, cuánto hay depositado, cuánto está prestado y cuánta CAJA queda (lo que de verdad se podría retirar hoy).
   Es solo la primera capa de lo que hace el panel de JustLend (que además mira la venta en sun.io, la salida oficial y los poderes del emisor del token, hechas a mano ficha a ficha):
   esas tres no se pueden repetir automáticamente en otros protocolos sin inventar, y la página lo dice.
   Uso: node recuperar-redes.cjs <salida.json> [--publicado data/recuperar-redes.json]   → deja el fichero en <salida> y escribe en la última línea { publicar, motivo, problemas:[..] }. Solo lectura de servicios públicos sin clave.

   FUENTE: DefiLlama «poolsBorrow» (gratuita; una sola petición con todos los protocolos y redes). Caja = depositado − prestado (se calcula aquí; no se usa el «tvl» de la fuente).
   SE DESCARTAN, y se cuentan en `descartados`:
   · los mercados donde la fuente cuenta la GARANTÍA y la deuda, no lo que prestan los depositantes (Morpho, Fluid, Frankencoin, Sky, Inverse FiRM…: traen `mintedCoin`): ahí «depositado − prestado» no significa nada;
   · JustLend (ya lo lee en cadena su propio panel), los de menos de 1 M$ depositado, y los incoherentes (prestado > depositado, o el «tvl» de la fuente no cuadra con depositado − prestado);
   CONTRASTE: la caja de los mayores mercados de Aave v3 en Ethereum se compara con la API propia de Aave; si se separa más de un 25 % se considera que la fuente va atrasada y no se publica. */
const fs = require('node:fs');

const URL_FUENTE = 'https://yields.llama.fi/poolsBorrow';
const URL_AAVE = 'https://api.v3.aave.com/graphql';
const MIN_DEPOSITADO = 1e6;
const TOLERANCIA_AAVE_PCT = 25;
const PROTOCOLOS = {
  'aave-v3': { n: 'Aave v3', u: 'https://app.aave.com/markets/' }, 'kamino-lend': { n: 'Kamino', u: 'https://app.kamino.finance/' }, 'jupiter-lend': { n: 'Jupiter Lend', u: 'https://jup.ag/lend' },
  'compound-v3': { n: 'Compound v3', u: 'https://app.compound.finance/' }, 'euler-v2': { n: 'Euler v2', u: 'https://app.euler.finance/' }, 'venus-core-pool': { n: 'Venus', u: 'https://app.venus.io/' },
  sparklend: { n: 'Spark', u: 'https://app.spark.fi/' }, 'navi-lending': { n: 'NAVI', u: 'https://app.naviprotocol.io/' }, save: { n: 'Save', u: 'https://save.finance/' }, dolomite: { n: 'Dolomite', u: 'https://app.dolomite.io/' },
  'hyperlend-pooled': { n: 'HyperLend', u: 'https://app.hyperlend.finance/' }, 'benqi-lending': { n: 'Benqi', u: 'https://app.benqi.fi/' }, 'moonwell-lending': { n: 'Moonwell', u: 'https://moonwell.fi/' },
};
const REDES = { BSC: 'BNB Chain', Tron: 'TRON', 'OP Mainnet': 'Optimism', Xlayer: 'X Layer' };
const nombreProtocolo = (id) => (PROTOCOLOS[id] ? PROTOCOLOS[id].n : id.split('-').map((x) => x[0].toUpperCase() + x.slice(1)).join(' '));
const redondea = (x, d = 0) => Math.round(x * 10 ** d) / 10 ** d;
const suma = (a) => a.reduce((s, x) => s + x, 0);

/* ---------- cálculo (puro) ---------- */
function seleccionar(filas) {
  const desc = { cdp: 0, justlend: 0, pequenos: 0, incoherentes: 0, sinNumeros: 0 }, cdpPor = {}, mercados = [];
  for (const p of filas) {
    if (p.project === 'justlend-v1') { desc.justlend++; continue; }
    if (p.mintedCoin != null && p.mintedCoin !== '') { desc.cdp++; cdpPor[p.project] = (cdpPor[p.project] || 0) + 1; continue; }
    const d = Number(p.totalSupplyUsd), b = Number(p.totalBorrowUsd), t = Number(p.tvlUsd);
    if (!(d >= 0) || !(b >= 0) || !(t >= 0)) { desc.sinNumeros++; continue; }
    if (d < MIN_DEPOSITADO) { desc.pequenos++; continue; }
    if (b > d * 1.01 || Math.abs(t - (d - b)) > 0.02 * d) { desc.incoherentes++; continue; }
    const caja = Math.max(0, d - b);
    mercados.push({ red: REDES[p.chain] || p.chain, protocolo: p.project, simbolo: String(p.symbol), depositado: redondea(d), prestado: redondea(b), caja: redondea(caja), cobertura: redondea(caja / d, 4), token: Array.isArray(p.underlyingTokens) && p.underlyingTokens[0] ? String(p.underlyingTokens[0]) : null, id: p.pool, meta: p.poolMeta ? String(p.poolMeta) : null });
  }
  mercados.sort((a, b) => b.depositado - a.depositado);
  desc.cdpProtocolos = Object.entries(cdpPor).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([p]) => nombreProtocolo(p));
  return { mercados, descartados: desc };
}

/* api = [{ simbolo, direccion, disponibleUsd }] de Aave v3 en Ethereum, o null. Compara la caja de los 6 mayores mercados de Aave v3 en Ethereum. */
function contrastarAave(mercados, api) {
  if (!Array.isArray(api) || !api.length) return null;
  const nuestros = mercados.filter((m) => m.protocolo === 'aave-v3' && m.red === 'Ethereum').slice(0, 6), filas = [];
  for (const m of nuestros) {
    const a = api.find((x) => (m.token && x.direccion && x.direccion.toLowerCase() === m.token.toLowerCase()) || x.simbolo === m.simbolo);
    if (a && a.disponibleUsd >= 0) filas.push({ simbolo: m.simbolo, nuestra: m.caja, aave: redondea(a.disponibleUsd) });
  }
  if (filas.length < 3) return null;
  const n = suma(filas.map((f) => f.nuestra)), a = suma(filas.map((f) => f.aave));
  return { mercados: filas, nuestra: redondea(n), aave: redondea(a), difPct: redondea(a > 0 ? (n / a - 1) * 100 : 0, 2) };
}

/* ent = { filas:[...poolsBorrow], aave:[...]|null, ahoraMs } */
function calcular(ent) {
  const problemas = [], avisos = [];
  if (!Array.isArray(ent.filas) || ent.filas.length < 1000) return { valida: false, problemas: ['la fuente trae solo ' + (ent.filas || []).length + ' mercados'] };
  const { mercados, descartados } = seleccionar(ent.filas);
  if (mercados.length < 150) return { valida: false, problemas: ['solo quedan ' + mercados.length + ' mercados utilizables tras los filtros'] };
  const dep = suma(mercados.map((m) => m.depositado));
  if (dep < 5e9) return { valida: false, problemas: ['el total depositado (' + redondea(dep / 1e9, 2) + ' mil M$) es demasiado bajo: la fuente va incompleta'] };
  const contraste = contrastarAave(mercados, ent.aave);
  if (!contraste) avisos.push('sin contraste con la API de Aave: no se pudo comprobar que la fuente esté al día');
  else if (Math.abs(contraste.difPct) > TOLERANCIA_AAVE_PCT) problemas.push('la caja de los mayores mercados de Aave v3 se separa un ' + contraste.difPct + ' % de la de la API de Aave (máximo ' + TOLERANCIA_AAVE_PCT + ' %): la fuente va atrasada');
  const por = new Map(); for (const m of mercados) { const a = por.get(m.protocolo) || { protocolo: m.protocolo, nombre: nombreProtocolo(m.protocolo), url: PROTOCOLOS[m.protocolo] ? PROTOCOLOS[m.protocolo].u : null, mercados: 0, depositado: 0, prestado: 0, caja: 0, redes: new Set() }; a.mercados++; a.depositado += m.depositado; a.prestado += m.prestado; a.caja += m.caja; a.redes.add(m.red); por.set(m.protocolo, a); }
  const protocolos = [...por.values()].map((a) => ({ ...a, depositado: redondea(a.depositado), prestado: redondea(a.prestado), caja: redondea(a.caja), redes: [...a.redes].sort() })).sort((a, b) => b.depositado - a.depositado);
  return { valida: problemas.length === 0, problemas, avisos, resultado: { resumen: { mercados: mercados.length, depositado: redondea(dep), prestado: redondea(suma(mercados.map((m) => m.prestado))), caja: redondea(suma(mercados.map((m) => m.caja))), protocolos: protocolos.length, redes: new Set(mercados.map((m) => m.red)).size }, descartados, contraste, protocolos, mercados } };
}

function componer(lectura, publicado, ahoraMs, opciones = {}) {
  const horasMin = opciones.horasMin != null ? opciones.horasMin : 2.5;
  if (!lectura.valida || !lectura.resultado) return { resultado: null, publicar: false, motivo: 'la lectura no es válida: no se publica y se deja lo anterior', problemas: lectura.problemas || [] };
  const resultado = { version: 1, leidoEn: new Date(ahoraMs).toISOString(), avisos: lectura.avisos && lectura.avisos.length ? lectura.avisos : undefined, ...lectura.resultado };
  if (!publicado || !Array.isArray(publicado.mercados) || !publicado.mercados.length) return { resultado, publicar: true, motivo: 'todavía no hay nada publicado', problemas: [] };
  const horas = (ahoraMs - Date.parse(publicado.leidoEn)) / 3600000;
  if (horas >= horasMin) return { resultado, publicar: true, motivo: 'han pasado ' + horas.toFixed(1) + ' h desde la última lectura publicada', problemas: [] };
  return { resultado, publicar: false, motivo: 'lectura reciente (hace ' + horas.toFixed(1) + ' h): no se republica todavía', problemas: [] };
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
const CONSULTA_AAVE = 'query{ markets(request:{chainIds:[1]}){ name reserves{ underlyingToken{symbol address} borrowInfo{ availableLiquidity{usd} } } } }';
async function leerAave(pedir) {
  const j = await pedir(URL_AAVE, { cuerpo: { query: CONSULTA_AAVE } });
  const mk = ((j && j.data && j.data.markets) || []).slice().sort((a, b) => b.reserves.length - a.reserves.length)[0];
  if (!mk) throw new Error('la API de Aave no devolvió mercados');
  return mk.reserves.filter((r) => r.borrowInfo && r.borrowInfo.availableLiquidity).map((r) => ({ simbolo: r.underlyingToken.symbol, direccion: r.underlyingToken.address, disponibleUsd: Number(r.borrowInfo.availableLiquidity.usd) }));
}
async function leer(pedir = http, ahoraMs = Date.now()) {
  let filas; try { const j = await pedir(URL_FUENTE); filas = j && j.data; } catch (e) { return { valida: false, problemas: ['la fuente no respondió: ' + String(e.message).slice(0, 160)] }; }
  let aave = null; try { aave = await leerAave(pedir); } catch { aave = null; }
  return calcular({ filas, aave, ahoraMs });
}

module.exports = { seleccionar, contrastarAave, calcular, componer, leer, PROTOCOLOS, nombreProtocolo, MIN_DEPOSITADO, TOLERANCIA_AAVE_PCT };

if (require.main === module) {
  const salida = process.argv[2]; if (!salida) { console.error('Uso: node recuperar-redes.cjs <salida.json> [--publicado actual.json]'); process.exit(2); }
  const i = process.argv.indexOf('--publicado'); let pub = null; if (i > 0 && fs.existsSync(process.argv[i + 1])) { try { pub = JSON.parse(fs.readFileSync(process.argv[i + 1], 'utf8').replace(/^﻿/, '')); } catch { pub = null; } }
  leer().then((lec) => {
    const r = componer(lec, pub, Date.now());
    console.log(lec.valida ? 'lectura bien' + (lec.avisos && lec.avisos.length ? ' (avisos: ' + lec.avisos.join(' ; ') + ')' : '') : 'FALLA: ' + (lec.problemas || []).join(' ; '));
    if (r.resultado) { const tmp = salida + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(r.resultado)); fs.renameSync(tmp, salida); }
    console.log(JSON.stringify({ publicar: r.publicar, motivo: r.motivo, problemas: r.problemas }));
    process.exit(r.resultado ? 0 : 1);
  }).catch((e) => { console.error('FALLO: ' + (e && e.stack || e)); process.exit(1); });
}
