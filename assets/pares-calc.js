/* Cálculos del estudio de parejas para pools de liquidez concentrada. Funciones puras: reciben cierres diarios y devuelven números o null.
   Nunca rellenan huecos: un día solo cuenta si las DOS monedas tienen cierre ese día.
   Definiciones (las mismas que explica la página):
   - Ratio de un día: cierre de A / cierre de B, los dos del mismo día (UTC).
   - Ratio inicial: el del primer día del periodo con dato de las dos.
   - Banda ±X %: de ratio inicial × (1 − X/100) a ratio inicial × (1 + X/100), bordes incluidos.
   - Salida: un día fuera de la banda cuando el día con dato anterior estaba dentro. Vuelta: lo contrario.
   - Eficiencia de capital frente a una posición sin rango (fórmula de Uniswap v3 / Orca): 1 / (1 − (√(1 − x) + 1/√(1 + x)) / 2), con x = X/100.
   - Rendimientos diarios: logarítmicos, solo entre dos días seguidos con dato. Volatilidad: desviación típica (n−1) × √365.
   - Correlación de Pearson: la de esos rendimientos. Spearman: Pearson sobre sus puestos ordenados (empates: puesto medio).
   Vale en el navegador (window.PARES, necesita window.MCALC) y en Node (module.exports). */
(function (raiz, fabrica) {
  if (typeof module === 'object' && module.exports) module.exports = fabrica(require('./mercado-calc.js'));
  else raiz.PARES = fabrica(raiz.MCALC);
})(typeof self !== 'undefined' ? self : this, function (M) {
  'use strict';
  const num = (x) => typeof x === 'number' && isFinite(x);
  const BANDAS = Object.freeze([20, 25, 30, 32, 35, 38, 40, 45, 50, 60]);
  const VENTANAS = Object.freeze([30, 60, 90]);
  const HORIZONTES = Object.freeze([30, 90, 180]);
  const MIN_DIAS = 180;          // mínimo pedido para sacar conclusiones
  const fecha = (dia) => new Date(dia * 86400000).toISOString().slice(0, 10);

  /* ---------- alineado ---------- */
  // a, b: [{ dia: número de día UTC (ms / 86 400 000), c: cierre }]. Devuelve series por calendario, con null donde falta.
  // «dias» recorta a los últimos n días de calendario que acaban en el último día común.
  function alinear(a, b, dias) {
    const limpia = (s) => { const m = new Map(); for (const p of s || []) if (p && Number.isInteger(p.dia) && num(p.c) && p.c > 0) m.set(p.dia, p.c); return m; };
    const ma = limpia(a), mb = limpia(b);
    const comunes = [...ma.keys()].filter((d) => mb.has(d)).sort((x, y) => x - y);
    if (!comunes.length) return null;
    const fin = comunes[comunes.length - 1];
    const usables = dias ? comunes.filter((d) => d > fin - dias) : comunes;
    const ini = usables[0];
    const fechas = [], A = [], B = [], R = [];
    for (let d = ini; d <= fin; d++) {
      const x = ma.has(d) ? ma.get(d) : null, y = mb.has(d) ? mb.get(d) : null;
      fechas.push(fecha(d)); A.push(x); B.push(y); R.push(x != null && y != null ? x / y : null);
    }
    const idx = []; for (let i = 0; i < R.length; i++) if (R[i] != null) idx.push(i);
    return { fechas, A, B, R, idx, n: idx.length, calendario: R.length, faltan: fechas.filter((_, i) => R[i] == null), desde: fechas[0], hasta: fechas[fechas.length - 1] };
  }

  /* ---------- estadística ---------- */
  function pearson(x, y) {
    const n = x.length; if (n < 2 || y.length !== n) return null;
    let mx = 0, my = 0; for (let i = 0; i < n; i++) { mx += x[i]; my += y[i]; } mx /= n; my /= n;
    let sxy = 0, sxx = 0, syy = 0;
    for (let i = 0; i < n; i++) { sxy += (x[i] - mx) * (y[i] - my); sxx += (x[i] - mx) ** 2; syy += (y[i] - my) ** 2; }
    return sxx > 1e-24 && syy > 1e-24 ? sxy / Math.sqrt(sxx * syy) : null;
  }
  function puestos(v) {
    const orden = v.map((x, i) => [x, i]).sort((p, q) => p[0] - q[0]);
    const r = new Array(v.length);
    for (let i = 0; i < orden.length;) {
      let j = i; while (j + 1 < orden.length && orden[j + 1][0] === orden[i][0]) j++;
      for (let k = i; k <= j; k++) r[orden[k][1]] = (i + j) / 2 + 1;
      i = j + 1;
    }
    return r;
  }
  const spearman = (x, y) => (x.length < 2 ? null : pearson(puestos(x), puestos(y)));
  // parejas de rendimientos (los dos con dato), en orden
  function parejas(ra, rb) { const x = [], y = [], i = []; for (let k = 0; k < ra.length; k++) if (num(ra[k]) && num(rb[k])) { x.push(ra[k]); y.push(rb[k]); i.push(k); } return { x, y, i }; }
  // correlación móvil: en cada día, la de las n parejas que acaban en él
  function movil(p, largo, n, f) { const s = new Array(largo).fill(null); for (let k = n - 1; k < p.i.length; k++) s[p.i[k]] = f(p.x.slice(k - n + 1, k + 1), p.y.slice(k - n + 1, k + 1)); return s; }
  function resumen(serie) {
    const v = serie.filter(num); if (!v.length) return null;
    const o = v.slice().sort((a, b) => a - b), m = o.length >> 1;
    return { n: v.length, min: o[0], max: o[o.length - 1], mediana: o.length % 2 ? o[m] : (o[m - 1] + o[m]) / 2, ultimo: v[v.length - 1], altas: v.filter((x) => x >= 0.7).length / v.length };
  }

  /* ---------- correlación entre las dos monedas ---------- */
  function correlacion(al) {
    const ra = M.retornos(al.A), rb = M.retornos(al.B), p = parejas(ra, rb);
    const ventanas = VENTANAS.map((n) => {
      const pe = movil(p, al.R.length, n, pearson), sp = movil(p, al.R.length, n, spearman);
      return { dias: n, pearson: pe, spearman: sp, resumenPearson: resumen(pe), resumenSpearman: resumen(sp) };
    });
    let ambasSuben = 0, ambasBajan = 0, opuestas = 0, planas = 0, aBaja = 0, aBajaBbaja = 0, aSube = 0, aSubeBsube = 0;
    for (let k = 0; k < p.x.length; k++) {
      const x = p.x[k], y = p.y[k];
      if (x > 0 && y > 0) ambasSuben++; else if (x < 0 && y < 0) ambasBajan++; else if (x * y < 0) opuestas++; else planas++;
      if (x < 0) { aBaja++; if (y < 0) aBajaBbaja++; }
      if (x > 0) { aSube++; if (y > 0) aSubeBsube++; }
    }
    let mx = 0, my = 0; for (let k = 0; k < p.x.length; k++) { mx += p.x[k]; my += p.y[k]; } mx /= p.x.length || 1; my /= p.x.length || 1;
    let cov = 0, vy = 0; for (let k = 0; k < p.x.length; k++) { cov += (p.x[k] - mx) * (p.y[k] - my); vy += (p.y[k] - my) ** 2; }
    const n = p.x.length;
    const quieta = n > 1 && !(M.desv(p.x) > 1e-12 && M.desv(p.y) > 1e-12);
    return {
      quieta,
      n, pearson: pearson(p.x, p.y), spearman: spearman(p.x, p.y), beta: vy > 1e-24 ? cov / vy : null, ventanas,
      volA: n > 1 ? M.desv(p.x) * Math.sqrt(365) : null, volB: n > 1 ? M.desv(p.y) * Math.sqrt(365) : null,
      conjunto: { n, ambasSuben, ambasBajan, opuestas, planas, mismaDireccion: n ? (ambasSuben + ambasBajan) / n : null, bCaeSiACae: aBaja ? aBajaBbaja / aBaja : null, bSubeSiASube: aSube ? aSubeBsube / aSube : null },
    };
  }

  /* ---------- el ratio ---------- */
  // tramos: cambios de tendencia de al menos «umbral» (0,15 = 15 %) desde el último extremo
  function tramos(al, umbral) {
    const { R, idx, fechas } = al; if (idx.length < 2) return [];
    const out = []; let ini = idx[0], ext = idx[0], sentido = 0;
    for (const i of idx.slice(1)) {
      if (sentido === 0) {
        if (R[i] >= R[ini] * (1 + umbral)) { sentido = 1; ext = i; }
        else if (R[i] <= R[ini] * (1 - umbral)) { sentido = -1; ext = i; }
      } else if ((sentido === 1 && R[i] >= R[ext]) || (sentido === -1 && R[i] <= R[ext])) ext = i;
      else if ((sentido === 1 && R[i] <= R[ext] * (1 - umbral)) || (sentido === -1 && R[i] >= R[ext] * (1 + umbral))) {
        out.push([ini, ext]); ini = ext; ext = i; sentido = -sentido;
      }
    }
    const fin = idx[idx.length - 1];
    if (sentido === 0) out.push([ini, fin]); else { out.push([ini, ext]); if (ext !== fin) out.push([ext, fin]); }
    return out.map(([a, b], k) => ({ desde: fechas[a], hasta: fechas[b], cambio: R[b] / R[a] - 1, dias: b - a, enCurso: k === out.length - 1 }));
  }
  function ratio(al) {
    const { R, idx, fechas } = al; const i0 = idx[0], iz = idx[idx.length - 1], r0 = R[i0];
    let max = i0, min = i0, bajo = i0, alto = i0;
    let subida = { cambio: 0, desde: fechas[i0], hasta: fechas[i0] }, caida = { cambio: 0, desde: fechas[i0], hasta: fechas[i0] };
    let mayorSubida = null, mayorBajada = null; const diarias = [];
    for (let k = 0; k < idx.length; k++) {
      const i = idx[k];
      if (R[i] > R[max]) max = i;
      if (R[i] < R[min]) min = i;
      if (R[i] < R[bajo]) bajo = i;
      if (R[i] > R[alto]) alto = i;
      if (R[i] / R[bajo] - 1 > subida.cambio) subida = { cambio: R[i] / R[bajo] - 1, desde: fechas[bajo], hasta: fechas[i] };
      if (R[i] / R[alto] - 1 < caida.cambio) caida = { cambio: R[i] / R[alto] - 1, desde: fechas[alto], hasta: fechas[i] };
      if (k && i - idx[k - 1] === 1) {
        const v = R[i] / R[idx[k - 1]] - 1; diarias.push({ i, v });
        if (!mayorSubida || v > mayorSubida.cambio) mayorSubida = { cambio: v, fecha: fechas[i] };
        if (!mayorBajada || v < mayorBajada.cambio) mayorBajada = { cambio: v, fecha: fechas[i] };
      }
    }
    const abs = diarias.map((d) => Math.abs(d.v)).sort((a, b) => a - b), m = abs.length >> 1;
    const logs = M.retornos(R).filter(num);
    const vol30 = M.serieVol(R, 30).map((v) => (v == null ? null : v / 100));
    const serieDiaria = new Array(R.length).fill(null); for (const d of diarias) serieDiaria[d.i] = d.v;
    // periodos agitados: días seguidos con la volatilidad de 30 días en el cuarto quinto superior de su propia historia
    const vs = vol30.filter(num).sort((a, b) => a - b), corte = vs.length >= 60 ? vs[Math.floor(0.8 * (vs.length - 1))] : null;
    const agitados = [];
    if (corte != null) {
      let ini = null, pico = 0;
      for (let i = 0; i <= vol30.length; i++) {
        if (i < vol30.length && num(vol30[i]) && vol30[i] > corte) { if (ini == null) ini = i; pico = Math.max(pico, vol30[i]); }
        else if (ini != null) { agitados.push({ desde: fechas[ini], hasta: fechas[i - 1], pico, dias: i - ini }); ini = null; pico = 0; }
      }
    }
    return {
      inicial: r0, ultimo: R[iz], cambioTotal: R[iz] / r0 - 1,
      bandaSinSalir: Math.max(R[max] / r0 - 1, 1 - R[min] / r0),     // la ± más estrecha que no se habría salido nunca (mirando hacia atrás)
      maximo: { ratio: R[max], fecha: fechas[max], desviacion: R[max] / r0 - 1 },
      minimo: { ratio: R[min], fecha: fechas[min], desviacion: R[min] / r0 - 1 },
      subidaAcumulada: subida, caidaAcumulada: caida,
      variacion: { n: diarias.length, mediaAbs: abs.length ? abs.reduce((s, x) => s + x, 0) / abs.length : null, medianaAbs: abs.length ? (abs.length % 2 ? abs[m] : (abs[m - 1] + abs[m]) / 2) : null, mayorSubida, mayorBajada, serie: serieDiaria },
      volatilidad: logs.length > 1 ? M.desv(logs) * Math.sqrt(365) : null,
      vol30, corteAgitado: corte, agitados, tramos: tramos(al, 0.15),
    };
  }

  /* ---------- bandas ---------- */
  function eficiencia(pct) { const x = pct / 100; if (!(x > 0 && x < 1)) return null; return 1 / (1 - (Math.sqrt(1 - x) + 1 / Math.sqrt(1 + x)) / 2); }
  const limites = (centro, pct) => ({ min: centro * (1 - pct / 100), max: centro * (1 + pct / 100) });
  const dentroDe = (r, l) => r >= l.min * (1 - 1e-12) && r <= l.max * (1 + 1e-12);
  function banda(al, pct) {
    const { R, idx, fechas } = al; const r0 = R[idx[0]], l = limites(r0, pct);
    let dentro = 0, anterior = true, actual = null; const periodos = [];
    for (const i of idx) {
      const r = R[i], ok = dentroDe(r, l);
      if (ok) { dentro++; if (actual) { actual.vuelta = fechas[i]; periodos.push(actual); actual = null; } }
      else {
        const des = r / r0 - 1, fuera = r > l.max ? des - pct / 100 : -des - pct / 100;
        if (anterior) actual = { salida: fechas[i], ultimoFuera: fechas[i], vuelta: null, dias: 0, lado: r > l.max ? 'arriba' : 'abajo', desviacion: des, masAllaDelBorde: fuera };
        actual.dias++; actual.ultimoFuera = fechas[i];
        if (Math.abs(des) > Math.abs(actual.desviacion)) actual.desviacion = des;
        actual.masAllaDelBorde = Math.max(actual.masAllaDelBorde, fuera);
      }
      anterior = ok;
    }
    if (actual) periodos.push(actual);
    const n = idx.length, fuera = n - dentro, ef = eficiencia(pct);
    return {
      pct, min: l.min, max: l.max, dias: n, diasDentro: dentro, diasFuera: fuera, pctDentro: dentro / n, pctFuera: fuera / n,
      salidas: periodos.length, maxDiasFuera: periodos.reduce((m, p) => Math.max(m, p.dias), 0),
      masAllaDelBorde: periodos.reduce((m, p) => Math.max(m, p.masAllaDelBorde), 0), periodos,
      fueraAlFinal: periodos.length > 0 && periodos[periodos.length - 1].vuelta == null,
      eficiencia: ef, aprovechada: ef * (dentro / n),
    };
  }
  const bandas = (al, lista) => (lista || BANDAS).map((p) => banda(al, p));

  /* ---------- «¿y si hubiera abierto la posición otro día?» ---------- */
  // Para cada día de entrada con «h» días de datos por delante: centro = ratio de ese día, y se mira lo que pasó en los h días siguientes.
  function entradas(al, pct, h) {
    const v = al.idx.map((i) => al.R[i]); const casos = v.length - h; if (casos < 1) return null;
    let sinSalir = 0; const partes = new Array(casos);
    for (let s = 0; s < casos; s++) {
      const l = limites(v[s], pct); let dentro = 0;
      for (let j = s; j <= s + h; j++) if (dentroDe(v[j], l)) dentro++;
      partes[s] = dentro / (h + 1); if (dentro === h + 1) sinSalir++;
    }
    partes.sort((a, b) => a - b); const m = casos >> 1;
    return { horizonte: h, casos, sinSalir: sinSalir / casos, medianaDentro: casos % 2 ? partes[m] : (partes[m - 1] + partes[m]) / 2, peorDecilDentro: partes[Math.floor(0.1 * (casos - 1))] };
  }
  const robustez = (al, lista) => (lista || BANDAS).map((pct) => ({ pct, horizontes: HORIZONTES.map((h) => entradas(al, pct, h)) }));

  /* ---------- conclusiones ---------- */
  // Reglas fijas y explícitas. «umbral»: parte mínima de días dentro que se exige a la banda equilibrada (0,9 = 90 %).
  // «casosConservador»: parte mínima de entradas a 90 días sin ninguna salida que se exige a la banda conservadora.
  function conclusiones(bs, rob, { umbral = 0.9, casosConservador = 0.9 } = {}) {
    const orden = bs.slice().sort((a, b) => a.pct - b.pct);
    const eficiente = orden[0];
    const aprovechada = orden.reduce((m, b) => (b.aprovechada > m.aprovechada + 1e-12 ? b : m), orden[0]);
    const tope = Math.max(...orden.map((b) => b.pctDentro));
    const permanencia = orden.find((b) => b.pctDentro >= tope - 1e-12);
    const equilibrio = orden.find((b) => b.pctDentro >= umbral - 1e-12) || null;
    const en90 = (pct) => { const r = (rob || []).find((x) => x.pct === pct); return r ? r.horizontes.find((h) => h && h.horizonte === 90) || null : null; };
    const hay90 = orden.some((b) => en90(b.pct));
    const conservadora = hay90 ? orden.find((b) => b.salidas === 0 && en90(b.pct) && en90(b.pct).sinSalir >= casosConservador - 1e-12) || null : null;
    return {
      umbral, casosConservador, eficiente: eficiente.pct, aprovechada: aprovechada.pct, permanencia: permanencia.pct,
      equilibrio: equilibrio && equilibrio.pct, conservadora: conservadora && conservadora.pct, sinDatosConservador: !hay90,
      sinSalidas: (orden.find((b) => b.salidas === 0) || {}).pct || null,
    };
  }

  function estudiar(a, b, { dias, umbral } = {}) {
    const al = alinear(a, b, dias);
    if (!al || al.n < 2) return { ok: false, motivo: 'SIN_DIAS_COMUNES' };
    const bs = bandas(al), rob = robustez(al);
    return { ok: true, al, suficiente: al.n >= MIN_DIAS, correlacion: correlacion(al), ratio: ratio(al), bandas: bs, robustez: rob, conclusiones: al.n >= MIN_DIAS ? conclusiones(bs, rob, { umbral }) : null };
  }

  return { BANDAS, VENTANAS, HORIZONTES, MIN_DIAS, alinear, pearson, spearman, puestos, correlacion, ratio, tramos, eficiencia, limites, banda, bandas, entradas, robustez, conclusiones, estudiar, fecha };
});
