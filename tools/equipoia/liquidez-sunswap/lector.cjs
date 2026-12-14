'use strict';
// LECTOR DEL ESTADO DE SUNSWAP (SOLO LECTURA, sin claves): lee de TronGrid, por JSON-RPC `eth_call`, el estado ACTUAL de los mercados que le pidas.
//   V1: saldo de TRX y del token del exchange · V2: getReserves · V3/V4: estado del pool (raíz de precio, tick, liquidez activa, comisiones) y MAPA DE TICKS leído con los lectores oficiales
//   (TickLens de V3 y de V4) en una ventana de ±VENTANA ticks (≈ ×0,55 … ×1,82 el precio). Cada pool se comprueba antes y después de leer sus ticks (como en la investigación).
// Muchas lecturas van JUNTAS dentro de un solo eth_call al contrato agregador Multicall3 (código verificado en TronScan; no guarda nada, no tiene dueño y solo reenvía las llamadas).
// Antes se usaban lotes JSON-RPC (una lista de peticiones): desde el 23-nov-2026 TronGrid sin clave los rechaza con HTTP 429 aunque lleven un solo elemento (medido el 14-dic-2026).
// Nunca envía transacciones. Un tope de ~3 peticiones/s y, ante un 429, se espera lo que pida el servidor (TronGrid sin clave).
const NL = String.fromCharCode(10);
const TG = 'https://api.trongrid.io'; const RPC = TG + '/jsonrpc';
const AL = { v3Lens: 'TBBjWiPHouzEx2QRjBzTw9EA8YjG43XiAi', v4Lens: 'TTuDCMoRaAKGL4V1gmJpmRKpDQz2ZCRQZL', v4PM: 'TVjuTE3V5bMVdpfNhid8kD2v35T2k1u1Br' };
// selectores (keccak256 de la firma, calculados con el módulo keccak de ChainScope)
const S = { getReserves: '0902f1ac', balanceOf: '70a08231', slot0: '3850c7bd', liquidity: '1a686502', fee: 'ddca3f43', v4Slot0: 'c815641c', v4Liq: 'fa6793d5', v3Ticks: '351fb478', v4Ticks: 'b4cf4996' };
const A58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
function hex20(a) { if (/^[0-9a-fA-F]{40}$/.test(a)) return a.toLowerCase(); let n = 0n; for (const c of a) { const i = A58.indexOf(c); if (i < 0) throw new Error('dirección no válida ' + a); n = n * 58n + BigInt(i); } const h = n.toString(16).padStart(50, '0'); return h.slice(2, 42); }
const w = h => String(h).replace(/^0x/, '').padStart(64, '0');
const wu = v => { v = BigInt(v); return (v < 0n ? (1n << 256n) + v : v).toString(16).padStart(64, '0'); };
const wa = a => w(hex20(a));
const sg = x => x == null ? null : (x >= (1n << 255n) ? x - (1n << 256n) : x);
const dormir = ms => new Promise(r => setTimeout(r, ms));
let ultima = 0;
async function post(url, cuerpo, intentos = 8) {
  let motivo = 'sin intentos';   // lo que contestó el servidor la última vez: va en el error para que el registro diga la causa real
  for (let i = 0; i < intentos; i++) {
    const esp = 340 - (Date.now() - ultima); if (esp > 0) await dormir(esp); ultima = Date.now();
    try {
      const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify(cuerpo), signal: AbortSignal.timeout(30000) });
      const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch { /* no es JSON */ }
      motivo = 'HTTP ' + r.status + ' ' + t.replace(/\s+/g, ' ').slice(0, 160);
      if (r.status === 429 || (j && /frequency limit|rate limit/i.test(String(j.Error || (j.error && j.error.message) || '')))) {
        // «…the query server is suspended for N s»: se espera eso y, si se repite, cada vez más (hasta 31 s)
        const pide = /suspended for (\d+)\s*s/i.exec(t); await dormir(1000 * (pide ? Math.max(Number(pide[1]) + 1, Math.min(3 * (i + 1), 31)) : 31)); continue;
      }
      if (!r.ok || j == null) { await dormir(2000 * (i + 1)); continue; }
      return j;
    } catch (e) { motivo = e.name + ': ' + e.message + (e.cause ? ' (' + (e.cause.code || e.cause.message) + ')' : ''); await dormir(2000 * (i + 1)); }
  }
  throw new Error('TronGrid no da respuesta válida tras ' + intentos + ' intentos (' + url + '): ' + motivo);
}
// ---------- lecturas agregadas (Multicall3.aggregate3, con fallos permitidos en cada llamada) ----------
const MC = 'TEazPvZwDjDtFeJupyo7QunvnrnUjPH8ED';
const SEL_AGG = '82ad56cb';   // aggregate3((address,bool,bytes)[])
const SEL_SALDO = '4d2301cc';   // getEthBalance(address): el saldo de TRX (en sun), lo mismo que eth_getBalance
const TAM_TICKS = 10;   // lecturas de ticks por consulta: TRON corta por tiempo de cálculo; con 12 caben las 23 zonas más densas y con 16 ya no (14-dic-2026)
function codificarAgregado(llamadas) {
  const elems = llamadas.map(c => w(hex20(c.a)) + wu(1) + wu(96) + wu(c.data.length / 2) + c.data.padEnd(Math.ceil(c.data.length / 64) * 64, '0'));
  let pos = llamadas.length * 32; const offs = elems.map(e => { const o = wu(pos); pos += e.length / 2; return o; });
  return SEL_AGG + wu(32) + wu(llamadas.length) + offs.join('') + elems.join('');
}
function decodificarAgregado(hex) {
  const num = o => { const h = hex.slice(o * 2, o * 2 + 64); if (h.length !== 64) throw new Error('respuesta agregada cortada'); return Number(BigInt('0x' + h)); };
  const base = num(0), n = num(base), ini = base + 32; const out = [];
  for (let i = 0; i < n; i++) {
    const e = ini + num(ini + i * 32), ok = num(e) === 1, b = e + num(e + 32), l = num(b), h = hex.slice((b + 32) * 2, (b + 32 + l) * 2);
    if (h.length !== l * 2) throw new Error('respuesta agregada cortada');
    out.push({ ok, hex: h });
  }
  return out;
}
// una sola lectura, directa al contrato (sin agregador)
async function suelta(s) {
  const r = await post(RPC, s.metodo === 'eth_getBalance' ? { jsonrpc: '2.0', id: 1, method: 'eth_getBalance', params: ['0x' + hex20(s.a), 'latest'] } : { jsonrpc: '2.0', id: 1, method: 'eth_call', params: [{ to: '0x' + hex20(s.a), data: '0x' + s.data }, 'latest'] });
  if (typeof r.result === 'string') { const hex = r.result.replace(/^0x/, ''); return hex ? { ok: true, hex } : { ok: false, error: 'respuesta vacía' }; }
  if (r.error) return { ok: false, error: r.error.message || JSON.stringify(r.error) };
  throw new Error('TronGrid rechaza la consulta: ' + JSON.stringify(r).slice(0, 160));
}
// sub = { a, data } (eth_call con los datos ya codificados) | { metodo: 'eth_getBalance', a }
// Si TronGrid rechaza el grupo entero por tiempo de cálculo o energía, se parte por la mitad. Una llamada solo se da por fallida si también falla ella sola, preguntada directamente.
async function lote(subs, tam = 50) {
  const out = new Array(subs.length);
  const llamadas = subs.map(s => s.metodo === 'eth_getBalance' ? { a: MC, data: SEL_SALDO + wa(s.a) } : s);
  async function tramo(ini, fin) {
    if (fin - ini === 1) { out[ini] = await suelta(subs[ini]); return; }
    const trozo = llamadas.slice(ini, fin);
    const r = await post(RPC, { jsonrpc: '2.0', id: 1, method: 'eth_call', params: [{ to: '0x' + hex20(MC), data: '0x' + codificarAgregado(trozo) }, 'latest'] });
    if (typeof r.result === 'string' && r.result.length > 2) {
      const res = decodificarAgregado(r.result.slice(2)); if (res.length !== trozo.length) throw new Error('respuesta agregada incompleta: ' + res.length + ' de ' + trozo.length);
      for (let k = 0; k < res.length; k++) {
        if (res[k].ok && res[k].hex) out[ini + k] = { ok: true, hex: res[k].hex };
        else await tramo(ini + k, ini + k + 1);   // fallida o vacía dentro del grupo: se pregunta sola
      }
      return;
    }
    const msg = String((r.error && r.error.message) || r.Error || JSON.stringify(r)).slice(0, 160);
    if (!/timeout|energy|revert|operation|out_of/i.test(msg)) throw new Error('TronGrid rechaza la consulta: ' + msg);
    const medio = ini + (trozo.length >> 1); await tramo(ini, medio); await tramo(medio, fin);
  }
  for (let i = 0; i < subs.length; i += tam) await tramo(i, Math.min(i + tam, subs.length));
  return out;
}
const hx = (r, i = 0) => (r && r.ok && r.hex && r.hex.length >= (i + 1) * 64) ? r.hex.slice(i * 64, (i + 1) * 64) : null;
const bi = (r, i = 0) => { const h = hx(r, i); return h == null ? null : BigInt('0x' + h); };
const llamada = (a, sel, ...args) => ({ a, data: sel + args.join('') });
function decodificarTicks(hex) {
  const off = Number(BigInt('0x' + hex.slice(0, 64))) * 2; const n = Number(BigInt('0x' + hex.slice(off, off + 64))); const filas = [];
  for (let i = 0; i < n; i++) { const b = off + 64 + i * 192; const t = BigInt('0x' + hex.slice(b, b + 64)), ln = BigInt('0x' + hex.slice(b + 64, b + 128)), lg = BigInt('0x' + hex.slice(b + 128, b + 192)); filas.push({ tick: Number(sg(t)), liquidityNet: sg(ln), liquidityGross: lg }); }
  return filas;
}
const limPal = ts => ({ min: Math.floor(Math.floor(-887272 / ts) / 256), max: Math.floor(Math.floor(887272 / ts) / 256) });
async function estadoCL(mercados) {
  const res = new Map();
  // el precio y la liquidez de cada pool van en la misma consulta, es decir, del mismo bloque
  const r = await lote(mercados.flatMap(m => m.version === 'V3' ? [llamada(m.direccion, S.slot0), llamada(m.direccion, S.liquidity)] : [llamada(AL.v4PM, S.v4Slot0, m.direccion.replace(/^0x/, '')), llamada(AL.v4PM, S.v4Liq, m.direccion.replace(/^0x/, ''))]));
  mercados.forEach((m, i) => { const s = r[2 * i], l = r[2 * i + 1]; res.set(m.id, m.version === 'V3' ? { sqrtP: bi(s, 0), tick: sg(bi(s, 1)), L: bi(l) } : { sqrtP: bi(s, 0), tick: sg(bi(s, 1)), protocolFee: bi(s, 2), lpFee: bi(s, 3), L: bi(l) }); });
  return res;
}
const igualCL = (a, b) => a && b && a.sqrtP === b.sqrtP && a.tick === b.tick && a.L === b.L && a.lpFee === b.lpFee && a.protocolFee === b.protocolFee;
async function bloque() { const b = await post(TG + '/wallet/getnowblock', {}); return { n: b.block_header.raw_data.number, ts: new Date(b.block_header.raw_data.timestamp).toISOString() }; }
// mercados: lista de mercados.json. Devuelve el estado de todos. El mapa de ticks se lee en una ventana de ±palabrasPorLado palabras del bitmap alrededor del tick actual (60 palabras = ±15.360 ticks con espaciado 1; ±153.600 con espaciado 10).
async function leerEstado(mercados, { palabrasPorLado = 60, rondasMax = 4, log = () => {}, conBloque = true } = {}) {
  const out = { v1: {}, v2: {}, cl: {}, errores: [], aviso: [] };
  if (conBloque) out.bloqueInicio = await bloque();
  const V1 = mercados.filter(m => m.version === 'V1'), V2 = mercados.filter(m => m.version === 'V2'), CL = mercados.filter(m => m.version === 'V3' || m.version === 'V4');
  { const t = await lote(V1.map(m => ({ metodo: 'eth_getBalance', a: m.direccion }))), k = await lote(V1.map(m => llamada(m.token1, S.balanceOf, wa(m.direccion))));
    V1.forEach((m, i) => { const trx = t[i].ok ? BigInt('0x' + (t[i].hex || '0')) : null, tok = bi(k[i]); if (trx == null || tok == null) out.errores.push({ id: m.id, error: 'saldo no legible' }); else out.v1[m.id] = { trx: String(trx), token: String(tok) }; }); log('V1 ' + V1.length); }
  { const rs = await lote(V2.map(m => llamada(m.direccion, S.getReserves)));
    V2.forEach((m, i) => { const r0 = bi(rs[i], 0), r1 = bi(rs[i], 1); if (r0 == null || r1 == null) out.errores.push({ id: m.id, error: 'reservas no legibles' }); else out.v2[m.id] = { r0: String(r0), r1: String(r1) }; }); log('V2 ' + V2.length); }
  let pendientes = CL.slice(); const ultimo = new Map();
  for (let ronda = 1; ronda <= rondasMax && pendientes.length; ronda++) {
    const nuevos = []; let palabrasRonda = 0;
    // pool a pool (estado → ticks → estado): así entre las dos fotos del estado pasan unos segundos, no lo que tarden todos los pools
    for (const m of pendientes) {
      const a = (await estadoCL([m])).get(m.id);
      if (a.sqrtP == null || a.sqrtP === 0n || a.tick == null) { out.errores.push({ id: m.id, error: 'estado no legible' }); continue; }
      const ts = m.tickSpacing, l = limPal(ts); const wc = Math.floor(Math.floor(Number(a.tick) / ts) / 256), w0 = Math.max(l.min, wc - palabrasPorLado), w1 = Math.min(l.max, wc + palabrasPorLado);
      const palabras = []; for (let p = w0; p <= w1; p++) palabras.push(p); palabrasRonda += palabras.length;
      const lr = await lote(palabras.map(p => m.version === 'V3' ? llamada(AL.v3Lens, S.v3Ticks, wa(m.direccion), wu(p)) : llamada(AL.v4Lens, S.v4Ticks, m.direccion.replace(/^0x/, ''), wu(p))), TAM_TICKS);
      const b = (await estadoCL([m])).get(m.id);
      if (b.sqrtP == null || b.tick == null) { out.errores.push({ id: m.id, error: 'estado no legible' }); continue; }
      const g = { ticks: [], palabras: [], fallos: 0 };
      palabras.forEach((p, i) => { if (lr[i].ok) { g.palabras.push(p); g.ticks.push(...decodificarTicks(lr[i].hex)); } else g.fallos++; });
      const foto = { sqrtP: String(b.sqrtP), tick: Number(b.tick), L: String(b.L), protocolFee: b.protocolFee == null ? null : String(b.protocolFee), lpFee: b.lpFee == null ? null : String(b.lpFee), palabras: g.palabras.sort((x, y) => x - y), fallos: g.fallos, ticks: g.ticks.map(t => ({ tick: t.tick, net: String(t.liquidityNet), gross: String(t.liquidityGross) })), rondas: ronda, estable: igualCL(a, b) };
      ultimo.set(m.id, foto); if (foto.estable) out.cl[m.id] = foto; else nuevos.push(m);
    }
    log('  ronda ' + ronda + ': ' + pendientes.length + ' pools, ' + palabrasRonda + ' palabras, a repetir ' + nuevos.length); pendientes = nuevos;
  }
  for (const m of pendientes) { const f = ultimo.get(m.id); if (f) { f.inestable = true; out.cl[m.id] = f; out.aviso.push({ id: m.id, aviso: 'el estado cambió durante la lectura en todas las rondas; se usa la última lectura (puede estar a un bloque de distancia)' }); } else out.errores.push({ id: m.id, error: 'sin foto' }); }
  const v3 = CL.filter(m => m.version === 'V3' && out.cl[m.id]); const f = await lote(v3.map(m => llamada(m.direccion, S.fee))); v3.forEach((m, i) => { out.cl[m.id].feeLeido = bi(f[i]) == null ? null : Number(bi(f[i])); });
  if (conBloque) out.bloqueFin = await bloque();
  out.generado = new Date().toISOString(); out.palabrasPorLado = palabrasPorLado;
  return out;
}
module.exports = { leerEstado, lote, llamada, post, hex20, wa, wu, S, AL, bloque, bi, sg, decodificarTicks };
