/* Buscar un activo y ordenar la cesta por lo parecido que se mueve (Observatorio de mercado, pregunta 4).
   Funciones puras: no tocan la página ni la red. La página trae los datos y se los pasa; aquí solo se interpreta lo que se pega,
   se alinean los cierres de un activo con la rejilla de días de la cesta y se ordena. La correlación la calcula MCALC (assets/mercado-calc.js),
   la misma del resto de la página: Pearson entre los rendimientos diarios, en los últimos n días en que ambos tienen dato.
   Reglas de alineación (iguales a las que usa la lectura diaria para la cesta):
   - Binance: cada vela diaria se pone en su día UTC de apertura y se toma su cierre; una vela sin terminar no entra.
   - DefiLlama: su precio con marca de tiempo a las 00:00 UTC del día D+1 es el precio de cierre del día D; se coge el punto más cercano a la
     medianoche (como mucho a 6 horas) y se descartan los demás, para que un precio suelto a media mañana no pise el cierre.
   - Un activo solo se compara si su último cierre es el último día de la cesta: nunca se correlaciona con datos viejos sin avisar.
   Vale en el navegador (window.CBUSCA) y en Node (module.exports), para poder probarlo. */
(function (raiz) {
  const DIA = 86400;
  const num = (x) => typeof x === 'number' && isFinite(x);
  const EVM = ['ethereum', 'bsc', 'polygon', 'arbitrum', 'optimism', 'base', 'avax'];
  const CADENAS = { ethereum: 'Ethereum', bsc: 'BNB Chain', polygon: 'Polygon', arbitrum: 'Arbitrum', optimism: 'Optimism', base: 'Base', avax: 'Avalanche', tron: 'TRON', solana: 'Solana' };
  const norm = (x) => String(x == null ? '' : x).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
  const unicos = (a) => a.filter((x, i) => x && a.indexOf(x) === i);

  // Lo que ha pegado la persona: una dirección de contrato (con o sin cadena delante) o un texto (símbolo o nombre).
  function interpretar(texto) {
    const t = String(texto == null ? '' : texto).trim();
    if (!t) return { tipo: 'vacio' };
    const conCadena = /^([a-z]+):(\S+)$/i.exec(t);
    if (conCadena && CADENAS[conCadena[1].toLowerCase()]) {
      const cadena = conCadena[1].toLowerCase(), dir = conCadena[2];
      if (cadena === 'tron' ? /^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(dir) : cadena === 'solana' ? /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(dir) : /^0x[0-9a-fA-F]{40}$/.test(dir)) return { tipo: 'direccion', direccion: dir, cadenas: [cadena] };
      return { tipo: 'invalido', motivo: 'Eso no tiene el formato de una dirección de ' + CADENAS[cadena] + '.' };
    }
    if (/^0x[0-9a-fA-F]{40}$/.test(t)) return { tipo: 'direccion', direccion: t, cadenas: EVM.slice() };
    if (/^0x/i.test(t)) return { tipo: 'invalido', motivo: 'Empieza como una dirección de contrato, pero no tiene el largo de una (0x y 40 cifras o letras de la a a la f).' };
    if (/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(t)) return { tipo: 'direccion', direccion: t, cadenas: ['tron', 'solana'] };
    if (/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(t)) return { tipo: 'direccion', direccion: t, cadenas: ['solana'] };
    const s = t.replace(/^\$/, '').trim();
    if (!s) return { tipo: 'vacio' };
    const m = /^(.+?)\s*[/_-]?\s*USDT$/i.exec(s); // «FETUSDT», «FET/USDT», «fet-usdt»: se busca FET
    const sinPar = m && m[1].trim() ? m[1].trim() : null;
    return { tipo: 'texto', texto: s, candidatos: unicos(sinPar ? [sinPar, s] : [s]) };
  }

  // Símbolos que se pueden pedir a Binance: solo letras y cifras, en mayúsculas.
  function simbolosBinance(candidatos) { return unicos((candidatos || []).map((c) => String(c).trim().toUpperCase()).filter((c) => /^[A-Z0-9]{1,15}$/.test(c) && c !== 'USDT')); }

  // Busca en la cesta por símbolo o por nombre, sin mayúsculas ni tildes. Exacto primero; si no, por parte del nombre (mínimo 3 letras).
  function buscarEnCesta(activos, candidatos) {
    const lista = activos || [];
    for (const c of (candidatos || [])) { const k = norm(c); if (!k) continue; const a = lista.find((x) => norm(x.s) === k) || lista.find((x) => norm(x.n) === k); if (a) return { tipo: 'uno', a }; }
    const k = norm((candidatos || [])[0]); if (k.length < 3) return null;
    const parte = lista.filter((x) => norm(x.n).includes(k) || norm(x.s).startsWith(k));
    return parte.length === 1 ? { tipo: 'uno', a: parte[0] } : parte.length > 1 ? { tipo: 'varios', lista: parte } : null;
  }

  // Activos que la cesta dejó fuera por una razón que impide comparar (no por falta de datos): stablecoins, oro en fichas, anclados al dólar o
  // letras que en Binance son otro activo. Los demás (p. ej. «menos de 120 días») se pueden seguir probando.
  function excluidoDefinitivo(ex) { return !!ex && /^(stablecoin|oro|anclado|el precio)/.test(String(ex.motivo || '')); }
  function buscarExcluido(excluidos, candidatos) { for (const c of (candidatos || [])) { const k = norm(c); const e = (excluidos || []).find((x) => norm(x.s) === k || norm(x.n) === k); if (e) return e; } return null; }

  const urlBinance = (simbolo) => 'https://data-api.binance.vision/api/v3/klines?symbol=' + encodeURIComponent(simbolo) + 'USDT&interval=1d&limit=1000';
  const urlLlamaActual = (monedas) => 'https://coins.llama.fi/prices/current/' + monedas.map(encodeURIComponent).join(',');
  const urlLlamaGrafico = (moneda, desdeSeg) => 'https://coins.llama.fi/chart/' + encodeURIComponent(moneda) + '?start=' + Math.floor(desdeSeg) + '&span=500&period=1d';
  const diaDe = (ms) => new Date(ms).toISOString().slice(0, 10);

  // Velas diarias de Binance → cierres sobre la rejilla de días de la cesta (null donde no hay).
  function cierresBinance(velas, dias, ahoraMs) {
    const pos = new Map((dias || []).map((d, i) => [d, i])); const c = new Array((dias || []).length).fill(null);
    for (const x of (velas || [])) {
      const ap = Number(x && x[0]), cierre = Number(x && x[6]), v = Number(x && x[4]);
      if (!isFinite(ap) || (num(ahoraMs) && cierre > ahoraMs)) continue; // vela sin terminar
      const i = pos.get(diaDe(ap)); if (i != null && v > 0 && isFinite(v)) c[i] = v;
    }
    return c;
  }

  // Puntos de DefiLlama [{ timestamp (s), price }] → cierres sobre la rejilla: el precio de las 00:00 UTC del día D+1 es el cierre del día D.
  function cierresLlama(puntos, dias) {
    const pos = new Map((dias || []).map((d, i) => [d, i])); const c = new Array((dias || []).length).fill(null); const dist = new Array(c.length).fill(Infinity);
    for (const p of (puntos || [])) {
      const ts = Number(p && p.timestamp), v = Number(p && p.price); if (!isFinite(ts) || !(v > 0) || !isFinite(v)) continue;
      const medianoche = Math.round(ts / DIA) * DIA, d = Math.abs(ts - medianoche); if (d > 6 * 3600) continue;
      const i = pos.get(diaDe((medianoche - DIA) * 1000)); if (i == null || d >= dist[i]) continue;
      c[i] = v; dist[i] = d;
    }
    return c;
  }

  // Ordena la cesta por correlación con «c» (la serie del activo buscado) a n días, de mayor a menor. «M» es MCALC.
  // Los que no tienen n días en común, o cuyos datos no llegan al mismo último día, van aparte como «sin dato».
  function ordenar(M, c, activos, n, propio) {
    const fin = M.ultimo(c); const filas = [], sinDato = [];
    for (const a of (activos || [])) {
      if (a === propio || a.c === c) continue;
      const r = fin >= 0 && M.ultimo(a.c) === fin ? M.corr(c, a.c, n) : null;
      if (typeof r === 'number' && isFinite(r)) filas.push({ a, r }); else sinDato.push(a);
    }
    filas.sort((x, y) => y.r - x.r || String(x.a.s).localeCompare(String(y.a.s)));
    return { filas, sinDato };
  }

  const API = { interpretar, simbolosBinance, buscarEnCesta, buscarExcluido, excluidoDefinitivo, urlBinance, urlLlamaActual, urlLlamaGrafico, cierresBinance, cierresLlama, ordenar, CADENAS, EVM };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else raiz.CBUSCA = API;
})(typeof window !== 'undefined' ? window : globalThis);
