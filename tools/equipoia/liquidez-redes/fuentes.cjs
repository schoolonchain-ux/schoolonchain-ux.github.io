'use strict';
// Consultas de solo lectura a los agregadores públicos (ParaSwap, KyberSwap, Jupiter) y a DefiLlama (precio de referencia). Nunca envía transacciones ni usa claves.
// Cada lector devuelve { estado: 'ok' | 'sinruta' | 'error', salida?, partes?, usdEntrada?, motivo? }:
//   ok       = hay cotización;
//   sinruta  = el servicio contesta, de forma definitiva, que ese importe no se puede vender (pérdida de más del 90 %, ruta inexistente o importe por encima de su máximo);
//   error    = el servicio falló o contestó algo que no entendemos: NO es «no cabe», es «no se pudo leer» (la lectura no se da por completa).
const URLS = require('./urls.js');
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));

// Un cliente por servicio: las peticiones salen separadas por una pausa mínima (aunque varias esperen a la vez: cada una reserva su turno), y se reintenta ante 429 y errores del servidor.
// 429 (demasiadas peticiones): espera larga y creciente. 5xx (p. ej. KyberSwap «service temporarily overloaded», que contesta en 0,1 s): espera corta, porque reintentar enseguida suele bastar.
function crearCliente({ esperaMs = 500, cabeceras = {} } = {}) {
  let proximo = 0;
  const turno = async () => { const t = Math.max(Date.now(), proximo); proximo = t + esperaMs; const esp = t - Date.now(); if (esp > 0) await dormir(esp); };
  return async function pedir(url, { intentos = 5, timeoutMs = 30000 } = {}) {
    let motivo = 'sin intentos';
    for (let i = 0; i < intentos; i++) {
      await turno();
      try {
        const r = await fetch(url, { headers: { accept: 'application/json', ...cabeceras }, signal: AbortSignal.timeout(timeoutMs) });
        const texto = await r.text(); let json = null; try { json = JSON.parse(texto); } catch { /* no es JSON */ }
        if (r.status === 429 || r.status >= 500) { motivo = 'HTTP ' + r.status + ' ' + texto.replace(/\s+/g, ' ').slice(0, 100); await dormir(r.status === 429 ? Math.min(20000, 3000 * 2 ** i) : Math.min(4000, 1000 * (1 + Math.floor(i / 2)))); continue; }
        return { status: r.status, json, texto: texto.replace(/\s+/g, ' ').slice(0, 200) };
      } catch (e) { motivo = (e.cause && e.cause.code) || e.message; await dormir(1500 * (i + 1)); }
    }
    return { status: 0, json: null, texto: String(motivo).slice(0, 200) };
  };
}

const redondea = (x, d) => Math.round(x * 10 ** d) / 10 ** d;
const MARCAS = { uniswap: 'Uniswap', pancakeswap: 'PancakeSwap', sushiswap: 'SushiSwap', balancer: 'Balancer', aerodrome: 'Aerodrome' };
const bonito = (x) => String(x).replace(/^(uniswap|pancakeswap|sushiswap|balancer|aerodrome)(v\d)$/i, (m, a, v) => MARCAS[a.toLowerCase()] + ' ' + v.toUpperCase());
// reparto: Map(nombre → peso) → los 5 mayores (fracción del total, 3 decimales) y «otras» con el resto si pesa algo
function resumeReparto(mapa) {
  let total = 0; for (const v of mapa.values()) total += v; if (!(total > 0)) return [];
  const orden = [...mapa.entries()].map(([k, v]) => [bonito(k), v / total]).sort((a, b) => b[1] - a[1]);
  const top = orden.slice(0, 5).map(([k, v]) => [k, redondea(v, 3)]).filter((x) => x[1] >= 0.001);
  const resto = orden.slice(5).reduce((s, x) => s + x[1], 0); if (resto >= 0.01) top.push(['otras', redondea(resto, 3)]);
  return top;
}

// El reparto que se enseña es el del PRIMER salto de cada camino: dónde se vende la moneda (los saltos siguientes, p. ej. pasar de WETH a USDC por otra plataforma, no cuentan).
function repartoParaSwap(pr) {
  const acc = new Map();
  for (const ruta of pr.bestRoute || []) { const sw = (ruta.swaps || [])[0]; if (!sw) continue; for (const se of sw.swapExchanges || []) acc.set(se.exchange, (acc.get(se.exchange) || 0) + (ruta.percent / 100) * (se.percent / 100)); }
  return resumeReparto(acc);
}
function repartoKyber(rs) {   // route = lista de saltos sueltos (cada uno con su tokenIn/tokenOut y su swapAmount): se cuentan los que venden la moneda de entrada
  const acc = new Map(); const entrada = Number(rs.amountIn), tin = String(rs.tokenIn || '').toLowerCase();
  for (const camino of rs.route || []) for (const sw of camino) { if (tin && sw.tokenIn && String(sw.tokenIn).toLowerCase() !== tin) continue; acc.set(sw.exchange, (acc.get(sw.exchange) || 0) + Number(sw.swapAmount) / entrada); }
  return resumeReparto(acc);
}
function repartoJupiter(j) {
  const acc = new Map(); const primeros = (j.routePlan || []).filter((p) => !p.swapInfo.inputMint || !j.inputMint || p.swapInfo.inputMint === j.inputMint);
  for (const p of primeros) acc.set(p.swapInfo.label, (acc.get(p.swapInfo.label) || 0) + p.percent);
  return resumeReparto(acc);
}

function leerParaSwap(resp, red) {
  const j = resp.json;
  if (resp.status === 200 && j && j.priceRoute && j.priceRoute.destAmount != null) {
    const pr = j.priceRoute;
    return { estado: 'ok', salida: Number(pr.destAmount) / 10 ** red.estable.decimales, partes: repartoParaSwap(pr), usdEntrada: Number(pr.srcUSD) > 0 ? Number(pr.srcUSD) : null };
  }
  const msg = String(j && j.error ? j.error : resp.texto || '');
  if (resp.status === 400 && /ESTIMATED_LOSS_GREATER_THAN_MAX_IMPACT|No routes found|not enough liquidity/i.test(msg)) return { estado: 'sinruta', motivo: msg.slice(0, 80) };
  return { estado: 'error', motivo: 'HTTP ' + resp.status + ' ' + msg.slice(0, 100) };
}
function leerKyber(resp, red) {
  const j = resp.json;
  if (resp.status === 200 && j && j.data && j.data.routeSummary && j.data.routeSummary.amountOut != null) {
    const rs = j.data.routeSummary;
    return { estado: 'ok', salida: Number(rs.amountOut) / 10 ** red.estable.decimales, partes: repartoKyber(rs), usdEntrada: Number(rs.amountInUsd) > 0 ? Number(rs.amountInUsd) : null };
  }
  const msg = String(j && j.message ? j.message : resp.texto || ''), code = j && j.code;
  if (resp.status === 400 && (code === 4008 || code === 4009 || /route not found|no route|greater than max allowed/i.test(msg))) return { estado: 'sinruta', motivo: msg.slice(0, 80) };
  return { estado: 'error', motivo: 'HTTP ' + resp.status + ' ' + msg.slice(0, 100) };
}
function leerJupiter(resp, red) {
  const j = resp.json;
  if (resp.status === 200 && j && j.outAmount != null) return { estado: 'ok', salida: Number(j.outAmount) / 10 ** red.estable.decimales, partes: repartoJupiter(j), usdEntrada: null };
  const cod = j && j.errorCode ? String(j.errorCode) : '', msg = String(j && j.error ? j.error : resp.texto || '');
  if (resp.status === 400 && /NO_ROUTES_FOUND|COULD_NOT_FIND_ANY_ROUTE|TOKEN_NOT_TRADABLE/i.test(cod)) return { estado: 'sinruta', motivo: (cod || msg).slice(0, 80) };
  return { estado: 'error', motivo: 'HTTP ' + resp.status + ' ' + (cod ? cod + ' ' : '') + msg.slice(0, 100) };
}
const LECTORES = { ParaSwap: leerParaSwap, KyberSwap: leerKyber, Jupiter: leerJupiter };
const CABECERAS = { KyberSwap: { 'x-client-id': 'web-liquidez' } };   // KyberSwap pide identificar al cliente; sin datos personales

// Precio de referencia (USD) y decimales de cada token: DefiLlama, un solo pedido por red. Devuelve Map(direccion en minúsculas → {precio, decimales, simbolo, confianza}).
async function leerPrecios(pedir, red) {
  const resp = await pedir(URLS.precios(red, red.tokens.map((t) => t.direccion)));
  if (resp.status !== 200 || !resp.json || !resp.json.coins) throw new Error('DefiLlama no contestó bien (' + resp.status + ' ' + resp.texto.slice(0, 80) + ')');
  const m = new Map();
  for (const t of red.tokens) { const c = resp.json.coins[red.llama + ':' + t.direccion]; if (c && c.price > 0 && Number.isInteger(c.decimals)) m.set(t.direccion.toLowerCase(), { precio: c.price, decimales: c.decimals, simbolo: c.symbol, confianza: c.confidence }); }
  return m;
}

module.exports = { crearCliente, leerParaSwap, leerKyber, leerJupiter, LECTORES, CABECERAS, leerPrecios, repartoParaSwap, repartoKyber, repartoJupiter, resumeReparto, dormir };
