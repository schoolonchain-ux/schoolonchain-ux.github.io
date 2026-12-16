'use strict';
/* «Quema y emisión» en otras redes: Ethereum (con historia: por trimestre y por año) y Solana (la foto de los últimos 30 días).
   La de TRON la prepara aparte quema-trx.cjs (data/quema-trx.json); la página une las tres.
   Uso: node quema-redes.cjs <salida.json> [--publicado data/quema-redes.json]   → deja el fichero compuesto en <salida> y escribe en la última línea
        { publicar, motivo, problemas:[..] }. Solo lectura de servicios públicos sin clave; no hace transacciones.

   FUENTES (todas públicas, sin clave):
   · Ethereum: oferta diaria  → ultrasound.money /api/v2/fees/supply-over-time (serie «since_burn», un punto a las 00:00 UTC desde el 6-ago-2021)
               quema diaria   → DefiLlama «Ethereum, ingresos» (= base fee + blobs quemados, en dólares) ÷ precio diario de ETH (DefiLlama coins)
               comprobación   → ultrasound.money /api/v2/fees/burn-sums (quema acumulada exacta en ETH desde Londres y desde la fusión)
   · Solana:   oferta y tasa de inflación → nodo público de Solana (getSupply, getInflationRate); quema → DefiLlama «Solana, ingresos» ÷ precio diario de SOL
   Cálculo: emisión = lo que cambia la oferta de un día + lo que se quemó ese día; neto = cambio de la oferta. Un día = día UTC completo (hoy no cuenta). */
const fs = require('node:fs');
const path = require('node:path');

const URL_ULTRA_OFERTA = 'https://ultrasound.money/api/v2/fees/supply-over-time';
const URL_ULTRA_QUEMA = 'https://ultrasound.money/api/v2/fees/burn-sums';
const URL_ULTRA_EMISION = 'https://ultrasound.money/api/v2/fees/issuance-estimate';
const SLOTS_DIA = 7200;   // un bloque cada 12 s
const URL_LLAMA_ETH = 'https://api.llama.fi/summary/fees/ethereum?dataType=dailyRevenue';
const URL_LLAMA_SOL = 'https://api.llama.fi/summary/fees/solana?dataType=dailyRevenue';
const URL_SOLANA_RPC = 'https://api.mainnet-beta.solana.com';
const urlPrecio = (id, inicioSeg, dias) => 'https://coins.llama.fi/chart/coingecko:' + id + '?start=' + inicioSeg + '&span=' + dias + '&period=1d';
const DIA_MS = 86400000;
const INICIO_ETH = '2021-08-06';   // primer día de la serie de oferta de ultrasound.money (la quema empezó con Londres)
const TOLERANCIA_PCT = 1;          // diferencia máxima admitida entre la quema calculada y la exacta de ultrasound.money

const dia = (t) => new Date(t).toISOString().slice(0, 10);
const masDias = (d, k) => dia(Date.parse(d + 'T00:00:00Z') + k * DIA_MS);
const suma = (a) => a.reduce((s, x) => s + x, 0);
const redondea = (x, d = 0) => Math.round(x * 10 ** d) / 10 ** d;
const trimestre = (d) => d.slice(0, 4) + '-T' + (Math.floor((Number(d.slice(5, 7)) - 1) / 3) + 1);

/* ---------- cálculo (puro: no toca la red) ---------- */

// precios = Map(día → precio) con huecos; devuelve Map con cada día rellenado con el último precio conocido (la API de precios salta algún día) y cuántos se rellenaron
function rellenarPrecios(precios, desde, hasta) {
  const out = new Map(); let ultimo = null, rellenados = 0, primeros = null;
  for (let d = desde; d <= hasta; d = masDias(d, 1)) {
    if (precios.has(d)) { ultimo = precios.get(d); if (primeros === null) primeros = ultimo; }
  }
  ultimo = null;
  for (let d = desde; d <= hasta; d = masDias(d, 1)) {
    if (precios.has(d)) ultimo = precios.get(d); else if (ultimo === null) ultimo = primeros; else rellenados++;
    if (ultimo !== null) out.set(d, ultimo);
  }
  return { precios: out, rellenados };
}

function agrupar(dias, clave) {
  const m = new Map();
  for (const x of dias) { const k = clave(x.d); const a = m.get(k) || { dias: 0, emision: 0, quema: 0, neto: 0, quemaUsd: 0 }; a.dias++; a.emision += x.emision; a.quema += x.quemaEth; a.neto += x.neto; a.quemaUsd += x.quemaUsd; m.set(k, a); }
  return [...m].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([k, a]) => ({ k, dias: a.dias, emision: redondea(a.emision, 1), quema: redondea(a.quema, 1), neto: redondea(a.neto, 1), quemaUsd: redondea(a.quemaUsd) }));
}

/* ent = { supply:[{supply,timestamp}], ingresosUsd: Map(día → dólares quemados), precios: Map(día → precio), quemaExacta:{since_burn:{sum:{eth}}, since_merge:{sum:{eth}}, d7:{sum:{usd,eth}}, d30:{sum:{usd,eth}}}, hoy:'YYYY-MM-DD' } */
function calcularEthereum(ent) {
  const problemas = [], avisos = [], hoy = ent.hoy;
  const diarios = new Map(); for (const p of ent.supply || []) if (/T00:00:00Z$/.test(p.timestamp)) diarios.set(p.timestamp.slice(0, 10), p.supply);
  const fechas = [...diarios.keys()].sort();
  if (fechas.length < 1500) return { valida: false, problemas: ['la serie de oferta de Ethereum trae solo ' + fechas.length + ' días'] };
  const desde = fechas[0];
  const ultimoCompleto = masDias(hoy, -1);   // el último día cerrado
  const { precios, rellenados } = rellenarPrecios(ent.precios, masDias(desde, -3), ultimoCompleto);
  // Un periodo va de un punto de oferta al siguiente. Casi siempre es un día; si la fuente se saltó algún día, el cambio de oferta del periodo se reparte a partes iguales entre sus días
  // (la quema sí se conoce día a día) y se anota. Hoy no cuenta: la serie acaba en el último día cerrado.
  const dias = []; let sinQuema = 0, sinPrecio = 0, huecos = 0;
  const puntos = fechas.filter((d) => d <= hoy);
  for (let i = 0; i + 1 < puntos.length; i++) {
    const da = puntos[i], db = puntos[i + 1], k = Math.round((Date.parse(db) - Date.parse(da)) / DIA_MS), a = diarios.get(da), b = diarios.get(db);
    if (k > 1) huecos += k - 1;
    for (let j = 0; j < k; j++) {
      const d = masDias(da, j); if (d > ultimoCompleto) continue;
      const usd = ent.ingresosUsd.get(d); if (usd === undefined) { sinQuema++; continue; }
      const p = precios.get(d); if (!p) { sinPrecio++; continue; }
      const neto = (b - a) / k, quemaEth = usd / p;
      dias.push({ d, neto, quemaUsd: usd, quemaEth, emision: neto + quemaEth, supplyFin: a + (neto * (j + 1)) });
    }
  }
  if (huecos > 5) problemas.push('faltan ' + huecos + ' días de oferta');
  else if (huecos) avisos.push(huecos + ' días sin punto en la serie de oferta de la fuente: su cambio de oferta se reparte a partes iguales entre los días del hueco');
  if (sinQuema) problemas.push('faltan ' + sinQuema + ' días de quema');
  if (sinPrecio) problemas.push('faltan ' + sinPrecio + ' días de precio');
  if (!dias.length) return { valida: false, problemas: problemas.concat('sin ningún día completo') };

  // comprobación contra la quema exacta de ultrasound.money (acumulada desde Londres y desde la fusión)
  const contrastes = [];
  const totalCalc = suma(dias.map((x) => x.quemaEth)), exactoLondres = ent.quemaExacta && ent.quemaExacta.since_burn && ent.quemaExacta.since_burn.sum.eth;
  if (exactoLondres) contrastes.push({ id: 'londres', nombre: 'Quema acumulada desde Londres (6-ago-2021)', calculado: redondea(totalCalc), exacto: redondea(exactoLondres), difPct: redondea((totalCalc / exactoLondres - 1) * 100, 2) });
  const exactoFusion = ent.quemaExacta && ent.quemaExacta.since_merge && ent.quemaExacta.since_merge.sum.eth;
  if (exactoFusion) { const c = suma(dias.filter((x) => x.d >= '2022-09-15').map((x) => x.quemaEth)); contrastes.push({ id: 'fusion', nombre: 'Quema acumulada desde la fusión (15-sep-2022)', calculado: redondea(c), exacto: redondea(exactoFusion), difPct: redondea((c / exactoFusion - 1) * 100, 2) }); }
  const d7 = ent.quemaExacta && ent.quemaExacta.d7; if (d7) { const u = suma(dias.slice(-7).map((x) => x.quemaUsd)); contrastes.push({ id: '7d', nombre: 'Quema de los últimos 7 días, en dólares', calculado: redondea(u), exacto: redondea(d7.sum.usd), difPct: redondea((u / d7.sum.usd - 1) * 100, 2), ventana: true }); }
  const d30 = ent.quemaExacta && ent.quemaExacta.d30; if (d30) { const u = suma(dias.slice(-30).map((x) => x.quemaUsd)); contrastes.push({ id: '30d', nombre: 'Quema de los últimos 30 días, en dólares', calculado: redondea(u), exacto: redondea(d30.sum.usd), exactoEth: redondea(d30.sum.eth), difPct: redondea((u / d30.sum.usd - 1) * 100, 2), ventana: true }); }
  // Comprobación independiente de la ventana de 30 días: la emisión que estima la propia fuente por bloque, por 30 días, menos lo que de verdad cambió la oferta, es la quema que debió ocurrir.
  if (ent.emisionPorSlotGwei > 0 && dias.length >= 30) {
    const v = dias.slice(-30), calc = suma(v.map((x) => x.quemaEth)), deducida = (ent.emisionPorSlotGwei / 1e9) * SLOTS_DIA * 30 - suma(v.map((x) => x.neto));
    if (deducida > 0) contrastes.push({ id: '30d-deducida', nombre: 'Quema de los últimos 30 días, en ETH, deducida de cuánto subió la oferta y de la emisión estimada por la fuente', calculado: redondea(calc), exacto: redondea(deducida), difPct: redondea((calc / deducida - 1) * 100, 2), estimada: true });
  }
  const lon = contrastes.find((c) => c.id === 'londres');
  if (!lon) problemas.push('no se pudo comprobar con la quema exacta de ultrasound.money');
  else if (Math.abs(lon.difPct) > TOLERANCIA_PCT) problemas.push('la quema calculada se desvía un ' + lon.difPct + ' % de la exacta (máximo admitido ' + TOLERANCIA_PCT + ' %)');
  const valida = problemas.every((p) => !/faltan|desvía|no se pudo/.test(p));

  const ult = dias[dias.length - 1], v30 = dias.slice(-30);   // OJO: no se publica el neto ni la emisión de UN día: la fuente revisa hacia atrás su serie de oferta (hasta ±1.350 ETH en un día entre dos lecturas con 10 min de diferencia). Las sumas largas solo dependen de dos puntos y apenas se mueven.
  const neto30 = suma(v30.map((x) => x.neto)), quema30 = suma(v30.map((x) => x.quemaEth)), emision30 = suma(v30.map((x) => x.emision));
  // régimen: desde cuándo la suma de 30 días tiene el mismo signo que ahora
  let signo = neto30 >= 0, desdeReg = ult.d, acum = 0; const ventana = [];
  for (let i = 0; i < dias.length; i++) { ventana.push(dias[i].neto); acum += dias[i].neto; if (ventana.length > 30) acum -= ventana.shift(); dias[i].r30 = ventana.length === 30 ? acum : null; }
  for (let i = dias.length - 1; i >= 0; i--) { if (dias[i].r30 === null) break; if ((dias[i].r30 >= 0) !== signo) break; desdeReg = dias[i].d; }
  const trimestres = agrupar(dias, trimestre).map((x) => ({ q: x.k, dias: x.dias, emision: x.emision, quema: x.quema, neto: x.neto, quemaUsd: x.quemaUsd }));
  const anios = agrupar(dias, (d) => d.slice(0, 4)).map((x) => ({ y: x.k, dias: x.dias, emision: x.emision, quema: x.quema, neto: x.neto, quemaUsd: x.quemaUsd }));
  return {
    valida, problemas, avisos,
    bloque: {
      id: 'ethereum', nombre: 'Ethereum', simbolo: 'ETH', desde: dias[0].d, hasta: ult.d, dias: dias.length, preciosRellenados: rellenados,
      actual: { dia: ult.d, oferta: redondea(ult.supplyFin, 1), emision30d: redondea(emision30, 1), quema30d: redondea(quema30, 1), neto30d: redondea(neto30, 1), netoAnualPct: redondea((neto30 / ult.supplyFin) * (365 / 30) * 100, 2) },
      regimen: { crece: signo, desde: desdeReg },
      contrastes, trimestres, anios,
    },
  };
}

/* ent = { supplyLamports, inflacion:{total, epoch}, ingresosUsd: Map, precios: Map, hoy } */
function calcularSolana(ent) {
  const problemas = [], hoy = ent.hoy, ultimo = masDias(hoy, -1);
  if (!(ent.supplyLamports > 0)) return { valida: false, problemas: ['sin la oferta de SOL del nodo'] };
  if (!ent.inflacion || !(ent.inflacion.total >= 0)) return { valida: false, problemas: ['sin la tasa de inflación del nodo'] };
  const oferta = ent.supplyLamports / 1e9;
  const { precios } = rellenarPrecios(ent.precios, masDias(ultimo, -40), ultimo);
  const dias = []; let falta = 0;
  for (let d = masDias(ultimo, -29); d <= ultimo; d = masDias(d, 1)) {
    const usd = ent.ingresosUsd.get(d), p = precios.get(d);
    if (usd === undefined || !p) { falta++; continue; }
    dias.push({ d, usd, sol: usd / p });
  }
  if (falta) problemas.push('faltan ' + falta + ' de los últimos 30 días de quema o de precio');
  if (dias.length < 28) return { valida: false, problemas: problemas.concat('menos de 28 días de quema') };
  const quema30 = suma(dias.map((x) => x.sol)) * (30 / dias.length), tasa = ent.inflacion.total;
  const emision30 = oferta * tasa * (30 / 365), emisionDia = oferta * tasa / 365, ult = dias[dias.length - 1];
  const neto30 = emision30 - quema30;
  return {
    valida: !falta, problemas,
    bloque: {
      id: 'solana', nombre: 'Solana', simbolo: 'SOL', desde: dias[0].d, hasta: ult.d, dias: dias.length,
      actual: { dia: ult.d, oferta: redondea(oferta), tasaInflacionPct: redondea(tasa * 100, 3), epoca: ent.inflacion.epoch, emisionDia: redondea(emisionDia), quemaDia: redondea(ult.sol), netoDia: redondea(emisionDia - ult.sol), emision30d: redondea(emision30), quema30d: redondea(quema30), neto30d: redondea(neto30), netoAnualPct: redondea((neto30 / oferta) * (365 / 30) * 100, 2), emisionEstimada: true },
      regimen: { crece: neto30 >= 0, desde: null },
    },
  };
}

/* Une las lecturas con lo ya publicado: cada red por su cuenta (la que falla conserva su bloque anterior, marcado «heredado»). Devuelve { resultado, publicar, motivo, problemas } */
function componer(lecturas, publicado, ahoraMs, opciones = {}) {
  const problemas = [], bloques = [];
  const horasMin = opciones.horasMin != null ? opciones.horasMin : 24;
  for (const l of lecturas) {
    const previo = publicado && Array.isArray(publicado.redes) ? publicado.redes.find((r) => r.id === l.id) : null;
    if (l.valida && l.bloque) bloques.push({ ...l.bloque, leidoEn: new Date(ahoraMs).toISOString() });
    else { problemas.push(l.nombre + ': ' + (l.problemas || []).join(' ; ')); if (previo) bloques.push({ ...previo, heredado: true }); }
  }
  const nuevas = lecturas.filter((l) => l.valida && l.bloque);
  if (!nuevas.length) return { resultado: null, publicar: false, motivo: 'ninguna red se leyó bien: no se publica y se deja lo anterior', problemas };
  const resultado = { version: 1, leidoEn: new Date(Math.min(...bloques.map((b) => Date.parse(b.leidoEn)))).toISOString(), ultimaLectura: new Date(Math.max(...bloques.map((b) => Date.parse(b.leidoEn)))).toISOString(), redes: bloques };
  if (!publicado || !Array.isArray(publicado.redes) || !publicado.redes.length) return { resultado, publicar: true, motivo: 'todavía no hay nada publicado', problemas };
  const sinPublicar = nuevas.filter((l) => !publicado.redes.some((r) => r.id === l.id)).map((l) => l.nombre);
  if (sinPublicar.length) return { resultado, publicar: true, motivo: 'todavía sin publicar: ' + sinPublicar.join(', '), problemas };
  const avanzo = nuevas.filter((l) => { const p = publicado.redes.find((r) => r.id === l.id); return p && l.bloque.hasta > p.hasta; }).map((l) => l.nombre);
  if (avanzo.length) return { resultado, publicar: true, motivo: 'ha cerrado un día nuevo en ' + avanzo.join(', '), problemas };
  const horas = (ahoraMs - Date.parse(publicado.ultimaLectura || publicado.leidoEn)) / 3600000;
  if (horas >= horasMin) return { resultado, publicar: true, motivo: 'han pasado ' + horas.toFixed(1) + ' h desde la última lectura publicada', problemas };
  return { resultado, publicar: false, motivo: 'sin día nuevo (última lectura publicada hace ' + horas.toFixed(1) + ' h)', problemas };
}

/* ---------- lectura de la red ---------- */

async function http(url, opciones = {}) {
  let motivo = 'sin intentos';
  for (let k = 1; k <= (opciones.intentos || 4); k++) {
    try {
      const r = await fetch(url, { method: opciones.cuerpo ? 'POST' : 'GET', headers: { accept: 'application/json', ...(opciones.cuerpo ? { 'content-type': 'application/json' } : {}) }, body: opciones.cuerpo ? JSON.stringify(opciones.cuerpo) : undefined, signal: AbortSignal.timeout(opciones.timeoutMs || 60000) });
      if (r.status === 429 || r.status >= 500) { motivo = 'HTTP ' + r.status; await new Promise((s) => setTimeout(s, 2000 * k)); continue; }
      if (!r.ok) throw new Error('HTTP ' + r.status + ' en ' + url.slice(0, 80));
      return await r.json();
    } catch (e) { motivo = (e.cause && e.cause.code) || e.message; if (/HTTP 4\d\d/.test(motivo)) throw e; await new Promise((s) => setTimeout(s, 2000 * k)); }
  }
  throw new Error('no respondió (' + motivo + '): ' + url.slice(0, 90));
}

async function preciosDiarios(pedir, id, desdeDia, hastaDia) {
  const out = new Map(); let ini = Date.parse(desdeDia + 'T00:00:00Z') / 1000; const fin = Date.parse(hastaDia + 'T00:00:00Z') / 1000 + 86400;
  while (ini < fin) {
    const j = await pedir(urlPrecio(id, ini, 300)); const pts = j && j.coins && j.coins['coingecko:' + id] && j.coins['coingecko:' + id].prices;
    if (!Array.isArray(pts)) throw new Error('precios de ' + id + ' sin formato');
    for (const p of pts) out.set(dia(p.timestamp * 1000), p.price);
    ini += 300 * 86400;
  }
  return out;
}
const ingresosDe = (j) => { if (!j || !Array.isArray(j.totalDataChart)) throw new Error('ingresos de DefiLlama sin formato'); const m = new Map(); for (const [ts, usd] of j.totalDataChart) m.set(dia(ts * 1000), usd); return m; };

async function leer(pedir = http, ahoraMs = Date.now()) {
  const hoy = dia(ahoraMs), lecturas = [];
  const intento = async (id, nombre, f) => { try { const r = await f(); lecturas.push({ id, nombre, ...r }); } catch (e) { lecturas.push({ id, nombre, valida: false, problemas: [String(e.message).slice(0, 200)] }); } };
  await intento('ethereum', 'Ethereum', async () => {
    const [oferta, quema, llama, precios, emision] = await Promise.all([pedir(URL_ULTRA_OFERTA), pedir(URL_ULTRA_QUEMA), pedir(URL_LLAMA_ETH), preciosDiarios(pedir, 'ethereum', masDias(INICIO_ETH, -3), hoy), pedir(URL_ULTRA_EMISION).catch(() => null)]);
    return calcularEthereum({ supply: oferta.since_burn, ingresosUsd: ingresosDe(llama), precios, quemaExacta: quema, emisionPorSlotGwei: emision && emision.issuance_per_slot_gwei, hoy });
  });
  await intento('solana', 'Solana', async () => {
    const rpc = (metodo, params) => pedir(URL_SOLANA_RPC, { cuerpo: { jsonrpc: '2.0', id: 1, method: metodo, params } });
    const [sup, inf, llama, precios] = await Promise.all([rpc('getSupply', [{ excludeNonCirculatingAccountsList: true }]), rpc('getInflationRate'), pedir(URL_LLAMA_SOL), preciosDiarios(pedir, 'solana', masDias(hoy, -45), hoy)]);
    if (!sup.result || !inf.result) throw new Error('el nodo de Solana no devolvió oferta o inflación');
    return calcularSolana({ supplyLamports: sup.result.value.total, inflacion: inf.result, ingresosUsd: ingresosDe(llama), precios, hoy });
  });
  return lecturas;
}

module.exports = { calcularEthereum, calcularSolana, componer, leer, rellenarPrecios, agrupar, trimestre, ingresosDe, preciosDiarios, TOLERANCIA_PCT };

if (require.main === module) {
  const salida = process.argv[2]; if (!salida) { console.error('Uso: node quema-redes.cjs <salida.json> [--publicado actual.json]'); process.exit(2); }
  const i = process.argv.indexOf('--publicado'); let pub = null; if (i > 0 && fs.existsSync(process.argv[i + 1])) { try { pub = JSON.parse(fs.readFileSync(process.argv[i + 1], 'utf8').replace(/^﻿/, '')); } catch { pub = null; } }
  leer().then((lecs) => {
    const r = componer(lecs, pub, Date.now());
    for (const l of lecs) console.log(l.id.padEnd(9), l.valida ? 'bien' : 'FALLA: ' + (l.problemas || []).join(' ; '), l.valida && l.problemas.length ? '(avisos: ' + l.problemas.join(' ; ') + ')' : '');
    if (r.resultado) { const tmp = salida + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(r.resultado)); fs.renameSync(tmp, salida); }
    console.log(JSON.stringify({ publicar: r.publicar, motivo: r.motivo, problemas: r.problemas }));
    process.exit(r.resultado ? 0 : 1);
  }).catch((e) => { console.error('FALLO: ' + (e && e.stack || e)); process.exit(1); });
}
