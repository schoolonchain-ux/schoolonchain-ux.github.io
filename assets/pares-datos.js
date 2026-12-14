/* Cierres diarios para el estudio de parejas. Dos fuentes públicas, sin clave, y siempre LA MISMA para las dos monedas:
   1) Binance (velas de 1 día, par contra USDT): el cierre oficial de cada día UTC. Se usa si las dos monedas cotizan allí.
   2) DefiLlama (coins.llama.fi): el precio leído a las 00:00 UTC, que es el cierre del día anterior. Para monedas que no están en Binance
      o que se escriben como «red:dirección del contrato». Un precio leído a más de 15 minutos de la medianoche no se usa (queda como hueco).
   El día en curso nunca se usa (aún no ha cerrado). No se rellena ni se calcula ningún precio que la fuente no dé.
   Vale en el navegador (window.PARESDATOS) y en Node (module.exports). */
(function (raiz, fabrica) { if (typeof module === 'object' && module.exports) module.exports = fabrica(); else raiz.PARESDATOS = fabrica(); })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const DIA = 86400, TOLERANCIA = 900;
  const BINANCE = 'https://data-api.binance.vision/api/v3/klines';
  const LLAMA = 'https://coins.llama.fi';
  const num = (x) => typeof x === 'number' && isFinite(x);
  const CONTRATO = /^([a-z0-9-]+):([A-Za-z0-9]{20,70})$/;

  async function json(url, pedir) {
    const r = await pedir(url);
    let cuerpo = null; try { cuerpo = await r.json(); } catch (e) { /* respuesta sin JSON */ }
    return { estado: r.status, cuerpo };
  }

  // Binance: hasta 1.000 velas por llamada; se piden hacia atrás. null = la moneda no cotiza contra USDT.
  async function binance(simbolo, dias, { pedir, reloj }) {
    const par = simbolo + 'USDT', cierres = new Map(), urls = [];
    const diaAbierto = Math.floor(reloj / 1000 / DIA);
    let fin = diaAbierto * DIA * 1000 - 1;                    // última vela cerrada
    let quedan = dias;
    while (quedan > 0) {
      const lote = Math.min(1000, quedan);
      const url = BINANCE + '?symbol=' + encodeURIComponent(par) + '&interval=1d&limit=' + lote + '&endTime=' + fin;
      const { estado, cuerpo } = await json(url, pedir);
      if (estado === 400 && cuerpo && cuerpo.code === -1121) return null;
      if (estado !== 200 || !Array.isArray(cuerpo)) throw new Error('Binance respondió ' + estado + ' para ' + par);
      urls.push(url);
      if (!cuerpo.length) break;
      for (const v of cuerpo) { const dia = Math.floor(v[0] / 1000 / DIA), c = Number(v[4]); if (dia < diaAbierto && num(c) && c > 0) cierres.set(dia, c); }
      fin = cuerpo[0][0] - 1; quedan -= lote;
      if (cuerpo.length < lote) break;
    }
    if (!cierres.size) return null;
    return { serie: [...cierres].sort((a, b) => a[0] - b[0]).map(([dia, c]) => ({ dia, c })), urls, fuente: 'Binance', detalle: 'cierre diario del par ' + par };
  }

  // DefiLlama: hasta 500 puntos por llamada.
  async function llama(id, dias, { pedir, reloj }) {
    const diaAbierto = Math.floor(reloj / 1000 / DIA), cierres = new Map(), urls = [];
    let meta = null, descartados = 0;
    let desde = (diaAbierto - dias) * DIA;                    // el punto de las 00:00 de ese día es el cierre del anterior
    while (desde <= diaAbierto * DIA) {
      const span = Math.min(500, Math.round((diaAbierto * DIA - desde) / DIA) + 1);
      const url = LLAMA + '/chart/' + id + '?start=' + desde + '&span=' + span + '&period=1d';
      const { estado, cuerpo } = await json(url, pedir);
      if (estado !== 200 || !cuerpo || !cuerpo.coins) throw new Error('DefiLlama respondió ' + estado + ' para ' + id);
      urls.push(url);
      const m = cuerpo.coins[id];
      if (m && Array.isArray(m.prices)) {
        meta = meta || { simbolo: m.symbol || null };
        for (const p of m.prices) {
          const marca = Math.round(p.timestamp / DIA), desfase = Math.abs(p.timestamp - marca * DIA);
          if (!num(p.price) || p.price <= 0 || marca > diaAbierto) continue;
          if (desfase > TOLERANCIA) { descartados++; continue; }
          const dia = marca - 1, prev = cierres.get(dia);
          if (!prev || desfase < prev.desfase) cierres.set(dia, { c: p.price, desfase });
        }
      }
      desde += span * DIA;
    }
    if (!cierres.size) return null;
    return { serie: [...cierres].sort((a, b) => a[0] - b[0]).map(([dia, v]) => ({ dia, c: v.c })), urls, fuente: 'DefiLlama', id, simbolo: meta && meta.simbolo, descartados, detalle: 'precio de las 00:00 UTC (' + id + ')' };
  }

  // Lo que escribe el usuario → { simbolo, contrato }
  function leerEntrada(texto) {
    const t = String(texto || '').trim();
    const g = t.match(/^coingecko:([a-z0-9-]{1,80})$/i);
    if (g) return { contrato: 'coingecko:' + g[1].toLowerCase(), simbolo: null };
    const m = t.match(CONTRATO);
    if (m) return { contrato: m[1].toLowerCase() + ':' + m[2], simbolo: null };
    const s = t.toUpperCase();
    return /^[A-Z0-9]{1,15}$/.test(s) ? { simbolo: s, contrato: null } : null;
  }

  // Identificadores posibles de un símbolo según el índice de la web (data/fundamentales-indice.json), por orden de tamaño.
  function candidatosIndice(indice, simbolo) {
    if (!indice) return [];
    const q = simbolo.toLowerCase(), vistos = new Set(), out = [];
    for (const [id, s, nombre] of indice.top || []) if (String(s).toLowerCase() === q && !vistos.has(id)) { vistos.add(id); out.push({ id, nombre }); }
    for (const [id, t] of Object.entries(indice.tokens || {})) if (String(t.s || '').toLowerCase() === q && !vistos.has(id)) { vistos.add(id); out.push({ id, nombre: t.n }); }
    return out;
  }
  async function buscarGecko(simbolo, { pedir, indice }) {
    const c = candidatosIndice(indice, simbolo);
    if (c.length) return c;
    const { estado, cuerpo } = await json('https://api.coingecko.com/api/v3/search?query=' + encodeURIComponent(simbolo), pedir);
    if (estado !== 200 || !cuerpo || !Array.isArray(cuerpo.coins)) throw new Error('No se pudo buscar «' + simbolo + '» (CoinGecko respondió ' + estado + ')');
    return cuerpo.coins.filter((x) => String(x.symbol).toUpperCase() === simbolo).map((x) => ({ id: x.id, nombre: x.name }));
  }

  // Qué pares existen en Binance. No se puede averiguar pidiendo las velas: a un par que no existe Binance responde un error
  // que el navegador no deja leer (sin permiso CORS). La lista de precios sí se puede leer siempre.
  async function cotizados({ pedir }) {
    const { estado, cuerpo } = await json('https://data-api.binance.vision/api/v3/ticker/price', pedir);
    if (estado !== 200 || !Array.isArray(cuerpo) || !cuerpo.length) throw new Error('lista de pares no disponible');
    return new Set(cuerpo.map((x) => x.symbol));
  }
  // Intenta las dos en Binance. Devuelve las dos series o el motivo por el que hay que ir a la otra fuente.
  async function dosEnBinance(e, dias, o) {
    const usdt = e.map((x) => x.simbolo === 'USDT');
    try {
      const lista = await cotizados(o);
      const falta = e.filter((x, i) => !usdt[i] && !lista.has(x.simbolo + 'USDT')).map((x) => x.simbolo);
      if (falta.length) return { motivo: 'Binance no tiene el par de ' + falta.join(' ni de ') + ' contra USDT' };
      const lados = await Promise.all(e.map((x, i) => (usdt[i] ? null : binance(x.simbolo, dias, o))));
      const ultimoCerrado = Math.floor(o.reloj / 1000 / DIA) - 1;
      const parada = e.filter((x, i) => !usdt[i] && (!lados[i] || lados[i].serie[lados[i].serie.length - 1].dia < ultimoCerrado - 2)).map((x) => x.simbolo);
      if (parada.length) return { motivo: 'Binance no da cierres recientes de ' + parada.join(' ni de ') };
      return { a: usdt[0] ? monedaDeCuenta(lados[1]) : lados[0], b: usdt[1] ? monedaDeCuenta(lados[0]) : lados[1] };
    } catch (err) {
      return { motivo: 'Binance no ha respondido' };
    }
  }

  // USDT es la moneda en la que cotizan los pares de Binance: frente a ella el ratio es directamente el precio de la otra.
  const monedaDeCuenta = (otra) => ({ serie: otra.serie.map((p) => ({ dia: p.dia, c: 1 })), urls: [], fuente: 'Binance', detalle: 'USDT es la moneda de cotización: el ratio es el precio en USDT' });

  // Días que tienen dato las dos series.
  const comunes = (a, b) => { const d = new Set(b.map((p) => p.dia)); return a.filter((p) => d.has(p.dia)).length; };
  // Dos fuentes pueden llamar igual a monedas distintas: solo se consideran la misma si sus precios de los mismos días casi coinciden.
  function mismaMoneda(x, y) {
    const m = new Map(y.map((p) => [p.dia, p.c]));
    const dif = x.filter((p) => m.has(p.dia)).map((p) => Math.abs(m.get(p.dia) / p.c - 1)).sort((a, b) => a - b);
    return dif.length >= 5 && dif[dif.length >> 1] < 0.03;
  }

  async function dosEnLlama(e, dias, o) {
    const lados = [];
    for (const x of e) {
      let id = x.contrato, nombre = x.contrato, otros = [];
      if (!id) {
        const c = await buscarGecko(x.simbolo, o);
        if (!c.length) throw new Error('No se encuentra «' + x.simbolo + '». Puedes escribir «red:dirección del contrato».');
        id = 'coingecko:' + c[0].id; nombre = c[0].nombre; otros = c.slice(1, 5);
      }
      const s = await llama(id, dias, o);
      if (!s) throw new Error('DefiLlama no tiene precios diarios de «' + (x.simbolo || x.contrato) + '».');
      const simbolo = x.simbolo || s.simbolo || x.contrato.split(':')[1].slice(0, 6);
      lados.push({ ...s, nombre: x.contrato ? simbolo : nombre, simbolo, otros });
    }
    return { a: lados[0], b: lados[1] };
  }

  // Devuelve las dos series de una misma fuente, con el nombre de lo que se ha leído.
  async function pareja(textoA, textoB, dias, opciones = {}) {
    const pedir = opciones.pedir || ((u) => fetch(u, { signal: AbortSignal.timeout(20000) }));
    const reloj = opciones.reloj || Date.now();
    const indice = opciones.indice || null;
    const o = { pedir, reloj, indice };
    const e = [leerEntrada(textoA), leerEntrada(textoB)];
    if (!e[0] || !e[1]) throw new Error('Escribe el símbolo de cada moneda (SOL, ETH…) o «red:dirección del contrato».');
    const igual = (x, y) => (x.contrato || x.simbolo) === (y.contrato || y.simbolo);
    if (igual(e[0], e[1])) throw new Error('Las dos monedas son la misma.');

    // 1) Binance, solo si las dos son símbolos
    let motivo = null, enBinance = null;
    if (e[0].simbolo && e[1].simbolo && opciones.fuente !== 'DefiLlama') {
      const r = await dosEnBinance(e, dias, o);
      if (r.motivo) motivo = r.motivo;
      else {
        enBinance = { fuente: 'Binance', motivo: null, a: { ...r.a, nombre: e[0].simbolo, simbolo: e[0].simbolo, otros: [] }, b: { ...r.b, nombre: e[1].simbolo, simbolo: e[1].simbolo, otros: [] } };
        if (comunes(r.a.serie, r.b.serie) >= dias - 5) return enBinance;
      }
    }
    // 2) DefiLlama para las dos
    if (!enBinance) return { fuente: 'DefiLlama', motivo, ...(await dosEnLlama(e, dias, o)) };
    // Binance cotiza las dos pero no cubre el periodo (moneda recién llegada): se usa la otra fuente solo si da más días y son las mismas monedas.
    try {
      const otra = await dosEnLlama(e, dias, o);
      const antes = comunes(enBinance.a.serie, enBinance.b.serie);
      if (comunes(otra.a.serie, otra.b.serie) > antes + 5 && mismaMoneda(enBinance.a.serie, otra.a.serie) && mismaMoneda(enBinance.b.serie, otra.b.serie)) {
        const cortas = [enBinance.a, enBinance.b].filter((x) => x.urls.length && x.serie.length < dias - 5).map((x) => x.simbolo);
        return { fuente: 'DefiLlama', motivo: 'Binance solo tiene ' + antes + ' días de ' + cortas.join(' y de '), ...otra };
      }
    } catch (err) { /* la otra fuente no ayuda: se queda lo que hay en Binance */ }
    return enBinance;
  }

  return { pareja, binance, llama, leerEntrada, candidatosIndice, TOLERANCIA };
});
