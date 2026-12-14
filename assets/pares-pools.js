/* Pools de liquidez de una pareja: volumen y dinero dentro, leídos de GeckoTerminal (API pública, sin clave).
   El enlace al pool en su plataforma y lo que ha pagado en comisiones salen de la propia plataforma (sun.io, Orca, Meteora) o, para
   Uniswap, de DefiLlama. Si una cifra no está publicada o no se puede asegurar que es del mismo pool, no se pone.
   Dos cuidados:
   1) La búsqueda devuelve monedas con el mismo nombre que no son la buscada. Un pool solo se enseña si el precio de sus DOS monedas
      cuadra (±20 %) con el último cierre que usa el estudio. Los que coinciden en nombre pero no en precio se cuentan como descartados.
   2) GeckoTerminal admite muy pocas consultas seguidas y, cuando frena, el navegador no puede leer ni el aviso: cualquier fallo de
      lectura se trata como «frenado o sin respuesta» y se puede reintentar.
   «Volumen por cada dólar» = volumen de las últimas 24 h / dinero que hay dentro del pool al leerlo.
   Vale en el navegador (window.PARESPOOLS) y en Node (module.exports). */
(function (raiz, fabrica) { if (typeof module === 'object' && module.exports) module.exports = fabrica(); else raiz.PARESPOOLS = fabrica(); })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const API = 'https://api.geckoterminal.com/api/v2';
  const WEB = 'https://www.geckoterminal.com';
  const MARGEN_PRECIO = 0.2;
  const POCO_DINERO = 10000;
  const num = (x) => typeof x === 'number' && isFinite(x);
  // Versiones «envueltas» de la misma moneda: valen lo mismo, aunque son monedas distintas (el nombre del pool dice cuál es).
  const GRUPOS = [['ETH', 'WETH', 'WHETH'], ['BTC', 'WBTC', 'CBBTC', 'BTCB'], ['SOL', 'WSOL'], ['BNB', 'WBNB'], ['TRX', 'WTRX'], ['AVAX', 'WAVAX'], ['POL', 'WPOL', 'MATIC', 'WMATIC'], ['USDT', 'USDT0', 'USD₮0', 'USD₮'], ['USDC', 'USDC.E']];
  const grupo = (s) => { const S = String(s || '').toUpperCase(); return GRUPOS.find((g) => g.includes(S)) || [S]; };
  const consulta = (a, b) => grupo(a)[0] + ' ' + grupo(b)[0];
  const urlBusqueda = (a, b, pagina) => API + '/search/pools?query=' + encodeURIComponent(consulta(a, b)) + '&include=dex,base_token,quote_token&page=' + (pagina || 1);

  const REDES = { eth: 'Ethereum', solana: 'Solana', arbitrum: 'Arbitrum', base: 'Base', polygon_pos: 'Polygon', bsc: 'BNB Chain', optimism: 'Optimism', avax: 'Avalanche', unichain: 'Unichain', tron: 'TRON' };
  const nombreRed = (r) => REDES[r] || r.replace(/[-_]/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
  // plataforma y si sale de entrada: las que trabajan con rangos que se eligen (Uniswap v3 o v4, sun.io V3, Orca y Meteora)
  function plataforma(dex) {
    const d = String(dex || '').toLowerCase();
    const v = d.match(/^uniswap[-_]v(\d)/);
    if (v) return { nombre: 'Uniswap v' + v[1], principal: Number(v[1]) >= 3 };
    if (/^uniswap/.test(d)) return { nombre: 'Uniswap', principal: true };
    // GeckoTerminal llama «sunswap» a lo que en esta web se escribe «sun.io»
    if (/^sunswap/.test(d)) { const s = d.match(/^sunswap[-_]v(\d)/); return s ? { nombre: 'sun.io V' + s[1], principal: Number(s[1]) >= 3 } : { nombre: 'sun.io', principal: false }; }
    if (/^orca/.test(d)) return { nombre: 'Orca', principal: true };
    if (/^meteora/.test(d)) return { nombre: 'Meteora', principal: true };
    return { nombre: d.replace(/[-_]/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()), principal: false };
  }

  function leer(cuerpo) {
    const incluidos = new Map(((cuerpo && cuerpo.included) || []).map((x) => [x.type + ':' + x.id, x.attributes || {}]));
    const ficha = (rel) => (rel && rel.data ? incluidos.get('token:' + rel.data.id) || {} : {});
    const out = [];
    for (const d of (cuerpo && cuerpo.data) || []) {
      const a = d.attributes || {}, rel = d.relationships || {};
      // El identificador es «red_dirección», y las dos partes pueden llevar guion bajo (polygon_pos, o las direcciones de NEAR): se quita la dirección.
      const id = String(d.id), cola = '_' + a.address;
      if (!a.address || !id.endsWith(cola) || id.length === cola.length) continue;
      const red = id.slice(0, -cola.length), dex = rel.dex && rel.dex.data ? rel.dex.data.id : '';
      const moneda = (t, precio) => ({ simbolo: t.symbol || '', direccion: t.address || '', gecko: t.coingecko_coin_id || null, precio: Number(precio) });
      const volumen = Number(a.volume_usd && a.volume_usd.h24), dinero = Number(a.reserve_in_usd);
      out.push({
        id: d.id, red, redNombre: nombreRed(red), dex, direccion: a.address, ...plataforma(dex), par: a.name || '',
        base: moneda(ficha(rel.base_token), a.base_token_price_usd), cotizada: moneda(ficha(rel.quote_token), a.quote_token_price_usd),
        volumen24: num(volumen) ? volumen : null, dinero: num(dinero) && dinero > 0 ? dinero : null,
        porDolar: num(volumen) && num(dinero) && dinero > 0 ? volumen / dinero : null, pocoDinero: !(dinero >= POCO_DINERO),
        enlace: WEB + '/' + red + '/pools/' + a.address,
      });
    }
    return out;
  }

  /* ---------- el pool en su plataforma y lo que paga en comisiones ---------- */
  const UNI_RED = { eth: 'ethereum', arbitrum: 'arbitrum', base: 'base', polygon_pos: 'polygon', bsc: 'bnb', optimism: 'optimism', avax: 'avalanche', unichain: 'unichain' };
  const LLAMA_RED = { eth: 'Ethereum', arbitrum: 'Arbitrum', base: 'Base', polygon_pos: 'Polygon', bsc: 'BSC', optimism: 'Optimism', avax: 'Avalanche', unichain: 'Unichain' };
  const URL_LLAMA = 'https://yields.llama.fi/pools';
  const MARGEN_DINERO = 0.25;
  const versionSun = (p) => { const m = p.red === 'tron' && String(p.dex).match(/^sunswap[-_]v(\d)$/); return m ? m[1] : null; };
  const versionUni = (p) => { const m = String(p.dex).match(/^uniswap[-_]v(\d)/); return m && LLAMA_RED[p.red] ? m[1] : null; };

  // Página del pool en su propia plataforma, o null si no se sabe construir con seguridad.
  function enPlataforma(p) {
    const a = encodeURIComponent(p.direccion), dex = String(p.dex);
    if (/^uniswap/.test(dex)) return UNI_RED[p.red] ? 'https://app.uniswap.org/explore/pools/' + UNI_RED[p.red] + '/' + a : null;
    if (p.red === 'solana' && dex === 'orca') return 'https://www.orca.so/pools/' + a;
    if (p.red === 'solana' && dex === 'meteora') return 'https://app.meteora.ag/dlmm/' + a;
    if (p.red === 'solana' && dex === 'meteora-damm-v2') return 'https://app.meteora.ag/dammv2/' + a;
    const v = versionSun(p);
    return v ? 'https://sun.io/?lang=en-US#/scan/pairDetail?pairAddress=' + a + '&version=v' + v : null;
  }

  // De dónde se leen las comisiones de este pool, o null si no se consulta.
  function fuenteRendimiento(p) {
    const a = encodeURIComponent(p.direccion), dex = String(p.dex);
    if (versionSun(p)) return { tipo: 'sun', url: 'https://open.sun.io/apiv2/pools?pageNo=1&pageSize=1&poolAddress=' + a };
    if (p.red === 'solana' && dex === 'orca') return { tipo: 'orca', url: 'https://api.orca.so/v2/solana/pools/' + a + '?stats=24h,7d' };
    if (p.red === 'solana' && dex === 'meteora') return { tipo: 'meteora', url: 'https://dlmm.datapi.meteora.ag/pools/' + a };
    if (p.red === 'solana' && dex === 'meteora-damm-v2') return { tipo: 'meteora', url: 'https://damm-v2.datapi.meteora.ag/pools/' + a };
    return versionUni(p) ? { tipo: 'llama', url: URL_LLAMA } : null;
  }

  const cifra = (x) => { const v = x === null || x === '' || x === undefined ? NaN : Number(x); return num(v) && v >= 0 ? v : null; };
  const al = (x, factor) => (cifra(x) == null ? null : cifra(x) * factor);

  // Todas las tasas salen como fracción anual (0,05 = 5 % al año), sin reinvertir.
  function leerSun(p, cuerpo) {
    const x = cuerpo && cuerpo.data && cuerpo.data.list && cuerpo.data.list[0];
    if (!x || String(x.poolAddress) !== String(p.direccion)) return null;
    const dinero = cifra(x.reserveUsd);
    return { dia: dinero ? al(x.feeUsd1d, 365 / dinero) : null, semana: cifra(x.feeApr), premios: cifra(x.farmApr), comision: cifra(x.feeRate) };
  }
  function leerOrca(p, cuerpo) {
    const x = cuerpo && cuerpo.data;
    if (!x || x.address !== p.direccion) return null;
    const dinero = cifra(x.tvlUsdc), s = x.stats || {}, tasa = (v, d) => (dinero && v ? al(v.fees, 365 / d / dinero) : null);
    const premio = dinero && s['7d'] ? al(s['7d'].rewards, 365 / 7 / dinero) : null;
    return { dia: tasa(s['24h'], 1), semana: tasa(s['7d'], 7), premios: premio, comision: cifra(x.feeRate) == null ? null : cifra(x.feeRate) / 1e6 };
  }
  function leerMeteora(p, x) {
    if (!x || x.address !== p.direccion) return null;
    // fee_tvl_ratio viene en tanto por ciento del periodo
    return { dia: al(x.fee_tvl_ratio && x.fee_tvl_ratio['24h'], 365 / 100), semana: null, premios: null, conPremios: x.has_farm === true, comision: al(x.pool_config && x.pool_config.base_fee_pct, 1 / 100) };
  }
  // DefiLlama no da la dirección del pool: solo vale si hay un único pool con la misma red, versión, monedas y comisión,
  // y además su dinero dentro cuadra con el que ha dado GeckoTerminal.
  function leerLlama(p, lista) {
    const v = versionUni(p), monedas = [p.base.direccion, p.cotizada.direccion].map((x) => String(x).toLowerCase()).sort().join();
    const comision = (t) => { const m = String(t || '').match(/([\d.]+)\s*%/); return m ? Number(m[1]) : null; };
    const mia = comision(p.par);
    if (!v || !p.dinero || (v !== '2' && mia == null)) return null;
    const iguales = (lista || []).filter((x) => x.project === 'uniswap-v' + v && x.chain === LLAMA_RED[p.red]
      && (x.underlyingTokens || []).map((t) => String(t).toLowerCase()).sort().join() === monedas
      && (v === '2' || comision(x.poolMeta) === mia));
    if (iguales.length !== 1) return null;
    const x = iguales[0];
    if (!(Math.abs(x.tvlUsd / p.dinero - 1) <= MARGEN_DINERO)) return null;
    return { dia: al(x.apyBase, 1 / 100), semana: al(x.apyBase7d, 1 / 100), premios: al(x.apyReward, 1 / 100), comision: v === '2' ? null : mia / 100, fuente: 'https://defillama.com/yields/pool/' + encodeURIComponent(x.pool) };
  }

  let listaLlama = null;
  const pedirLlama = (pedir) => {
    if (!listaLlama) listaLlama = (async () => {
      const r = await pedir(URL_LLAMA);
      if (r.status !== 200) throw new Error('DefiLlama respondió ' + r.status);
      return ((await r.json()).data || []).filter((x) => /^uniswap-v\d$/.test(x.project));
    })().catch((e) => { listaLlama = null; throw e; });
    return listaLlama;
  };
  const pedirLargo = (u) => fetch(u, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(30000) });

  // null = este pool no se consulta o la fuente no tiene su cifra. Si la fuente no responde, lanza un error.
  async function rendimiento(p, { pedir = pedirLargo } = {}) {
    const f = fuenteRendimiento(p);
    if (!f) return null;
    if (f.tipo === 'llama') return leerLlama(p, await pedirLlama(pedir));
    const r = await pedir(f.url);
    if (r.status === 404) return null;
    if (r.status !== 200) throw new Error('respondió ' + r.status);
    const x = { sun: leerSun, orca: leerOrca, meteora: leerMeteora }[f.tipo](p, await r.json());
    return x ? { ...x, fuente: f.url } : null;
  }

  // ¿Es esta ficha del pool la moneda que estamos estudiando? Por nombre (o identificador, o contrato)…
  function mismoNombre(ficha, moneda) {
    const id = String(moneda.id || '');
    if (id.startsWith('coingecko:')) { if (ficha.gecko && ficha.gecko === id.slice(10)) return true; } else if (id.includes(':')) { if (ficha.direccion && ficha.direccion.toLowerCase() === id.split(':')[1].toLowerCase()) return true; }
    return grupo(moneda.simbolo).includes(String(ficha.simbolo).toUpperCase());
  }
  // …y además por precio.
  const mismoPrecio = (ficha, moneda) => num(ficha.precio) && ficha.precio > 0 && num(moneda.precio) && moneda.precio > 0 && Math.abs(ficha.precio / moneda.precio - 1) <= MARGEN_PRECIO;

  // Separa los pools que son de verdad de la pareja. «a» y «b»: { simbolo, precio (último cierre en $), id }.
  function filtrar(pools, a, b) {
    const buenos = []; let descartados = 0; const vistos = new Set();
    for (const p of pools) {
      if (vistos.has(p.id)) continue; vistos.add(p.id);
      const ordenes = [[p.base, p.cotizada], [p.cotizada, p.base]].filter(([x, y]) => mismoNombre(x, a) && mismoNombre(y, b));
      if (!ordenes.length) continue;
      if (ordenes.some(([x, y]) => mismoPrecio(x, a) && mismoPrecio(y, b))) buenos.push(p); else descartados++;
    }
    buenos.sort((x, y) => (y.volumen24 || 0) - (x.volumen24 || 0));
    return { pools: buenos, descartados };
  }

  async function json(url, pedir) {
    let r, cuerpo;
    try { r = await pedir(url); cuerpo = await r.json(); } catch (e) { throw new Error('FRENADO'); }
    if (r.status !== 200) throw new Error(r.status === 429 ? 'FRENADO' : 'GeckoTerminal respondió ' + r.status);
    return cuerpo;
  }
  const pedirPorDefecto = (u) => fetch(u, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(20000) });

  async function buscar(a, b, { pedir = pedirPorDefecto, pagina = 1 } = {}) {
    const url = urlBusqueda(a.simbolo, b.simbolo, pagina);
    const todos = leer(await json(url, pedir));
    return { ...filtrar(todos, a, b), url, leidos: todos.length };
  }

  // Volumen diario de un pool (unos seis meses como mucho). El día en curso no se usa.
  async function diario(pool, { pedir = pedirPorDefecto, reloj = Date.now() } = {}) {
    const url = API + '/networks/' + encodeURIComponent(pool.red) + '/pools/' + encodeURIComponent(pool.direccion) + '/ohlcv/day?limit=365';
    const cuerpo = await json(url, pedir);
    const lista = (cuerpo && cuerpo.data && cuerpo.data.attributes && cuerpo.data.attributes.ohlcv_list) || [];
    const enCurso = Math.floor(reloj / 86400000), porDia = new Map();
    for (const v of lista) { const dia = Math.floor(v[0] / 86400), volumen = Number(v[5]); if (dia < enCurso && num(volumen) && volumen >= 0) porDia.set(dia, volumen); }
    const dias = [...porDia].sort((x, y) => x[0] - y[0]).map(([dia, volumen]) => ({ dia, fecha: new Date(dia * 86400000).toISOString().slice(0, 10), volumen }));
    return { dias, url };
  }

  // media de los últimos n días de calendario que acaban en el último con dato (solo entre los días con operaciones)
  function media(dias, n) {
    if (!dias.length) return null;
    const fin = dias[dias.length - 1].dia, v = dias.filter((d) => d.dia > fin - n);
    return { media: v.reduce((s, d) => s + d.volumen, 0) / v.length, dias: v.length };
  }

  return { grupo, consulta, urlBusqueda, plataforma, leer, filtrar, buscar, diario, media, enPlataforma, fuenteRendimiento, leerSun, leerOrca, leerMeteora, leerLlama, rendimiento, MARGEN_PRECIO, POCO_DINERO };
});
