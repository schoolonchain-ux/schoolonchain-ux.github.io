/* Observatorio de mercado (mercado.html). Fase 2: lectura del día, capital y mapa de calor, liquidez, sectores, volatilidad y desacoples.
   Lee data/mercado.json y data/mercado-serie.json (los genera cada día tools/equipoia/mercado.cjs con lecturas públicas) y, en vivo desde
   el navegador, el precio de ahora (una lectura ligera por minuto) y un libro de órdenes de Binance solo cuando se pide. Todos los cálculos están en assets/mercado-calc.js y las frases de la lectura del día en assets/mercado-lectura.js (los dos con pruebas y contraste con numpy). Sin IA.
   Cada cifra se puede pulsar: abre su regla, su serie y el enlace a la respuesta en bruto del servicio. Si falta un dato, se dice. */
(function () {
  const { el } = window.C; const M = window.MCALC; const raiz = document.getElementById('ob-raiz'); if (!raiz || !M) return;
  const nf = (x, d = 0) => Number(x).toLocaleString('es-ES', { useGrouping: 'always', minimumFractionDigits: d, maximumFractionDigits: d });
  const SD = 'sin dato';
  const sg = (x, d = 2) => (x == null || !isFinite(x) ? SD : (x < 0 ? '−' : '') + nf(Math.abs(x), d));
  const pct = (x, d = 1) => (x == null || !isFinite(x) ? SD : (Number(Math.abs(x * 100).toFixed(d)) === 0 ? '' : x >= 0 ? '+' : '−') + nf(Math.abs(x * 100), d) + ' %'); // un cambio que redondea a cero va sin signo
  const mUsd = (x) => (x == null ? SD : x >= 1e6 ? nf(x / 1e6, x >= 1e9 ? 0 : 1) + ' M$' : nf(x) + ' $');
  const precio = (x) => (x == null ? SD : (x >= 100 ? nf(x, 0) : x >= 1 ? nf(x, 2) : x >= 0.01 ? nf(x, 4) : nf(x, 8)) + ' $');
  const signo = (x) => (x == null || !isFinite(x) ? '' : x >= 0 ? 'ob-sube' : 'ob-baja');
  const fh = (iso) => { const d = new Date(iso); return isNaN(d) ? SD : d.getUTCDate() + '-' + ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'][d.getUTCMonth()] + '-' + d.getUTCFullYear() + ', ' + String(d.getUTCHours()).padStart(2, '0') + ':' + String(d.getUTCMinutes()).padStart(2, '0') + ' UTC'; };
  const fd = (d) => { const m = /^(\d{4})-(\d\d)-(\d\d)/.exec(d || ''); return m ? Number(m[3]) + '-' + ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'][Number(m[2]) - 1] + '-' + m[1] : SD; };
  const traer = (u, ms = 15000) => fetch(u, { cache: 'no-cache', signal: AbortSignal.timeout(ms) }).then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); });
  let D = null, SP = null, vivo = null, vivoError = null, periodo = '24h';
  const DC = () => fd(D.dias[D.dias.length - 1]);   // último día cerrado de los cierres diarios (la página no escribe «ayer»: dice la fecha)

  /* ---------- panel de origen: toda cifra abre el suyo ---------- */
  const dlg = el('dialog', { class: 'ob-panel' }); document.body.append(dlg);
  dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
  const fx = (v) => (/^\d{4}-\d\d-\d\d$/.test(v) ? fd(v) : v === 'ahora' ? 'momento de la lectura en vivo' : v);
  function grafico(x, y, fmt, y2, nombres) {
    const marcas = (q) => { const p = []; for (let i = 0; i < (q || []).length; i++) if (typeof q[i] === 'number' && isFinite(q[i])) p.push([i, q[i]]); return p; };
    const p = marcas(y), p2 = marcas(y2); const dos = p2.length > 1;
    if (p.length < 2) return el('p', { class: 'ob-nota' }, 'No hay serie suficiente para dibujarla.');
    const W = 680, H = 150, mi = 6, ms = 8, mb = 8; let lo = Infinity, hi = -Infinity; for (const q of (dos ? p.concat(p2) : p)) { if (q[1] < lo) lo = q[1]; if (q[1] > hi) hi = q[1]; } if (hi === lo) { hi += 1; lo -= 1; }
    const i0 = dos ? Math.min(p[0][0], p2[0][0]) : p[0][0], i1 = dos ? Math.max(p[p.length - 1][0], p2[p2.length - 1][0]) : p[p.length - 1][0];
    const X = (i) => mi + (i - i0) / (i1 - i0) * (W - 2 * mi), Y = (v) => ms + (1 - (v - lo) / (hi - lo)) * (H - ms - mb);
    const linea = (q, cls) => '<polyline' + (cls ? ' class="' + cls + '"' : '') + ' fill="none" stroke="currentColor" stroke-width="1.8" points="' + q.map((r) => X(r[0]).toFixed(1) + ',' + Y(r[1]).toFixed(1)).join(' ') + '"/>';
    const svg = '<svg class="ob-graf" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + (dos ? 'Dos series' : 'Serie') + '">' + (dos ? linea(p2, 's2') : '') + linea(p) + '</svg>';
    return el('div', null, dos ? leyenda([['var(--acc)', (nombres || [])[0] || 'Primera serie'], ['var(--mut)', (nombres || [])[1] || 'Segunda serie']]) : null, el('div', { html: svg }), el('p', { class: 'ob-nota', style: 'margin-top:0' }, (dos ? 'Entre ' + fmt(lo) + ' y ' + fmt(hi) : 'Máximo ' + fmt(hi) + ' · mínimo ' + fmt(lo)) + ' · del ' + fx(x[i0]) + ' al ' + fx(x[i1]) + '.'));
  }
  function abrir(o) {
    const c = el('div', { class: 'ob-pc' }, el('button', { class: 'cerrar', title: 'Cerrar', 'aria-label': 'Cerrar', onclick: () => dlg.close() }, '×'), el('h3', null, o.t), o.sub ? el('p', { class: 'sub' }, o.sub) : null);
    if (o.cifras && o.cifras.length) c.append(el('dl', null, o.cifras.map(([k, v]) => [el('dt', null, k), el('dd', null, v)])));
    if (o.serie) c.append(grafico(o.serie.x, o.serie.y, o.serie.fmt || ((v) => nf(v, 2)), o.serie.y2, o.serie.nombres), o.serie.pie ? el('p', { class: 'ob-nota' }, o.serie.pie) : null);
    if (o.regla) c.append(el('p', { class: 'regla' }, el('b', null, 'Cómo se calcula. '), o.regla));
    if (o.limite) c.append(el('p', { class: 'regla' }, el('b', null, 'Qué no dice. '), o.limite));
    c.append(el('p', { class: 'ob-nota', style: 'margin-top:12px' }, el('b', null, 'De dónde sale')), el('ul', { class: 'fu' }, (o.fuentes || []).map((f) => el('li', null, f.t + ': ', el('a', { href: f.u, target: '_blank', rel: 'noopener' }, f.e || 'respuesta en bruto del servicio')))));
    dlg.replaceChildren(c); if (!dlg.open) dlg.showModal();
  }
  const fuenteDe = (re) => { const f = (D.fuentes || []).find((x) => re.test(x.que)); return f ? [{ t: f.que, u: f.url }] : []; };

  /* ---------- series con el precio de ahora al final (si hay lectura en vivo) ---------- */
  const serieDe = (a) => { const v = vivo && vivo.get(a.par); return v ? a.c.concat([v.ultimo]) : a.c; };
  const diasDe = (a) => (vivo && vivo.get(a.par) ? D.dias.concat(['ahora']) : D.dias);
  function rendPeriodo(a, k) { if (k === '24h') { const v = vivo && vivo.get(a.par); return v && v.apertura > 0 ? v.ultimo / v.apertura - 1 : null; } return M.rend(serieDe(a), Number(k)); }
  const PERIODOS = [['24h', '24 horas', 0.08], ['7', '7 días', 0.15], ['30', '30 días', 0.3], ['90', '90 días', 0.5], ['365', '1 año', 1]];

  /* ---------- serie propia: lo que no tiene histórico gratuito (una lectura al día, la guarda el programa diario) ---------- */
  const filasSerie = () => (SP && Array.isArray(SP.filas) ? SP.filas : []).filter((x) => x && x.dia);
  function bloqueSerie() {
    const F = filasSerie(); const porque = 'La dominancia y el capital total no tienen histórico gratuito, así que el observatorio guarda su propia lectura, una al día. ';
    if (!F.length) return el('p', { class: 'ob-nota' }, porque + 'Todavía no hay ninguna guardada.');
    const cuantas = 'Serie propia: ' + F.length + (F.length === 1 ? ' lectura' : ' lecturas') + ', desde el ' + fd(F[0].dia) + '. ';
    if (F.length < 2) return el('p', { class: 'ob-nota' }, porque + cuantas + 'Hacen falta al menos dos días para poder comparar.');
    const x = F.map((q) => q.dia), u = F[F.length - 1], p = F[0];
    const o = (t, campo, fmt, regla) => ({ t, sub: 'Serie propia del observatorio · ' + F.length + ' lecturas, del ' + fd(p.dia) + ' al ' + fd(u.dia), cifras: [['Primera lectura (' + fd(p.dia) + ')', fmt(p[campo])], ['Última lectura (' + fd(u.dia) + ')', fmt(u[campo])]], serie: { x, y: F.map((q) => q[campo]), fmt, pie: 'Un punto por cada día leído. Si un día no se pudo leer, no se rellena.' }, regla, limite: 'Es una lectura al día, a la hora en que se actualiza la web: no recoge lo que pasa entre una y otra. La serie empieza el día de la primera lectura; lo anterior no existe gratis.', fuentes: fuenteDe(/Capitalización total/).concat([{ t: 'Serie propia del observatorio', u: 'data/mercado-serie.json', e: 'fichero completo' }]) });
    const b = (t, ob) => el('button', { class: 'btn mini', onclick: () => abrir(ob) }, t);
    return el('p', { class: 'ob-nota' }, porque + cuantas, b('Dominancia de bitcoin', o('Dominancia de bitcoin, serie propia', 'btcPct', (v) => nf(v, 2) + ' %', 'Porcentaje del capital total del mercado que es bitcoin, según CoinGecko, guardado una vez al día.')), ' ', b('Capital total', o('Capital total del mercado, serie propia', 'capTotalUsd', mUsd, 'Capitalización total del mercado según CoinGecko, guardada una vez al día.')));
  }

  /* ---------- 1 · capital ---------- */
  function capital() {
    pintarRedes();
    const G = D.global, S = D.stables; const pSt = S.totalUsd / G.capTotalUsd * 100, pB = G.dominanciaPct.btc, pE = G.dominanciaPct.eth, pR = 100 - pB - pE - pSt;
    const seg = (cls, t, p, o) => el('button', { class: cls, style: 'width:' + Math.max(p, 0).toFixed(2) + '%', title: t + ' ' + nf(p, 1) + ' %', onclick: () => abrir(o) }, (p >= 15 ? t + ' ' : '') + nf(p, 0) + ' %');
    const fG = fuenteDe(/Capitalización total/), fS = fuenteDe(/Stablecoins en circulación, serie/);
    const reglaCap = { Stablecoins: 'Stablecoins ancladas al dólar en circulación (DefiLlama) divididas entre el capital total del mercado (CoinGecko). Son dos fuentes distintas, así que el porcentaje es aproximado.', 'Todo lo demás': '100 menos las partes de bitcoin, ether y stablecoins.', 'Capital total del mercado': 'Suma de la capitalización de todos los activos que sigue CoinGecko.' };
    const oCap = (t, p, extra) => ({ t, sub: 'Lectura de CoinGecko del ' + fh(G.leidoEn), cifras: [['Parte del capital total', nf(p, 2) + ' %'], ['En dólares', mUsd(G.capTotalUsd * p / 100)], ['Capital total del mercado', mUsd(G.capTotalUsd)]].concat(extra || []), regla: reglaCap[t] || 'CoinGecko suma la capitalización de todos los activos que sigue y da el porcentaje de cada uno. ' + t + ' es ese porcentaje.', limite: 'Capitalización es precio por unidades en circulación: no es dinero que haya entrado. El histórico no es gratuito, así que el observatorio guarda su propia lectura, una al día.', fuentes: fG });
    const ySt = S.serie.map((x) => x[1]), xSt = S.serie.map((x) => x[0]); const cSt = (n) => (ySt.length > n ? ySt[ySt.length - 1] / ySt[ySt.length - 1 - n] - 1 : null);
    const oSt = (n) => ({ t: 'Stablecoins en circulación', sub: 'Serie diaria de DefiLlama hasta el ' + S.dia, cifras: [['El ' + fd(S.dia), mUsd(S.totalUsd)], [n + ' días antes', mUsd(ySt[ySt.length - 1 - n])], ['Cambio', pct(cSt(n), 2) + ' (' + mUsd(Math.abs(ySt[ySt.length - 1] - ySt[ySt.length - 1 - n])) + (cSt(n) >= 0 ? ' más' : ' menos') + ')']], serie: { x: xSt, y: ySt, fmt: (v) => mUsd(v), pie: 'Stablecoins ancladas al dólar en circulación, últimos ' + ySt.length + ' días.' }, regla: 'Suma de todas las stablecoins ancladas al dólar que sigue DefiLlama, en todas las cadenas. El cambio compara el último dato de la serie con el de ' + n + ' días antes.', limite: 'Que haya más stablecoins indica dólares que han entrado al sistema, pero no dice adónde van ni si se usan para comprar.', fuentes: fS });
    const k = (t, v, s, o, cls) => el('button', { class: 'ob-k', onclick: () => abrir(o) }, el('span', { class: 'k' }, t), el('span', { class: 'v ' + (cls || '') }, v), s ? el('span', { class: 's' }, s) : null);
    const filaRed = (k) => (r) => { const c = r[k], i = M.ultimo(c); const td = (n) => { const v = M.cambio(c, n); return el('td', { class: signo(v) }, pct(v)); }; return el('tr', { class: 'cl', onclick: () => fichaRed(r, k) }, el('td', null, r.nombre), el('td', null, mUsd(c[i] * 1e6)), td(7), td(30), td(90), td(365)); };
    const redesCon = (k) => D.redes.filas.filter((r) => r[k]).sort((a, b) => b[k][M.ultimo(b[k])] - a[k][M.ultimo(a[k])]);
    const sinRed = (k, que) => { const L = D.redes.filas.filter((r) => !r[k]); return L.length ? el('p', { class: 'ob-nota' }, 'DefiLlama no da serie de ' + que + ' para: ' + L.map((r) => r.nombre).join(', ') + '. No se rellena.') : null; };
    const CAB = ['Cadena', 'Último dato', '7 días', '30 días', '90 días', '1 año'];
    const cab = (a) => el('thead', null, el('tr', null, a.map((t) => el('th', null, t))));
    return el('section', { class: 'zp', id: 'capital' }, el('p', { class: 'kick' }, 'Pregunta 1'), el('h2', null, '¿Dónde está el capital?'),
      el('p', { class: 'ob-sub' }, 'De cada 100 dólares que valía el mercado en la lectura del ' + fh(G.leidoEn || D.leidoEn) + ', cuántos están en bitcoin, en ether, en stablecoins y en todo lo demás. Pulsa cualquier trozo o cifra para ver de dónde sale.'),
      el('div', { class: 'ob-barra' }, seg('ob-seg-btc', 'BTC', pB, oCap('Bitcoin', pB)), seg('ob-seg-eth', 'ETH', pE, oCap('Ether', pE)), seg('ob-seg-st', 'Stablecoins', pSt, oCap('Stablecoins', pSt, [['Stablecoins en circulación (DefiLlama)', mUsd(S.totalUsd)], ['Aviso', 'El total es de CoinGecko y las stablecoins, de DefiLlama: dos fuentes distintas.']])), seg('ob-seg-re', 'Resto', pR, oCap('Todo lo demás', pR))),
      el('div', { class: 'ob-ley' }, [['ob-seg-btc', 'Bitcoin', pB], ['ob-seg-eth', 'Ether', pE], ['ob-seg-st', 'Stablecoins', pSt], ['ob-seg-re', 'Todo lo demás', pR]].map(([cls, t, p]) => el('span', null, el('i', { class: cls }), t + ' ' + nf(p, 1) + ' %'))),
      el('div', { class: 'ob-kpis' }, k('Capital total', mUsd(G.capTotalUsd), (() => { const dia = String(G.leidoEn || D.leidoEn || '').slice(0, 10), ant = filasSerie().filter((x) => x.capTotalUsd > 0 && x.dia < dia).pop(); return ant ? pct(G.capTotalUsd / ant.capTotalUsd - 1, 2) + ' desde la lectura del ' + (ant.leidoEn ? fh(ant.leidoEn) : fd(ant.dia)) : ''; })(), oCap('Capital total del mercado', 100), ''), k('Stablecoins · 7 días', pct(cSt(7), 2), mUsd(S.totalUsd) + ' el ' + fd(S.dia), oSt(7), signo(cSt(7))), k('Stablecoins · 30 días', pct(cSt(30), 2), '', oSt(30), signo(cSt(30))), k('Stablecoins · 90 días', pct(cSt(90), 2), '', oSt(90), signo(cSt(90))), k('Stablecoins · 1 año', pct(cSt(365), 2), '', oSt(365), signo(cSt(365)))),
      el('h3', { class: 'ob-h3' }, 'Stablecoins por cadena'), cajaRedSt, plegada(el('table', { class: 'ob-t' }, cab(CAB), el('tbody', null, redesCon('st').map(filaRed('st'))))), sinRed('st', 'stablecoins'),
      el('h3', { class: 'ob-h3' }, 'Dinero depositado en aplicaciones, por cadena'), cajaRedTvl, plegada(el('table', { class: 'ob-t' }, cab(CAB), el('tbody', null, redesCon('tvl').map(filaRed('tvl'))))), sinRed('tvl', 'dinero depositado'),
      el('p', { class: 'ob-nota' }, 'Son las cadenas con más dinero depositado o más stablecoins. Pulsa una barra, o una fila de la tabla, para ver su serie de más de un año. Si una cadena tiene menos historia que el plazo, se dice «sin dato».'),
      bloqueSerie());
  }

  /* ---------- mapa de calor: por activo, por sector y por cadena ---------- */
  const cajaCalor = el('div'), cajaVista = el('div', { class: 'ob-per' }), cajaPer = el('div', { class: 'ob-per' }), notaCalor = el('p', { class: 'ob-nota' }); let vista = 'activos';
  const VISTAS = [['activos', 'Por activo'], ['sectores', 'Por sector'], ['cadenas', 'Por cadena']];
  const MIN_SECTOR = 3; // con menos activos con dato no se da cifra de sector
  const escala = () => PERIODOS.find((p) => p[0] === periodo)[2];
  const tPer = () => PERIODOS.find((p) => p[0] === periodo)[1];
  const nPer = () => (periodo === '24h' ? 1 : Number(periodo));
  const fondo = (r) => { if (r == null || !isFinite(r)) return 'var(--bg)'; const i = Math.min(1, Math.abs(r) / escala()); return 'color-mix(in srgb, var(' + (r >= 0 ? '--ok' : '--bad') + ') ' + Math.round(12 + 58 * i) + '%, var(--pan))'; };
  function fichaActivo(a) {
    const c = serieDe(a), x = diasDe(a); const v = vivo && vivo.get(a.par);
    abrir({ t: a.n + ' (' + a.s + ')', sub: 'Par ' + a.par + ' en Binance · puesto ' + a.rango + ' por capitalización (CoinGecko)', cifras: [['Precio ' + (v ? 'ahora' : 'al cierre del ' + DC()), precio(c[M.ultimo(c)])]].concat(PERIODOS.map(([k, t]) => [t, pct(rendPeriodo(a, k), 2)]), [['Volatilidad a 30 días', M.vol(a.c, 30) == null ? SD : nf(M.vol(a.c, 30), 1) + ' % anual'], ['Días con dato', nf(a.dias)]]), serie: { x, y: c, fmt: precio, pie: 'Cierres diarios en UTC' + (v ? ' y, al final, el precio de ahora.' : '.') }, regla: 'Rendimiento a n días = precio de ahora dividido entre el cierre de hace n días, menos 1. El de 24 horas es la ventana móvil de Binance. Si no hay lectura en vivo se usa el último cierre diario (' + DC() + ') y se avisa.', limite: 'Es el precio en una sola casa de cambio (Binance). Un rendimiento pasado no anticipa el siguiente.', fuentes: [{ t: 'Cierres y volumen diarios de ' + a.par + ' (Binance)', u: a.url }].concat(v ? [{ t: 'Precio de ahora y ventana de 24 horas (Binance)', u: urlVivo([a.par]) }] : []) });
  }
  // sectores: qué activos de la cesta pone CoinGecko en cada sector de la lista fija; la cifra del sector es la mediana de sus rendimientos
  const porSimbolo = () => new Map(D.activos.map((a) => [a.s, a]));
  function gruposSector() { const m = porSimbolo(); return (D.sectoresCesta || []).map((x) => ({ x, ms: (x.miembros || []).map((s) => m.get(s)).filter(Boolean) })); }
  const rendSector = (g, k) => M.grupo(g.ms.map((a) => rendPeriodo(a, k)), MIN_SECTOR);
  const ordenSector = (G, k) => G.map((g) => ({ g, r: rendSector(g, k) })).sort((a, b) => (b.r ? b.r.mediana : -9) - (a.r ? a.r.mediana : -9));
  function fichaSector(g, kp) {
    const kq = kp || periodo, tq = PERIODOS.find((p) => p[0] === kq)[1]; const x = g.x; const filas = g.ms.map((a) => [a, rendPeriodo(a, kq)]).sort((p, q) => (q[1] == null ? -9 : q[1]) - (p[1] == null ? -9 : p[1]));
    const cif = PERIODOS.map(([k, t]) => { const r = rendSector(g, k); return ['Sector, ' + t, r ? pct(r.mediana, 2) + ' · suben ' + r.suben + ' de ' + r.n : SD + (k === '24h' && !vivo ? ' (falta la lectura en vivo)' : ' (menos de ' + MIN_SECTOR + ' activos con dato)')]; });
    abrir({ t: x.nombre, sub: 'Sector «' + x.original + '» de CoinGecko · ' + (x.fallo ? 'la última lectura falló' : g.ms.length + (g.ms.length === 1 ? ' activo' : ' activos') + ' de la cesta'),
      cifras: x.fallo ? [['Lectura de CoinGecko', 'falló (' + x.fallo + '). No se muestra nada en su lugar.']] : cif.concat(filas.map(([a, r]) => [a.s + ' · ' + a.n + ', ' + tq, pct(r, 2)])),
      serie: x.fallo || !g.ms.length ? null : (() => { const n = kq === '24h' ? 30 : Number(kq); const eje = diasDe(g.ms[0]).slice(-(n + 1)); return { x: eje, y: M.caminoGrupo(g.ms.map(serieDe), n, MIN_SECTOR), fmt: (v) => pct(v, 1), pie: 'Camino del sector en ' + (kq === '24h' ? 'los últimos 30 días' : tq) + ': para cada día, la mediana de lo que lleva ganado o perdido cada activo desde el primer día.' }; })(),
      regla: 'CoinGecko dice qué activos pertenecen al sector. De ellos se toman los que están en la cesta y se calcula el rendimiento de cada uno con precios de Binance. La cifra del sector es la mediana (el valor central) de esos rendimientos. Con menos de ' + MIN_SECTOR + ' activos con dato no se da cifra.',
      limite: 'El sector es una etiqueta que pone CoinGecko, no un hecho, y un mismo activo puede estar en varios. Solo cuentan los activos de la cesta, no el sector entero. La mediana trata igual a un activo grande que a uno pequeño.',
      fuentes: [{ t: 'Activos del sector «' + x.original + '» (CoinGecko)', u: x.url }].concat(fuenteDe(/Cierres y volumen diarios de cada activo/)) });
  }
  // redes: dinero depositado (tvl) y stablecoins (st) de cada cadena, serie diaria de DefiLlama en millones de dólares
  const PR = [[1, '1 día'], [7, '7 días'], [30, '30 días'], [90, '90 días'], [365, 'un año']];
  function fichaRed(r, k) {
    const c = r[k], esT = k === 'tvl', i = M.ultimo(c); const usd = (v) => (v == null ? SD : mUsd(v * 1e6));
    abrir({ t: (esT ? 'Dinero depositado en ' : 'Stablecoins en ') + r.nombre, sub: 'DefiLlama · serie diaria, último dato del ' + fd(D.redes.dias[i]),
      cifras: [['Último dato', usd(c[i])]].concat(PR.map(([n, t]) => { const a = M.atras(c, n); return ['Hace ' + t, a ? usd(a.antes) + ' · cambio ' + pct(M.cambio(c, n), 2) : SD + ' (la serie no llega tan atrás o falta ese día)']; })),
      serie: { x: D.redes.dias, y: c.map((v) => (v == null ? null : v * 1e6)), fmt: mUsd, pie: (esT ? 'Dinero depositado en las aplicaciones de ' : 'Stablecoins ancladas al dólar emitidas en ') + r.nombre + ', día a día.' },
      regla: (esT ? 'Valor en dólares de lo depositado en las aplicaciones de esa cadena (lo que DefiLlama llama TVL). ' : 'Stablecoins ancladas al dólar emitidas en esa cadena. ') + 'El cambio a n días compara el último dato con el de n días antes.',
      limite: esT ? 'Sube y baja también con el precio de lo depositado, aunque nadie meta ni saque nada.' : 'Un traspaso entre cadenas baja una y sube otra sin que entre dinero nuevo.',
      fuentes: [{ t: (esT ? 'Dinero depositado en ' : 'Stablecoins en ') + r.nombre + ', serie diaria (DefiLlama)', u: esT ? r.urlTvl : r.urlSt }] });
  }
  function pintarCalor() {
    cajaVista.replaceChildren(...VISTAS.map(([k, t]) => el('button', { class: k === vista ? 'on' : '', onclick: () => { vista = k; pintarCalor(); } }, t)));
    cajaPer.replaceChildren(...PERIODOS.map(([k, t]) => el('button', { class: k === periodo ? 'on' : '', onclick: () => { periodo = k; pintarCalor(); } }, t)));
    const precioDe = periodo === '24h' && !vivo ? 'Sin lectura en vivo no hay cifra de 24 horas para los precios: elige otro periodo.' : vivo ? 'Precios: con el de ahora en Binance.' : 'Precios: con el cierre del ' + DC() + ', porque no se pudo leer el precio en vivo.';
    if (vista === 'activos') {
      cajaCalor.className = 'ob-calor';
      cajaCalor.replaceChildren(...D.activos.map((a) => { const r = rendPeriodo(a, periodo); return el('button', { class: 'ob-c', style: 'background:' + fondo(r), title: a.n, onclick: () => fichaActivo(a) }, el('span', { class: 's' }, a.s), el('span', { class: 'v' }, r == null ? SD : pct(r, 1))); }));
      const con = D.activos.map((a) => rendPeriodo(a, periodo)).filter((x) => x != null); const sub = con.filter((x) => x >= 0).length;
      notaCalor.textContent = (con.length ? sub + ' de ' + con.length + ' activos suben y ' + (con.length - sub) + ' bajan en este periodo. Ordenados por capitalización. ' : '') + precioDe;
    } else if (vista === 'sectores') {
      const O = ordenSector(gruposSector(), periodo);
      cajaCalor.className = 'ob-calor sec';
      cajaCalor.replaceChildren(...O.map(({ g, r }) => el('button', { class: 'ob-c', style: 'background:' + fondo(r && r.mediana), title: 'Sector «' + g.x.original + '» de CoinGecko', onclick: () => fichaSector(g) }, el('span', { class: 's' }, g.x.nombre), el('span', { class: 'v' }, r ? pct(r.mediana, 1) : SD), el('span', { class: 'n' }, g.x.fallo ? 'lectura fallida' : g.ms.length + (g.ms.length === 1 ? ' activo' : ' activos') + ' de la cesta'))));
      const con = O.filter((o) => o.r); const sub = con.filter((o) => o.r.mediana >= 0).length;
      notaCalor.textContent = (O.length ? (con.length ? sub + ' de ' + con.length + ' sectores suben y ' + (con.length - sub) + ' bajan en este periodo. ' : '') + 'La cifra de cada sector es la mediana del rendimiento de los activos de la cesta que CoinGecko pone en él; con menos de ' + MIN_SECTOR + ' no se da cifra. Un activo puede estar en varios sectores. ' : 'La última lectura no trae los sectores de la cesta. ') + precioDe;
    } else {
      const m = porSimbolo(), n = nPer();
      const celda = (v, abre, vacio) => el('td', Object.assign({ class: 'ob-cc' + (v == null ? ' vacia' : '') }, v == null ? {} : { style: 'background:' + fondo(v) }, abre ? { onclick: abre, title: 'Ver la serie y de dónde sale' } : {}), v == null ? (vacio || SD) : pct(v, 1));
      cajaCalor.className = 'ob-tw';
      cajaCalor.replaceChildren(el('table', { class: 'ob-t ob-tc' }, el('thead', null, el('tr', null, ['Cadena', 'Su moneda (precio)', 'Dinero depositado', 'Stablecoins'].map((t) => el('th', null, t)))), el('tbody', null, D.redes.filas.map((r) => { const a = r.token ? m.get(String(r.token).toUpperCase()) : null;
        return el('tr', null, el('td', null, r.nombre, a ? el('span', { class: 'n2' }, a.s) : null),
          celda(a ? rendPeriodo(a, periodo) : null, a ? () => fichaActivo(a) : null, a ? SD : r.token ? r.token + ' no está en la cesta' : 'sin moneda propia'),
          celda(r.tvl ? M.cambio(r.tvl, n) : null, r.tvl ? () => fichaRed(r, 'tvl') : null, r.tvl ? SD : 'sin serie'),
          celda(r.st ? M.cambio(r.st, n) : null, r.st ? () => fichaRed(r, 'st') : null, r.st ? SD : 'sin serie')); }))));
      notaCalor.textContent = 'Las cadenas con más dinero depositado o más stablecoins. «Su moneda» es el precio de la moneda propia de la cadena en Binance, solo si está en la cesta. El dinero depositado y las stablecoins son datos diarios de DefiLlama' + (periodo === '24h' ? ': en «24 horas» comparan el último dato con el del día anterior' : '') + '. Las tres columnas usan la misma escala de color. ' + precioDe;
    }
  }
  function calor() { return el('section', { class: 'zp', id: 'calor' }, el('p', { class: 'kick' }, 'Vista general'), el('h2', null, 'Mapa de calor'), el('p', { class: 'ob-sub' }, 'Cuánto ha subido o bajado cada activo, cada sector y cada cadena. Verde sube, rojo baja; cuanto más intenso, más movimiento. Pulsa cualquier casilla para ver su serie y de dónde sale.'), cajaVista, cajaPer, cajaCalor, notaCalor); }

  /* ---------- 2 · liquidez: foto diaria (la toma el programa diario) y lectura en vivo de UN libro cuando se pide ----------
     Una lectura profunda del libro cuenta 250 de los 6.000 puntos por minuto que Binance da a cada visitante: leer ocho al abrir la página
     agota el límite con un par de recargas y Binance bloquea al visitante unos minutos. Por eso la página NO lee libros al abrirse. */
  const cuerpoLiq = el('tbody'), notaLiq = el('p', { class: 'ob-nota' }), cajaLiq = el('div'), cajaSerieLiq = el('div'); let pausaLiq = 0, leyendoLibro = false;
  let liqCasa = 'binance', liqBanda = 1, liqRef = 'anterior'; const CASA = { binance: 'Binance', kraken: 'Kraken' };
  const filasLiq = () => ((D.liquidez && D.liquidez.filas) || []);
  // lo que se enseña de un activo en la casa de cambio y la banda elegidas; con «falta» si no hay foto
  function vistaLiq(x, casa, banda) {
    const o = casa === 'kraken' ? x.kraken : x; const base = { x, s: x.s, casa, banda, par: o && o.par, url: o && o.url };
    if (!o) return Object.assign(base, { falta: 'la última lectura no trae este libro' });
    if (o.noCotiza) return Object.assign(base, { falta: 'no cotiza contra el dólar en Kraken' });
    if (o.fallo || o.compras == null) return Object.assign(base, { falta: 'sin foto en la última lectura' + (o.fallo ? ' (' + o.fallo + ')' : '') });
    const b = banda === 2 ? o.b2 : o; if (!b || b.compras == null) return Object.assign(base, { falta: 'la última lectura no trae la banda del 2 %' });
    return Object.assign(base, { hora: o.hora, medio: o.medio, diferencialPct: o.diferencialPct, enVivo: !!o.enVivo, compras: b.compras, ventas: b.ventas, desequilibrio: b.desequilibrio, completo: b.completo });
  }
  const mm = (v, k) => (v.completo ? '' : '≥ ') + mUsd(v[k]);
  // negociado en 24 horas en Binance: de la lectura en vivo si la hay; si no, el del último día cerrado
  function vol24(s) { const a = D.activos.find((q) => q.s === s); if (!a) return null; const t = vivo && vivo.get(a.par); if (t && t.volumen > 0) return { v: t.volumen, txt: mUsd(t.volumen), nota: 'últimas 24 horas, leído ahora' }; const i = M.ultimo(a.v || []); return i >= 0 ? { v: a.v[i], txt: mUsd(a.v[i]), nota: 'día ' + fd(D.dias[i]) + ' completo' } : null; }
  // serie propia de un libro: una entrada por día guardado (o null si ese día no se guardó ese libro)
  const serieLibro = (s, casa) => filasSerie().map((f) => { const o = (casa === 'kraken' ? f.kraken || {} : f.libros || {})[s]; return o && o.compras != null ? o : null; });
  function fichaLibro(x) {
    const a = D.activos.find((q) => q.s === x.s); const otra = liqCasa === 'kraken' ? 'binance' : 'kraken'; const v = vistaLiq(x, liqCasa, 1); const dif = v.falta ? null : v.medio * v.diferencialPct / 100;
    const renglon = (casa, banda) => { const w = vistaLiq(x, casa, banda); return w.falta ? SD + ' (' + w.falta + ')' : mm(w, 'compras') + ' para comprar · ' + mm(w, 'ventas') + ' para vender · desequilibrio ' + sg(w.desequilibrio, 2); };
    const S = filasSerie(), sl = serieLibro(x.s, liqCasa), con = sl.filter(Boolean).length; const vo = vol24(x.s);
    abrir({ t: 'Libro de órdenes de ' + (a ? a.n : x.s), sub: v.falta ? CASA[liqCasa] + ': ' + v.falta : CASA[liqCasa] + ' · ' + v.par + ' · ' + (v.enVivo ? 'leído ahora, el ' : 'foto de la última lectura, el ') + fh(v.hora),
      cifras: [['Precio medio', v.falta ? SD : precio(v.medio)], ['Diferencial entre compra y venta', v.falta ? SD : nf(v.diferencialPct, 5) + ' % (' + nf(dif, dif >= 0.01 ? 2 : 6) + ' $)'],
        [CASA[liqCasa] + ', a menos de un 1 % del precio', renglon(liqCasa, 1)], [CASA[liqCasa] + ', a menos de un 2 %', renglon(liqCasa, 2)], [CASA[otra] + ', a menos de un 1 %', renglon(otra, 1)], [CASA[otra] + ', a menos de un 2 %', renglon(otra, 2)],
        ['Negociado en Binance', vo ? vo.txt + ' (' + vo.nota + ')' : SD],
        ['Serie propia', con ? con + (con === 1 ? ' día guardado' : ' días guardados') + ' de ' + CASA[liqCasa] + ', desde el ' + fd(S[sl.findIndex(Boolean)].dia) + (con < 2 ? '; el gráfico aparece con el segundo' : '') : 'todavía no hay ningún día guardado de este libro en ' + CASA[liqCasa]]],
      serie: con >= 2 ? { x: S.map((f) => f.dia), y: sl.map((o) => (o ? o.compras : null)), y2: sl.map((o) => (o ? o.ventas : null)), nombres: ['Esperando para comprar (a menos de un 1 %)', 'Esperando para vender (a menos de un 1 %)'], fmt: mUsd, pie: 'Serie propia: una foto al día del libro de ' + CASA[liqCasa] + '.' } : null,
      regla: 'Se suman, en dólares, las órdenes de compra entre el precio medio y un 1 % (o un 2 %) por debajo, y las de venta hasta ese mismo tanto por encima. Desequilibrio = (compras − ventas) / (compras + ventas): −1 es todo ventas y +1 todo compras. «≥» quiere decir que el libro leído no llega hasta esa distancia y la cifra es un mínimo.',
      limite: 'Es una foto de un instante en una casa de cambio. Las órdenes se pueden retirar antes de ejecutarse y hay liquidez que no aparece en el libro. Binance cotiza contra USDT y Kraken contra el dólar: no son exactamente el mismo mercado.',
      fuentes: [{ t: 'Libro de órdenes de ' + x.par + ' (Binance)', u: x.url }].concat(x.kraken && x.kraken.url ? [{ t: 'Libro de órdenes de ' + x.kraken.par + ' (Kraken)', u: x.kraken.url }] : []) });
  }
  async function leerUnLibro(x, boton) {
    const casa = liqCasa; const o = casa === 'kraken' ? x.kraken : x; if (!o || !o.url) return;
    if (Date.now() < pausaLiq) { notaLiq.textContent = 'Espera unos segundos entre lectura y lectura: las casas de cambio limitan las consultas por visitante.'; return; }
    pausaLiq = Date.now() + 15000; leyendoLibro = true; boton.disabled = true; boton.textContent = 'Leyendo…';
    try {
      const r = await fetch(o.url, { cache: 'no-cache', signal: AbortSignal.timeout(20000) }); if (r.status === 418 || r.status === 429) throw new Error(CASA[casa] + ' pide esperar (límite por visitante); no se reintenta solo'); if (!r.ok) throw new Error('HTTP ' + r.status);
      const j = await r.json(); let b = j; if (casa === 'kraken') { if (!j || (Array.isArray(j.error) && j.error.length) || !j.result) throw new Error('Kraken responde con error'); const k = Object.keys(j.result); b = k.length === 1 ? j.result[k[0]] : null; }
      const p = b && M.profundidad(b.bids, b.asks, 0.01), q = b && M.profundidad(b.bids, b.asks, 0.02); if (!p || !q) throw new Error('libro vacío');
      Object.assign(o, { hora: new Date().toISOString(), medio: p.medio, diferencialPct: p.diferencialPct, compras: p.compras, ventas: p.ventas, desequilibrio: p.desequilibrio, completo: p.completo, b2: { compras: q.compras, ventas: q.ventas, desequilibrio: q.desequilibrio, completo: q.completo }, enVivo: true, fallo: null });
      notaLiq.textContent = 'Leído ' + x.s + ' en ' + CASA[casa] + ' ahora mismo, el ' + fh(o.hora) + '.';
    } catch (e) { notaLiq.textContent = 'No se pudo leer ' + x.s + ' en ' + CASA[casa] + ' ahora: ' + e.message + '. Se mantiene la foto anterior.'; }
    leyendoLibro = false; pintarLiquidez(); pintarPreguntas();
  }
  // gráfico del conjunto (comprar a la izquierda, vender a la derecha, en dólares) y tabla de datos, para la casa y la banda elegidas
  function pintarLiquidez() {
    if (!filasLiq().length) { cajaLiq.replaceChildren(el('p', { class: 'ob-nota' }, 'La última lectura no trae la foto de los libros' + (D.liquidez && D.liquidez.fallo ? ' (' + D.liquidez.fallo + ')' : '') + '. No se muestra nada en su lugar.')); cuerpoLiq.replaceChildren(); return; }
    const V = filasLiq().map((x) => vistaLiq(x, liqCasa, liqBanda)); const ok = V.filter((v) => !v.falta); const banda = liqBanda + ' %';
    const mx = Math.max(1, ...ok.map((v) => Math.max(v.compras, v.ventas))); const w = (q) => (q / mx * 50).toFixed(2); const suma = (k) => ok.reduce((t, v) => t + v[k], 0);
    const frase = ok.length ? 'Entre los ' + ok.length + ' libros de ' + CASA[liqCasa] + ' hay ' + mUsd(suma('compras')) + ' esperando para comprar y ' + mUsd(suma('ventas')) + ' para vender a menos de un ' + banda + ' del precio. Hay más dinero comprador que vendedor en ' + ok.filter((v) => v.compras > v.ventas).length + ' de ' + ok.length + '.' : 'No hay ningún libro de ' + CASA[liqCasa] + ' con esa banda en la última lectura.';
    const marca = (v) => (v.enVivo ? 'ahora' : 'última foto');
    cajaLiq.replaceChildren(
      el('div', { class: 'ob-sels' }, selector([['binance', 'Binance'], ['kraken', 'Kraken']], liqCasa, (k) => { liqCasa = k; pintarLiquidez(); pintarSerieLiq(); }), selector([[1, 'A menos de un 1 % del precio'], [2, 'A menos de un 2 %']], liqBanda, (k) => { liqBanda = k; pintarLiquidez(); })),
      el('p', { class: 'ob-nota', style: 'margin:0 0 8px' }, frase),
      leyenda([['var(--ok)', 'Esperando para comprar, hasta un ' + banda + ' por debajo del precio'], ['var(--bad)', 'Esperando para vender, hasta un ' + banda + ' por encima']]),
      el('div', { class: 'ob-bars' }, V.map((v) => (v.falta ? el('button', { class: 'ob-br mar', title: v.s + ': ' + v.falta, onclick: () => fichaLibro(v.x) }, el('span', { class: 'et' }, v.s), el('span', { class: 'va sd', style: 'grid-column:2 / -1;text-align:left;white-space:normal' }, v.falta))
        : el('button', { class: 'ob-br mar', title: v.s + ': ' + mUsd(v.compras) + ' para comprar y ' + mUsd(v.ventas) + ' para vender. Pulsa para ver sus datos.', onclick: () => fichaLibro(v.x) }, el('span', { class: 'et' }, v.s, el('span', { class: 'n2' }, marca(v))), el('span', { class: 'va' }, mm(v, 'compras')),
          el('span', { class: 'pista' }, el('i', { class: 'eje', style: 'left:50%' }), el('i', { class: 'b izq', style: 'left:' + (50 - Number(w(v.compras))).toFixed(2) + '%;width:' + w(v.compras) + '%' }), el('i', { class: 'b der', style: 'left:50%;width:' + w(v.ventas) + '%' })), el('span', { class: 'va izda' }, mm(v, 'ventas')))))),
      el('p', { class: 'ob-nota' }, 'Dinero esperando en el libro de órdenes de ' + CASA[liqCasa] + ' a menos de un ' + banda + ' del precio. «≥» quiere decir que el libro leído no llega hasta ahí y la cifra es un mínimo. Pulsa una fila para ver sus datos y compararla con la otra casa de cambio. Para releer un libro en el momento, abre la tabla de datos y pulsa «Leer ahora».'));
    cuerpoLiq.replaceChildren(...V.map((v) => { const o = liqCasa === 'kraken' ? v.x.kraken : v.x; const vo = vol24(v.s);
      const b = o && o.url ? el('button', { class: 'btn mini', title: 'Leer ahora este libro en ' + CASA[liqCasa] }, 'Leer ahora') : null; if (b) b.onclick = (e) => { e.stopPropagation(); leerUnLibro(v.x, b); };
      if (v.falta) return el('tr', null, el('td', null, v.s), el('td', { colspan: 6, style: 'text-align:left;white-space:normal' }, v.falta), el('td', null, b));
      const c = v.compras / (v.compras + v.ventas) * 100;
      return el('tr', { class: 'cl', onclick: () => fichaLibro(v.x) }, el('td', null, v.s, el('span', { class: 'n2' }, marca(v))), el('td', null, nf(v.diferencialPct, 5) + ' %'), el('td', null, mm(v, 'compras')), el('td', null, mm(v, 'ventas')), el('td', null, el('span', { class: 'ob-deseq', title: nf(c, 0) + ' % compras' }, el('i', { class: 'c', style: 'width:' + c.toFixed(1) + '%' }), el('i', { class: 'v', style: 'width:' + (100 - c).toFixed(1) + '%' }))), el('td', { class: signo(v.desequilibrio) }, sg(v.desequilibrio, 2)), el('td', { title: vo ? vo.nota : '' }, vo ? vo.txt : SD), el('td', null, b)); }));
  }
  // serie propia: cuánto ha cambiado el dinero que espera en cada libro frente a una lectura anterior
  function pintarSerieLiq() {
    const S = filasSerie(), n = S.length;
    if (!n) { cajaSerieLiq.replaceChildren(el('p', { class: 'ob-nota' }, 'Todavía no hay ninguna foto guardada. No se muestra nada en su lugar.')); return; }
    if (n < 2) { cajaSerieLiq.replaceChildren(el('p', { class: 'ob-nota' }, 'Hay un solo día guardado (el ' + fd(S[0].dia) + '). Con la próxima foto diaria aparecerá aquí la primera comparación: en qué libros hay más dinero esperando que el día anterior y en cuáles menos. La foto se guarda sola, una al día.')); return; }
    if (n < 3) liqRef = 'anterior'; const paso = liqRef === 'primera' ? n - 1 : 1; const ref = S[n - 1 - paso], ult = S[n - 1];
    const filas = filasLiq().map((x) => { const sl = serieLibro(x.s, liqCasa).map((o) => (o ? o.compras + o.ventas : null)); const hoy = sl[n - 1], antes = sl[n - 1 - paso]; const c = hoy != null && antes > 0 ? hoy / antes - 1 : null;
      return { t: x.s, sub: c == null ? '' : mUsd(antes) + ' → ' + mUsd(hoy), v: c == null ? null : c * 100, txt: c == null ? 'sin dato' : pct(c, 1), abre: () => fichaLibro(x) }; });
    cajaSerieLiq.replaceChildren(
      n > 2 ? selector([['anterior', 'Frente a la foto anterior'], ['primera', 'Frente a la primera (' + fd(S[0].dia) + ')']], liqRef, (k) => { liqRef = k; pintarSerieLiq(); }) : null,
      barras(filas, 'Dinero esperando para comprar y para vender a menos de un 1 % del precio en ' + CASA[liqCasa] + ', sumado: foto del ' + fd(ult.dia) + ' frente a la del ' + fd(ref.dia) + '. Llevamos ' + n + ' días guardados. Cada foto es un instante y un libro cambia mucho de un momento a otro: la subida o bajada de un día dice poco; importa la tendencia de varios.'));
  }
  function fraseLiquidez() { const b = filasLiq()[0]; return b && b.compras != null ? (b.enVivo ? 'Ahora mismo hay ' : 'En la última foto había ') + mUsd(b.compras) + ' esperando para comprar bitcoin a menos de un 1 % del precio y ' + mUsd(b.ventas) + ' para venderlo.' : 'La última lectura no trae la foto de los libros.'; }
  function liquidez() {
    pintarLiquidez(); pintarSerieLiq(); const h = filasLiq().find((x) => x.hora); if (h) notaLiq.textContent = 'Foto de la última lectura, tomada el ' + fh(h.hora) + '.';
    return el('section', { class: 'zp', id: 'liquidez' }, el('p', { class: 'kick' }, 'Pregunta 2'), el('h2', null, '¿Dónde aumenta la liquidez?'), el('p', { class: 'ob-sub' }, 'Cuánto dinero hay esperando para comprar y para vender cerca del precio, en Binance y en Kraken, para los ocho mayores activos de la cesta. La otra mitad de la respuesta está arriba: las stablecoins que entran o salen de cada cadena.'),
      cajaLiq, plegada(el('table', { class: 'ob-t' }, el('thead', null, el('tr', null, ['Activo', 'Diferencial', 'Para comprar', 'Para vender', 'Reparto', 'Desequilibrio', 'Negociado 24 h (Binance)', ''].map((t) => el('th', null, t)))), cuerpoLiq)), notaLiq,
      el('h3', { class: 'ob-h3' }, 'Serie propia: ¿hay más o menos dinero esperando que antes?'), cajaSerieLiq,
      el('p', { class: 'ob-nota' }, 'La foto la toma el programa de lectura (cada 6 horas), no tu navegador: las casas de cambio limitan las lecturas profundas por visitante. «Leer ahora» lee un solo libro en el momento. Binance cotiza contra USDT y Kraken contra el dólar. No existe histórico gratuito de la profundidad: por eso el observatorio guarda su propia foto, una al día. Para saber cuánto recibirías por una venta concreta: ', el('a', { href: 'herramientas.html#liquidez-venta' }, '¿Cuánto recibiría si vendo?'), '.'));
  }

  /* ---------- 3 · sectores ---------- */
  const RUIDO = /portfolio|ecosystem|holdings|index|alleged|made in|ftx|fund\b|\bnative\b|launchpad/i;   // carteras de fondos, ecosistemas de una cadena («Base Native») y listas de una plataforma («CoinList Launchpad»)
  const sectoresUtiles = () => (D.sectores || []).filter((s) => !RUIDO.test(s.nombre)).slice(0, 20);
  const cuerpoSecCesta = el('tbody');
  function pintarTablaSectores() {
    pintarGraficoSectores();
    const O = ordenSector(gruposSector(), '30');
    cuerpoSecCesta.replaceChildren(...O.map(({ g }) => el('tr', { class: 'cl', onclick: () => fichaSector(g) }, el('td', null, g.x.nombre), g.x.fallo ? el('td', { colspan: 6, style: 'text-align:left' }, 'La última lectura de CoinGecko falló para este sector; sin dato') : [el('td', null, String(g.ms.length))].concat(PERIODOS.map(([k]) => { const r = rendSector(g, k); return el('td', { class: signo(r && r.mediana) }, r ? pct(r.mediana, 1) : SD); })))));
  }
  function fraseSectores(L, sb) {
    const O = ordenSector(gruposSector(), '30').filter((o) => o.r); const out = [];
    if (O.length) { const s30 = O.filter((o) => o.r.mediana >= 0).length; out.push('En 30 días suben ', el('b', null, String(s30)), ' de los ', String(O.length), ' sectores de la cesta con cifra. El que mejor va: ', O[0].g.x.nombre, ' (', pct(O[0].r.mediana, 1), '); el que peor: ', O[O.length - 1].g.x.nombre, ' (', pct(O[O.length - 1].r.mediana, 1), '). '); }
    if (L.length) out.push('En las 24 horas anteriores a la lectura del ' + fh(D.leidoEn) + ', según CoinGecko, suben ', el('b', null, String(sb)), ' de sus ', String(L.length), ' mayores sectores.');
    return out.length ? out : 'La lectura de sectores no llegó en la última actualización.';
  }
  function sectores() {
    const L = sectoresUtiles(); const fu = fuenteDe(/Sectores:/);
    pintarTablaSectores(); const hay = (D.sectoresCesta || []).length > 0;
    const fichaCG = (s) => abrir({ t: s.nombre, sub: 'Sector según CoinGecko · lectura del ' + fh(D.leidoEn), cifras: [['Capitalización', mUsd(s.capUsd)], ['Cambio en 24 horas', pct(s.cambio24hPct / 100, 2)], ['Negociado en 24 horas', mUsd(s.volumen24hUsd)], ['Negociado / capitalización', nf(s.volumen24hUsd / s.capUsd * 100, 2) + ' %']], regla: 'Las cifras son las que publica CoinGecko para cada categoría. «Negociado / capital» divide el volumen de 24 horas entre la capitalización: cuánto se mueve el sector en relación con su tamaño.', limite: 'El sector es una etiqueta que pone CoinGecko, no un hecho. Las categorías se solapan (bitcoin está en varias). Estas cifras de CoinGecko solo existen a 24 horas; para plazos más largos está la tabla de sectores de la cesta.', fuentes: fu });
    const mx = Math.max(...L.map((s) => Math.abs(s.cambio24hPct)), 1);
    const graficoCG = !L.length ? null : barras(L.slice().sort((a, b) => b.cambio24hPct - a.cambio24hPct).map((x) => ({ t: x.nombre, sub: mUsd(x.capUsd), v: x.cambio24hPct / 100, txt: pct(x.cambio24hPct / 100, 2), abre: () => fichaCG(x) })), 'Cuánto había cambiado en 24 horas la capitalización de cada sector, según CoinGecko, en la lectura del ' + fh(D.leidoEn) + '. Del que más sube al que más baja; junto al nombre, su capitalización. Pulsa una barra para ver sus datos.');
    return el('section', { class: 'zp', id: 'sectores' }, el('p', { class: 'kick' }, 'Pregunta 3'), el('h2', null, '¿Qué sectores ganan actividad?'), el('p', { class: 'ob-sub' }, 'Dos miradas. Primero, los sectores que se siguen en la cesta, a varios plazos: la cifra es la mediana del rendimiento de sus activos. Después, los veinte mayores sectores según CoinGecko, con lo que ha cambiado su capitalización y lo que se ha negociado en 24 horas. Un mismo activo puede estar en varios sectores.'),
      el('h3', { class: 'ob-h3' }, 'Sectores de la cesta, por plazo'),
      hay ? [cajaSecCesta, plegada(el('table', { class: 'ob-t' }, el('thead', null, el('tr', null, ['Sector', 'Activos'].concat(PERIODOS.map((p) => p[1])).map((t) => el('th', null, t)))), cuerpoSecCesta)), el('p', { class: 'ob-nota' }, 'Lista fija de ' + D.sectoresCesta.length + ' sectores; con menos de ' + MIN_SECTOR + ' activos de la cesta con dato no se da cifra. La tabla trae todos los plazos a la vez, ordenada por el rendimiento a 30 días.')] : el('p', { class: 'ob-nota' }, 'La última lectura no trae los sectores de la cesta. No se muestra nada en su lugar.'),
      el('h3', { class: 'ob-h3' }, 'Los veinte mayores sectores según CoinGecko, en 24 horas'),
      graficoCG,
      !L.length ? el('p', { class: 'ob-nota' }, 'La lectura de sectores de CoinGecko no llegó en la última actualización' + (D.sectoresFallo ? ' (' + D.sectoresFallo + ')' : '') + '. No se muestra nada en su lugar.') : plegada(el('table', { class: 'ob-t' }, el('thead', null, el('tr', null, ['Sector (CoinGecko)', 'Capitalización', 'Cambio 24 h', '', 'Negociado 24 h', 'Negociado / capital'].map((t) => el('th', null, t)))), el('tbody', null, L.map((s) => { const w = Math.abs(s.cambio24hPct) / mx * 100; return el('tr', { class: 'cl', onclick: () => fichaCG(s) }, el('td', null, s.nombre), el('td', null, mUsd(s.capUsd)), el('td', { class: signo(s.cambio24hPct) }, pct(s.cambio24hPct / 100, 2)), el('td', null, el('span', { class: 'ob-deseq', style: 'width:90px' }, el('i', { class: s.cambio24hPct >= 0 ? 'c' : 'v', style: 'width:' + w.toFixed(0) + '%' }))), el('td', null, mUsd(s.volumen24hUsd)), el('td', null, nf(s.volumen24hUsd / s.capUsd * 100, 2) + ' %')); })))),
      !L.length ? null : el('p', { class: 'ob-nota' }, 'Lectura del ' + fh(D.leidoEn) + ', que se repite cada 6 horas (CoinGecko limita las consultas por visitante, así que esto no se lee desde tu navegador). Se han quitado, por palabras de su nombre, las categorías que son carteras de fondos, ecosistemas de una cadena o listas de una plataforma; el filtro puede dejar pasar alguna. Un salto muy grande de un sector en 24 horas puede deberse a que CoinGecko ha cambiado qué activos lo forman, no al mercado.'));
  }

  /* ---------- volatilidad y estado del mercado ---------- */
  const ESTADOS = ['extremo', 'agitado', 'normal', 'calma']; const NOMBRE_ESTADO = { calma: 'En calma', normal: 'Normal', agitado: 'Agitado', extremo: 'En extremo' };
  const REGLA_VOL = 'Volatilidad: desviación típica de los rendimientos diarios de los últimos 7, 30 o 90 días, multiplicada por la raíz de 365 para expresarla en un año. El percentil dice qué parte de los días de su propia historia tuvo una volatilidad a 30 días igual o menor que la del último día cerrado. Estados: calma (menos de 25), normal (25 a 75), agitado (75 a 95), extremo (95 o más).';
  const LIMITE_VOL = 'La volatilidad mide cuánto se mueve, no hacia dónde. La pasada no predice la futura. Con menos de dos años de historia el percentil es menos fiable.';
  const va = (v, d = 1) => (v == null ? SD : nf(v, d) + ' % anual'); const v0 = (v) => (v == null ? SD : nf(v, 0) + ' %');
  const puntos = (d) => (d == null ? SD : (Number(Math.abs(d).toFixed(1)) === 0 ? '' : d >= 0 ? '+' : '−') + nf(Math.abs(d), 1));
  let FV = null; // una fila por activo; se calcula una vez porque usa cierres hasta el último día cerrado
  function filasVol() { if (!FV) FV = D.activos.map((a) => { const sv = M.serieVol(a.c, 30); const p = M.percentil(sv); return { a, v7: M.vol(a.c, 7), v30: M.vol(a.c, 30), v90: M.vol(a.c, 90), p, e: M.estadoVol(p), sv, m1: M.maximo(a.c, 365), m2: M.maximo(a.c, D.dias.length) }; }).sort((x, y) => (y.p == null ? -1 : y.p) - (x.p == null ? -1 : x.p)); return FV; }
  const txtMax = (m) => (m ? precio(m.valor) + ', el ' + fd(D.dias[m.i]) + (m.hace === 0 ? ' (es su último cierre)' : m.hace === 1 ? ' (un día antes de su último cierre)' : ' (' + nf(m.hace) + ' días antes de su último cierre)') : SD);
  function fichaVol(f) {
    abrir({ t: 'Volatilidad de ' + f.a.n + ' (' + f.a.s + ')', sub: 'Con cierres diarios de Binance hasta el ' + DC() + '',
      cifras: [['Volatilidad a 7 días', va(f.v7)], ['Volatilidad a 30 días', va(f.v30)], ['Volatilidad a 90 días', va(f.v90)], ['Percentil en su propia historia (30 días)', f.p == null ? SD + ' (hacen falta 60 valores)' : nf(f.p, 0) + ' de 100'], ['Estado', f.e || SD],
        ['Máximo de un año', txtMax(f.m1)], ['Caída desde ese máximo', f.m1 ? pct(f.m1.caida, 1) : SD], ['Máximo de toda su serie (' + nf(f.a.dias) + ' días)', txtMax(f.m2)], ['Caída desde ese máximo', f.m2 ? pct(f.m2.caida, 1) : SD]],
      serie: { x: D.dias, y: f.sv, fmt: (v) => nf(v, 0) + ' %', pie: 'Volatilidad a 30 días, día a día, en toda la historia disponible (' + nf(f.a.dias) + ' días).' },
      regla: REGLA_VOL + ' La caída desde el máximo es el último cierre dividido entre el cierre más alto del periodo, menos uno.', limite: LIMITE_VOL, fuentes: [{ t: 'Cierres diarios de ' + f.a.par + ' (Binance)', u: f.a.url }] });
  }
  function fichaCestaVol() {
    const F = filasVol(); const lista = (e) => { const L = F.filter((f) => f.e === e).map((f) => f.a.s); return L.length + (L.length ? ': ' + L.slice(0, 14).join(', ') + (L.length > 14 ? ' y ' + (L.length - 14) + ' más' : '') : ''); };
    abrir({ t: 'Estado de la cesta', sub: D.activos.length + ' activos, con cierres diarios de Binance hasta el ' + DC() + '',
      cifras: ESTADOS.map((e) => [NOMBRE_ESTADO[e], lista(e)]).concat([['Sin historia suficiente', String(F.filter((f) => !f.e).length)], ['Volatilidad a 30 días, mediana de la cesta', va(M.mediana(F.map((f) => f.v30)))], ['Volatilidad a 90 días, mediana de la cesta', va(M.mediana(F.map((f) => f.v90)))]]),
      regla: REGLA_VOL + ' Cada activo se compara solo consigo mismo: «agitado» quiere decir agitado para lo que ese activo acostumbra.', limite: LIMITE_VOL + ' La cesta son los mayores del día de la lectura (' + fd(String(D.leidoEn).slice(0, 10)) + ').', fuentes: fuenteDe(/Cierres y volumen diarios/) });
  }

  /* volatilidad esperada (Deribit) frente a la realizada, para bitcoin y ether */
  let espViva = null, espError = null; const MONEDA = { BTC: 'bitcoin', ETH: 'ether' };
  const filasEsp = () => ((D.esperada && D.esperada.filas) || []).map((x) => ({ x, a: D.activos.find((a) => a.s === x.s) })).filter((q) => q.a);
  function datosEsp(q) {
    const { x, a } = q; const viva = espViva && espViva.get(x.s); const u = x.v ? M.ultimo(x.v) : -1; const ayer = u >= 0 ? x.v[u] : null; const ahora = viva ? viva.v : ayer;
    const sv = M.serieVol(a.c, 30); const real = M.vol(a.c, 30);
    return { x, a, viva, ayer, diaAyer: u >= 0 ? D.dias[u] : null, ahora, real, dif: ahora != null && real != null ? ahora - real : null, p: x.v ? M.percentil(x.v) : null, e: x.v ? M.esperadaFrenteAReal(x.v, sv, 30) : null, sv };
  }
  function fichaEsp(d) {
    const e = d.e; const n = MONEDA[d.x.s] || d.x.s;
    abrir({ t: 'Volatilidad esperada y realizada de ' + n, sub: 'La esperada sale de las opciones de Deribit; la realizada, de los cierres de Binance hasta el ' + DC() + '. Las dos en % anual.' + conservada(d.x),
      cifras: [[d.viva ? 'Esperada ahora' : 'Esperada al cierre del ' + (d.diaAyer ? fd(d.diaAyer) : DC()), va(d.ahora) + (d.viva ? ' (leída de Deribit el ' + fh(d.viva.hora) + ')' : d.diaAyer ? ' (cierre del ' + fd(d.diaAyer) + '; la lectura en vivo no llegó' + (espError ? ': ' + espError : '') + ')' : '')],
        ['Realizada en los últimos 30 días', va(d.real)],
        ['Diferencia', d.dif == null ? SD : puntos(d.dif) + ' puntos: el mercado espera ' + (d.dif >= 0 ? 'más' : 'menos') + ' movimiento del que ha habido'],
        ['Percentil de la esperada en su propia historia', d.p == null ? SD : nf(d.p, 0) + ' de 100 (cierre del ' + (d.diaAyer ? fd(d.diaAyer) : DC()) + ', entre ' + nf(d.x.dias) + ' días)'],
        ['Hace 30 días se esperaba', e ? va(e.ultimo.esperada) + ' (cierre del ' + fd(D.dias[e.ultimo.i - 30]) + ')' : SD],
        ['Lo que pasó en esos 30 días', e ? va(e.ultimo.ocurrida) : SD],
        ['Días en que se esperó más de lo que luego pasó', e ? nf(e.mas) + ' de ' + nf(e.n) + ' (' + nf(e.mas / e.n * 100, 0) + ' %)' : SD],
        ['Diferencia mediana entre lo esperado y lo ocurrido', e ? puntos(e.medianaDif) + ' puntos' : SD]],
      serie: d.x.v ? { x: D.dias, y: d.x.v, y2: d.sv, nombres: ['Esperada para los 30 días siguientes (Deribit)', 'Realizada en los 30 días anteriores (Binance)'], fmt: (v) => nf(v, 0) + ' %', pie: 'Las dos series, día a día, con cierres hasta el ' + DC() + '.' } : null,
      regla: 'La esperada es el índice de volatilidad de Deribit (DVOL): se calcula con los precios de las opciones de ' + n + ' y dice, en % anual, cuánto movimiento descuenta ese mercado para los 30 días siguientes. La realizada es la desviación típica de los 30 últimos rendimientos diarios en Binance, por la raíz de 365. Para comparar lo esperado con lo ocurrido se empareja la esperada de un día con la realizada 30 días después.',
      limite: 'La esperada no es una previsión de esta web ni dice hacia dónde irá el precio: es lo que cuesta asegurarse en un solo mercado de opciones. Que lo esperado suela quedar por encima de lo ocurrido es habitual: quien vende ese seguro cobra por el riesgo. Los periodos de 30 días se pisan unos con otros, así que los días no son casos independientes.',
      fuentes: [{ t: 'Índice de volatilidad diario de ' + d.x.s + ' (Deribit)' + (d.x.heredado ? ', de la lectura del ' + fh(d.x.leidaEn) : ''), u: d.x.url }].concat(d.viva ? [{ t: d.viva.reserva ? 'Lectura en vivo (Deribit, valor del índice en ese momento; la serie diaria no respondió: ' + d.viva.reserva + ')' : 'Lectura en vivo (Deribit)', u: d.viva.u }] : [], [{ t: 'Cierres diarios de ' + d.a.par + ' (Binance)', u: d.a.url }]) });
  }
  // si la lectura de cada 6 horas no pudo leer la serie diaria de Deribit, conserva la de la lectura anterior buena (con su fecha): se dice
  const conservada = (x) => (x && x.heredado ? ' La serie diaria de la esperada es la de la lectura del ' + fh(x.leidaEn) + ': en la última lectura Deribit no respondió (' + String(x.fallo || 'sin dato').replace(/^https?:\/\/\S+: /, '') + ').' : '');
  const urlEsp = (s) => 'https://www.deribit.com/api/v2/public/get_volatility_index_data?currency=' + s + '&start_timestamp=' + (Date.now() - 2 * 86400000) + '&end_timestamp=' + Date.now() + '&resolution=1D';
  // Plan B: Deribit apaga a ratos esa lectura (responde «method_switched_off_by_admin», visto el 29 y el 30-dic). Entonces se lee el MISMO índice,
  // su valor de ahora, por otra puerta de Deribit (get_index_price, índices btcdvol_usdc y ethdvol_usdc). Si las dos fallan, se dice y no se pone nada.
  const urlEspB = (s) => 'https://www.deribit.com/api/v2/public/get_index_price?index_name=' + s.toLowerCase() + 'dvol_usdc';
  const traerD = (u) => fetch(u, { cache: 'no-cache', signal: AbortSignal.timeout(15000) }).then(async (r) => { let j = null; try { j = await r.json(); } catch (e) { /* sin cuerpo */ } if (!r.ok || !j || j.error) throw new Error('HTTP ' + r.status + (j && j.error && j.error.message ? ', ' + j.error.message : '')); return j; });
  const esDvol = (c) => c > 0 && c < 1000;
  async function unaEsperada(s) {
    const u = urlEsp(s);
    try { const j = await traerD(u); const d = j.result && j.result.data; const k = Array.isArray(d) && d.length ? d[d.length - 1] : null; const c = k ? Number(k[4]) : NaN; if (!esDvol(c)) throw new Error('respuesta sin dato'); if (Date.now() - k[0] > 86400000) throw new Error('la respuesta no trae el día en curso'); return { v: c, u, hora: new Date().toISOString() }; }
    catch (e1) {
      const uB = urlEspB(s);
      try { const j = await traerD(uB); const c = j.result ? Number(j.result.index_price) : NaN; if (!esDvol(c)) throw new Error('respuesta sin dato'); return { v: c, u: uB, hora: new Date().toISOString(), reserva: e1.message }; }
      catch (e2) { throw new Error(e1.message + '; la lectura de reserva tampoco llegó: ' + e2.message); }
    }
  }
  async function leerEsperada() {
    const Q = filasEsp(); if (!Q.length) return; const m = new Map();
    try { for (const q of Q) m.set(q.x.s, await unaEsperada(q.x.s)); espViva = m; espError = null; } catch (e) { espViva = null; espError = e.message; }
    pintarVol();
  }
  const cajaVolK = el('div', { class: 'ob-kpis' }), cajaEsp = el('div');
  function pintarVol() {
    const F = filasVol(); const kV = (t, v, s, alPulsar) => el('button', { class: 'ob-k', onclick: alPulsar }, el('span', { class: 'k' }, t), el('span', { class: 'v' }, v), s ? el('span', { class: 's' }, s) : null);
    const agit = F.filter((f) => f.e === 'agitado' || f.e === 'extremo').length; const E = filasEsp().map(datosEsp);
    cajaVolK.replaceChildren(
      ...['BTC', 'ETH'].map((s) => F.find((f) => f.a.s === s)).filter(Boolean).map((f) => kV(f.a.n, f.e ? NOMBRE_ESTADO[f.e] : SD, v0(f.v30) + ' anual a 30 días' + (f.p == null ? '' : ' · percentil ' + nf(f.p, 0)), () => fichaVol(f))),
      kV('Activos agitados o en extremo', agit + ' de ' + F.length, 'mediana de la cesta: ' + v0(M.mediana(F.map((f) => f.v30))) + ' anual a 30 días', fichaCestaVol),
      ...E.filter((d) => d.ahora != null).map((d) => kV('Esperada de ' + (MONEDA[d.x.s] || d.x.s) + (d.viva ? ', ahora' : ', cierre del ' + fd(d.diaAyer)), va(d.ahora), d.dif == null ? '' : puntos(d.dif) + ' puntos frente a la realizada', () => fichaEsp(d))));
    const vivas = E.filter((d) => d.viva); const hora = vivas.length ? vivas[0].viva.hora : null;
    if (!E.length) { cajaEsp.replaceChildren(el('p', { class: 'ob-nota' }, 'La última lectura no trae la volatilidad esperada de Deribit. No se muestra nada en su lugar.')); return; }
    const fila = (d) => (d.ahora == null ? el('tr', null, el('td', null, d.x.s, el('span', { class: 'n2' }, d.a.n)), el('td', { colspan: '6', style: 'text-align:left;white-space:normal' }, 'La lectura de Deribit no llegó (' + (d.x.fallo || 'sin dato') + '). No se muestra nada en su lugar.'))
      : el('tr', { class: 'cl', onclick: () => fichaEsp(d) }, el('td', null, d.x.s, el('span', { class: 'n2' }, d.a.n)), el('td', null, nf(d.ahora, 1) + ' %' + (d.viva ? '' : ' (cierre del ' + fd(d.diaAyer) + ')')), el('td', null, d.real == null ? SD : nf(d.real, 1) + ' %'), el('td', null, puntos(d.dif)), el('td', null, d.p == null ? SD : nf(d.p, 0)), el('td', null, d.e ? nf(d.e.ultimo.esperada, 1) + ' %' : SD), el('td', null, d.e ? nf(d.e.ultimo.ocurrida, 1) + ' %' : SD)));
    const b = E.find((d) => d.e);
    cajaEsp.replaceChildren(
      el('div', { class: 'ob-tw' }, el('table', { class: 'ob-t' }, el('thead', null, el('tr', null, ['Moneda', 'Esperada', 'Realizada 30 d', 'Diferencia (puntos)', 'Percentil de la esperada', 'Hace 30 días se esperaba', 'Lo que pasó'].map((t) => el('th', null, t)))), el('tbody', null, E.map(fila)))),
      el('p', { class: 'ob-nota' }, 'Esperada: lo que descuentan las opciones para los 30 días siguientes (índice de volatilidad de Deribit), ' + (hora ? 'leída de Deribit el ' + fh(hora) + ' y releída cada cinco minutos' : 'al último cierre diario de Deribit; la lectura en vivo no llegó' + (espError ? ' (' + espError + ')' : '')) + '. Realizada: lo que se ha movido de verdad en los últimos 30 días, con cierres de Binance hasta el ' + DC() + '. Las dos en % anual.' + E.map((d) => conservada(d.x).replace('La serie diaria de la esperada', 'La serie diaria de la esperada de ' + (MONEDA[d.x.s] || d.x.s))).join('') + (b ? ' En ' + nf(b.e.mas / b.e.n * 100, 0) + ' de cada 100 días de esta serie, el mercado esperó para ' + (MONEDA[b.x.s] || b.x.s) + ' más movimiento del que luego hubo.' : '') + ' Pulsa una fila para ver las dos series.'));
  }
  function volatilidad() {
    const F = filasVol(); const cuenta = {}; for (const f of F) if (f.e) cuenta[f.e] = (cuenta[f.e] || 0) + 1; pintarVol();
    const fila = (f) => el('tr', { class: 'cl', onclick: () => fichaVol(f) }, el('td', null, f.a.s, el('span', { class: 'n2' }, f.a.n)), el('td', null, v0(f.v7)), el('td', null, v0(f.v30)), el('td', null, v0(f.v90)), el('td', null, f.p == null ? SD : nf(f.p, 0)), el('td', null, f.e ? el('span', { class: 'ob-chip ' + f.e }, f.e) : SD), el('td', { class: signo(f.m1 && f.m1.caida) }, f.m1 ? pct(f.m1.caida, 0) : SD), el('td', { class: signo(f.m2 && f.m2.caida) }, f.m2 ? pct(f.m2.caida, 0) : SD));
    return el('section', { class: 'zp', id: 'volatilidad' }, el('p', { class: 'kick' }, 'Contexto'), el('h2', null, 'Volatilidad: ¿está el mercado tranquilo o agitado?'), el('p', { class: 'ob-sub' }, 'Cuánto se mueve cada activo comparado con su propia historia, y cuánto movimiento espera el mercado para bitcoin y ether. Con cierres hasta el ' + DC() + ': ' + ESTADOS.map((e) => (cuenta[e] || 0) + ' en ' + e).join(', ') + '.'),
      cajaVolK,
      el('h3', { class: 'ob-h3' }, 'Bitcoin y ether: lo que el mercado espera frente a lo que ha pasado'), cajaEsp,
      el('h3', { class: 'ob-h3' }, 'Activo por activo'),
      el('div', { class: 'ob-tw' }, el('table', { class: 'ob-t' }, el('thead', null, el('tr', null, el('th', { rowspan: '2' }, 'Activo'), el('th', { colspan: '3', class: 'g' }, 'Volatilidad anual'), el('th', { rowspan: '2' }, 'Percentil'), el('th', { rowspan: '2' }, 'Estado'), el('th', { colspan: '2', class: 'g' }, 'Desde su máximo')), el('tr', { class: 'sub' }, ['7 días', '30 días', '90 días', 'de 1 año', 'de 2 años'].map((t) => el('th', null, t)))), el('tbody', null, F.map(fila)))),
      el('p', { class: 'ob-nota' }, 'Volatilidad en % anual, con cierres hasta el ' + DC() + '. El percentil y el estado salen de la volatilidad a 30 días. Regla fija del estado: calma por debajo del percentil 25, normal entre 25 y 75, agitado entre 75 y 95, extremo a partir de 95. «Desde su máximo» es cuánto está el último cierre por debajo del más alto del periodo; quien lleva menos de dos años cotizando se compara con toda su serie. Pulsa una fila para ver sus datos.'));
  }

  /* ---------- 4 · desacoples y correlaciones ---------- */
  const UMBRAL = 0.2;
  function filasCorr() { const btc = D.activos[0].c; return D.activos.slice(1).map((a) => { const c30 = M.corr(a.c, btc, 30), prev = M.corr(a.c, btc, 30, 30), c90 = M.corr(a.c, btc, 90), b = M.beta(a.c, btc, 90); const d = c30 != null && prev != null ? c30 - prev : null; return { a, c30, prev, c90, b, d, e: d == null ? null : d <= -UMBRAL ? 'desacopla' : d >= UMBRAL ? 'acopla' : null }; }).sort((x, y) => (x.d == null ? 9 : x.d) - (y.d == null ? 9 : y.d)); }
  const c2 = (x) => sg(x, 2); const dif2 = (d) => (d == null ? SD : (Number(Math.abs(d).toFixed(2)) === 0 ? '' : d >= 0 ? '+' : '−') + nf(Math.abs(d), 2));
  const REGLA_CORR = 'Correlación de Pearson entre los rendimientos diarios de los dos activos, en los últimos 30 (o 90) días en que ambos tienen dato: 1 es moverse igual, 0 es no tener relación, −1 es moverse al revés. «Se desacoplan» cuando la correlación a 30 días ha caído ' + nf(UMBRAL, 2) + ' o más respecto a los 30 días anteriores; «se acoplan» cuando ha subido otro tanto.';
  const SOLO_BINANCE = ' Los precios son de un solo mercado (Binance).';
  const LIMITE_CORR = 'Correlación no es causa, y con 30 días cambia mucho de una semana a otra. Dice si se mueven juntos, no cuál va mejor ni peor.' + SOLO_BINANCE;
  // una pareja cualquiera: sus cifras y la correlación día a día
  function fichaPar(a, b) {
    const s30 = M.serieCorr(a.c, b.c, 30), s90 = M.serieCorr(a.c, b.c, 90); const c30 = M.corr(a.c, b.c, 30), p30 = M.corr(a.c, b.c, 30, 30), c90 = M.corr(a.c, b.c, 90), p90 = M.corr(a.c, b.c, 90, 90);
    const d = c30 != null && p30 != null ? c30 - p30 : null, d90 = c90 != null && p90 != null ? c90 - p90 : null; const pc = M.percentil(s30);
    let lo = -1, hi = -1; s30.forEach((v, i) => { if (typeof v !== 'number') return; if (lo < 0 || v < s30[lo]) lo = i; if (hi < 0 || v > s30[hi]) hi = i; });
    const bab = M.beta(a.c, b.c, 90), bba = M.beta(b.c, a.c, 90);
    const llama = [a, b].find((x) => x.fuente === 'DefiLlama'); const nombreFuente = (x) => x.fuente || 'Binance';
    abrir({ t: a.n + ' y ' + b.n + ': ¿se mueven juntos?', sub: 'Con cierres diarios de ' + (llama ? 'Binance y DefiLlama' : 'Binance') + ' hasta el ' + DC() + '',
      cifras: [['Correlación, últimos 30 días', c2(c30)], ['Correlación, los 30 días anteriores', c2(p30)], ['Cambio', dif2(d) + (d == null ? '' : d <= -UMBRAL ? ' · se desacoplan' : d >= UMBRAL ? ' · se acoplan' : ' · sin cambio de calado')],
        ['Correlación a 90 días', c2(c90) + (d90 == null ? '' : ' (' + dif2(d90) + ' frente a los 90 días anteriores)')],
        ['Comparado con su propia historia', pc == null ? SD : 'percentil ' + nf(pc, 0) + ' de 100: ' + (pc < 25 ? 'van más separados de lo que acostumbran' : pc > 75 ? 'van más juntos de lo que acostumbran' : 'dentro de lo que acostumbran')],
        ['Cuando menos se han movido juntos', lo < 0 ? SD : c2(s30[lo]) + ', el ' + fd(D.dias[lo])], ['Cuando más', hi < 0 ? SD : c2(s30[hi]) + ', el ' + fd(D.dias[hi])],
        ['Sensibilidad (90 días)', bab == null ? SD : 'cuando ' + b.s + ' se mueve un 1 %, ' + a.s + ' se mueve un ' + sg(bab, 2) + ' %' + (bba == null ? '' : '; cuando ' + a.s + ' se mueve un 1 %, ' + b.s + ' se mueve un ' + sg(bba, 2) + ' %')]],
      serie: { x: D.dias, y: s30, y2: s90, nombres: ['Correlación a 30 días', 'Correlación a 90 días'], fmt: c2, pie: 'Correlación entre ' + a.s + ' y ' + b.s + ', día a día, en toda la historia que comparten.' },
      regla: REGLA_CORR + ' La sensibilidad es cuánto se mueve uno, de media, cuando el otro se mueve un 1 %, en los últimos 90 días.', limite: llama ? LIMITE_CORR.replace(SOLO_BINANCE, '') + ' El precio de ' + llama.par + ' viene de DefiLlama y el de la otra parte de la pareja, de Binance: son dos fuentes, sus precios no coinciden al céntimo y, con poca liquidez, puede haber saltos.' : LIMITE_CORR, fuentes: [{ t: 'Cierres diarios de ' + a.par + ' (' + nombreFuente(a) + ')', u: a.url }, { t: 'Cierres diarios de ' + b.par + ' (' + nombreFuente(b) + ')', u: b.url }] });
  }
  // matriz: quién se mueve con quién
  let mxN = 30, mxModo = 'corr', mxG = 12; const cajaMx = el('div'); const MX = {};
  const matriz = (n) => MX[n] || (MX[n] = { hoy: M.matrizCorr(D.activos.map((a) => a.c), n), antes: M.matrizCorr(D.activos.map((a) => a.c), n, n) });
  function pintarMatriz() {
    const A = D.activos.slice(0, mxG); const X = matriz(mxN); const cambio = mxModo === 'cambio';
    const val = (i, j) => { const h = X.hoy[i][j]; if (!cambio) return h; const p = X.antes[i][j]; return h != null && p != null ? h - p : null; };
    const color = (v) => (v == null ? 'transparent' : 'color-mix(in srgb, var(' + (v >= 0 ? '--acc' : '--warn') + ') ' + Math.round(5 + 60 * Math.min(1, Math.abs(v) / (cambio ? 0.5 : 1))) + '%, var(--pan))');
    const P = []; for (let i = 0; i < A.length; i++) for (let j = i + 1; j < A.length; j++) { const v = val(i, j); if (v != null) P.push({ i, j, v }); }
    const alto = P.reduce((m, p) => (!m || p.v > m.v ? p : m), null), bajo = P.reduce((m, p) => (!m || p.v < m.v ? p : m), null); const par = (p) => A[p.i].s + ' y ' + A[p.j].s + ' (' + (cambio ? dif2(p.v) : c2(p.v)) + ')';
    const grupo = mxG >= D.activos.length ? 'En toda la cesta' : 'Entre los ' + mxG + ' mayores';
    const frase = !P.length ? 'No hay parejas con datos suficientes.' : cambio ? grupo + ', la pareja que más se ha acercado es ' + par(alto) + ' y la que más se ha separado, ' + par(bajo) + '. El cambio mediano es ' + dif2(M.mediana(P.map((p) => p.v))) + '.' : (() => { const q = M.destacadas(P.map((p) => p.v)); const menos = q.cero !== q.alto ? 'la que menos relación tiene, ' + par(P[q.cero]) : null, reves = q.reves != null && q.reves !== q.cero && q.reves !== q.alto ? 'la que más se mueve al revés, ' + par(P[q.reves]) : null; return grupo + ', la pareja que más se mueve junta es ' + par(P[q.alto]) + (menos && reves ? '; ' + menos + '; y ' + reves : menos ? ' y ' + menos : reves ? ' y ' + reves : '') + '. La correlación mediana es ' + c2(M.mediana(P.map((p) => p.v))) + '.'; })();
    const conCifra = mxG <= 12; const txt = (v) => (v == null ? '·' : !conCifra ? '' : cambio ? dif2(v) : c2(v));
    const celda = (i, j) => { if (i === j) return el('td', { class: 'd' }, ''); const v = val(i, j); return el('td', { style: 'background:' + color(v), title: A[i].s + ' y ' + A[j].s + ': ' + (v == null ? 'sin datos suficientes' : cambio ? dif2(v) + ' (de ' + c2(X.antes[i][j]) + ' a ' + c2(X.hoy[i][j]) + ')' : c2(v)), onclick: () => fichaPar(A[i], A[j]) }, txt(v)); };
    const opcion = (a, elegido) => { const o = el('option', { value: a.s }, a.s + ' · ' + a.n); if (a.s === elegido) o.selected = true; return o; };
    const selA = el('select', { class: 'ob-sel', 'aria-label': 'Primer activo' }, D.activos.map((a) => opcion(a, D.activos[1].s))), selB = el('select', { class: 'ob-sel', 'aria-label': 'Segundo activo' }, D.activos.map((a) => opcion(a, D.activos[0].s)));
    const aviso = el('span', { class: 'ob-nota', style: 'margin:0' }, '');
    const ver = () => { const a = D.activos.find((x) => x.s === selA.value), b = D.activos.find((x) => x.s === selB.value); if (!a || !b || a === b) { aviso.textContent = 'Elige dos activos distintos.'; return; } aviso.textContent = ''; fichaPar(a, b); };
    cajaMx.replaceChildren(
      el('div', { class: 'ob-sels' }, selector([[30, '30 días'], [90, '90 días']], mxN, (k) => { mxN = k; pintarMatriz(); }), selector([['corr', 'Correlación'], ['cambio', 'Cambio frente a los ' + mxN + ' días anteriores']], mxModo, (k) => { mxModo = k; pintarMatriz(); }), selector([[12, 'Los 12 mayores'], [24, 'Los 24 mayores'], [D.activos.length, 'Toda la cesta']], mxG, (k) => { mxG = k; pintarMatriz(); })),
      el('p', { class: 'ob-nota', style: 'margin:0 0 8px' }, frase),
      el('div', { class: 'ob-tw' }, el('table', { class: 'ob-mx' + (mxG > 24 ? ' m48' : mxG > 12 ? ' m24' : '') }, el('thead', null, el('tr', null, el('th', null, ''), A.map((a) => el('th', { class: 'c', title: a.n }, a.s)))), el('tbody', null, A.map((a, i) => el('tr', null, el('th', { class: 'f', title: a.n }, a.s), A.map((_, j) => celda(i, j))))))),
      cambio ? leyenda([['color-mix(in srgb, var(--acc) 60%, var(--pan))', 'Se mueven más juntos que antes'], ['color-mix(in srgb, var(--warn) 60%, var(--pan))', 'Se mueven menos juntos que antes']]) : leyenda([['color-mix(in srgb, var(--acc) 65%, var(--pan))', 'Se mueven juntos (cerca de 1)'], ['color-mix(in srgb, var(--acc) 10%, var(--pan))', 'Poca relación (cerca de 0)'], ['color-mix(in srgb, var(--warn) 60%, var(--pan))', 'Se mueven al revés (por debajo de 0)']]),
      el('p', { class: 'ob-nota' }, (conCifra ? '' : 'Pasa por encima de una casilla para ver su cifra. ') + 'Pulsa una casilla para ver cómo se ha movido esa pareja a lo largo del tiempo. Un punto quiere decir que no hay días suficientes en común.'),
      el('div', { class: 'ob-par' }, el('span', null, 'Cualquier pareja de la cesta:'), selA, el('span', null, 'con'), selB, el('button', { class: 'ob-btn', onclick: ver }, 'Ver la pareja'), aviso));
  }
  /* ---------- buscar un activo: ¿con cuáles de la cesta se mueve más? ---------- */
  // Se escribe o se pega un símbolo, un nombre o la dirección de un contrato. Si está en la cesta se usan sus cierres; si no, el navegador pide su
  // historia directamente a Binance (por el símbolo) o a DefiLlama (por la dirección). Las cuentas y las reglas de fechas están en assets/correlacion-busca.js.
  function buscador() {
    const CB = window.CBUSCA; if (!CB) return el('p', { class: 'ob-nota' }, 'El buscador de activos no se ha podido cargar.');
    let N = 90, res = null, todas = false, ocupado = false; const caja = el('div');
    const aviso = el('p', { class: 'ob-nota', role: 'status', 'aria-live': 'polite', style: 'margin:6px 0 0' }, ''); const decir = (t) => { aviso.textContent = t; };
    const entrada = el('input', { class: 'ob-in', type: 'text', placeholder: 'FET, Bitcoin Cash o la dirección de un contrato', 'aria-label': 'Activo que buscar: símbolo, nombre o dirección de contrato', maxlength: '120', autocomplete: 'off', spellcheck: 'false', onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); buscar(); } } });
    const boton = el('button', { class: 'ob-btn', type: 'button', onclick: () => buscar() }, 'Buscar');
    const falla = (m) => Object.assign(new Error(m), { usuario: true });
    async function leer(u) {
      let r; try { r = await fetch(u, { cache: 'no-cache', signal: AbortSignal.timeout(20000) }); } catch (e) { throw Object.assign(falla('No he podido consultar el servicio de precios: puede que no haya conexión, que el navegador lo bloquee o que tarde demasiado.'), { red: true }); }
      if (r.status === 418 || r.status === 429) throw falla('El servicio de precios pide esperar (demasiadas consultas desde esta conexión). Prueba de nuevo dentro de unos minutos.');
      return { st: r.status, j: await r.json().catch(() => null) };
    }
    // Binance no manda el permiso de lectura en sus respuestas de error (comprobado con un par inexistente: 400 sin «Access-Control-Allow-Origin»),
    // así que el navegador ve «no existe ese par» como un fallo de red. Se distingue preguntando algo que siempre responde con permiso (ping).
    const binanceResponde = () => fetch('https://data-api.binance.vision/api/v3/ping', { cache: 'no-cache', signal: AbortSignal.timeout(8000) }).then((r) => r.ok, () => false);
    async function desdeBinance(sim) {
      const u = CB.urlBinance(sim); let r;
      try { r = await leer(u); } catch (e) { if (e && e.red && await binanceResponde()) return null; throw e; }
      if (r.st === 400 && r.j && r.j.code === -1121) return null; // «Invalid symbol»: no hay ese par
      if (r.st !== 200 || !Array.isArray(r.j)) throw falla('Binance respondió con un error (' + r.st + '). Prueba de nuevo más tarde.');
      return { s: sim, n: sim, par: sim + 'USDT', url: u, c: CB.cierresBinance(r.j, D.dias, Date.now()), fuera: true };
    }
    // lo que se compara tiene que llegar hasta el último día de la cesta y tener historia para la ventana más corta
    function comprobar(a) {
      const fin = M.ultimo(a.c), con = a.c.filter((x) => x != null).length;
      if (fin < 0) throw falla('No tiene cierres entre el ' + fd(D.dias[0]) + ' y el ' + DC() + ', que es el periodo de la cesta.');
      if (fin !== D.dias.length - 1) throw falla('Su último cierre es del ' + fd(D.dias[fin]) + ', anterior al último día de la cesta (' + DC() + '). No lo comparo con datos viejos.');
      if (con < 31) throw falla('Solo tiene ' + con + ' días de historia; hacen falta al menos 31 para una correlación a 30 días.');
    }
    async function resolver(i) {
      if (i.tipo === 'texto') {
        const cesta = CB.buscarEnCesta(D.activos, i.candidatos);
        if (cesta && cesta.tipo === 'uno') return { a: cesta.a, origen: 'cesta' };
        if (cesta) throw falla('Coinciden varios activos de la cesta: ' + cesta.lista.map((x) => x.s + ' (' + x.n + ')').join(', ') + '. Escribe el símbolo exacto.');
        const ex = CB.buscarExcluido(D.excluidos, i.candidatos);
        if (CB.excluidoDefinitivo(ex)) throw falla(ex.s + ' (' + ex.n + ') está fuera de la cesta por esta razón: ' + ex.motivo + '. Si buscas otro activo con esas letras, pega la dirección de su contrato.');
        const sims = CB.simbolosBinance(i.candidatos);
        for (const sim of sims) { const a = await desdeBinance(sim); if (a) { comprobar(a); return { a, origen: 'binance' }; } }
        throw falla(sims.length ? 'No encuentro «' + i.texto + '» ni en la cesta ni como par con USDT en Binance (o Binance no ha querido responder a esa consulta). Si es un activo que solo cotiza en cadena, pega la dirección de su contrato (0x… en Ethereum y otras cadenas; también vale «tron:T…» o la de Solana).' : 'No reconozco «' + i.texto + '» como símbolo. Prueba con el símbolo (FET), el nombre exacto o la dirección del contrato.');
      }
      const monedas = i.cadenas.map((ch) => ch + ':' + i.direccion), act = await leer(CB.urlLlamaActual(monedas)), nomCadena = (k) => CB.CADENAS[k.split(':')[0].toLowerCase()] || k.split(':')[0];
      if (act.st !== 200 || !act.j || !act.j.coins) throw falla('DefiLlama respondió con un error (' + act.st + '). Prueba de nuevo más tarde.');
      const claves = Object.keys(act.j.coins).filter((k) => act.j.coins[k] && act.j.coins[k].price > 0);
      if (!claves.length) throw falla('DefiLlama no tiene precio para esa dirección en ' + i.cadenas.map((k) => CB.CADENAS[k]).join(', ') + '. Puede que sea de otra cadena o que no tenga mercado.');
      if (claves.length > 1) throw falla('Esa dirección tiene precio en varias cadenas (' + claves.map(nomCadena).join(', ') + '). Escribe la cadena delante, por ejemplo «' + claves[0] + '».');
      const moneda = claves[0], cadena = nomCadena(moneda), sim = String(act.j.coins[moneda].symbol || '?').toUpperCase();
      const ini = Date.parse(D.dias[0] + 'T00:00:00Z') / 1000, hasta = Date.now() / 1000; let puntos = [], desde = ini; // el histórico llega en páginas de hasta 500 días
      for (let v = 0; v < 6; v++) {
        const r = await leer(CB.urlLlamaGrafico(moneda, desde)); if (r.st !== 200) throw falla('DefiLlama respondió con un error (' + r.st + ') al pedir el histórico.');
        const p = (Object.values((r.j && r.j.coins) || {})[0] || {}).prices || []; if (!p.length) break;
        puntos = puntos.concat(p); const ult = p[p.length - 1].timestamp; if (!(ult > desde) || ult >= hasta - 2 * 86400) break; desde = ult + 3600;
      }
      const a = { s: sim, n: sim + ' en ' + cadena, par: sim + ' en ' + cadena, url: CB.urlLlamaGrafico(moneda, ini), c: CB.cierresLlama(puntos, D.dias), fuera: true, fuente: 'DefiLlama' };
      comprobar(a); return { a, origen: 'llama' };
    }
    async function buscar() {
      if (ocupado) return; const i = CB.interpretar(entrada.value);
      if (i.tipo === 'vacio') { res = null; pintar(); decir('Escribe un símbolo (por ejemplo FET), un nombre o la dirección de un contrato.'); return; }
      if (i.tipo === 'invalido') { res = null; pintar(); decir(i.motivo); return; }
      ocupado = true; boton.disabled = true; decir('Buscando…');
      try { res = await resolver(i); todas = false; decir(''); N = CB.ordenar(M, res.a.c, D.activos, 90, res.a).filas.length ? 90 : 30; } // un activo con menos de 90 días de historia se abre en 30
      catch (e) { res = null; decir(e && e.usuario ? e.message : 'No he podido completar la búsqueda: ' + (e && e.message ? e.message : 'error desconocido') + '.'); }
      finally { ocupado = false; boton.disabled = false; }
      pintar();
    }
    const lista = (v) => (v.length < 2 ? v.join('') : v.slice(0, -1).join(', ') + ' y ' + v[v.length - 1]);
    function pintar() {
      if (!res) { caja.replaceChildren(); return; }
      const a = res.a, VENT = [30, 90, 180], por = {}; for (const k of VENT) por[k] = CB.ordenar(M, a.c, D.activos, k, a);
      const L = por[N], nombre = (f) => f.a.s + ' (' + c2(f.r) + ')', dias = a.c.filter((x) => x != null).length;
      const q = L.filas.length ? M.destacadas(L.filas.map((f) => f.r)) : null;
      const menos = q && q.cero !== q.alto ? 'la que menos relación tiene, ' + nombre(L.filas[q.cero]) : null, reves = q && q.reves != null && q.reves !== q.cero && q.reves !== q.alto ? 'la que más se mueve al revés, ' + nombre(L.filas[q.reves]) : null;
      const frase = !L.filas.length ? 'Con ' + N + ' días no hay datos suficientes en común con ningún activo de la cesta' + (N > 30 ? '; prueba con una ventana más corta.' : '.')
        : 'En los últimos ' + N + ' días, con cierres hasta el ' + DC() + ', ' + a.s + ' se ha movido más como ' + lista(L.filas.slice(0, 3).map(nombre)) + '.' + ([menos, reves].some(Boolean) ? ' Por el otro lado, ' + [menos, reves].filter(Boolean).join('; y ') + '.' : '');
      const origen = res.origen === 'cesta' ? [a.s + ' ya está en la cesta: uso sus cierres diarios de la lectura de mercado, hasta el ' + DC() + ' (', el('a', { href: a.url, target: '_blank', rel: 'noopener noreferrer' }, 'respuesta en bruto'), ').']
        : [a.s + ' no está en la cesta. Su historia (' + nf(dias) + ' días, hasta el ' + DC() + ') la ha pedido tu navegador directamente a ' + (a.fuente || 'Binance') + ' (', el('a', { href: a.url, target: '_blank', rel: 'noopener noreferrer' }, 'respuesta en bruto'), ').' + (D.activos.some((x) => x.s === a.s) ? ' Ojo: la cesta ya tiene un activo con el símbolo ' + a.s + ' y sale en la lista; si es el mismo, su correlación con él debería ser cercana a 1.' : '')];
      const filas = (todas ? L.filas : L.filas.slice(0, 10)).map((f) => ({ t: f.a.s, sub: f.a.n, v: f.r, txt: c2(f.r), abre: () => fichaPar(a, f.a) }));
      const tabla = el('table', { class: 'ob-t' }, el('thead', null, el('tr', null, ['Puesto', 'Activo'].concat(VENT.map((k) => 'Correlación a ' + k + ' d')).map((t) => el('th', null, t)))),
        el('tbody', null, L.filas.map((f, k) => el('tr', { class: 'cl', onclick: () => fichaPar(a, f.a) }, el('td', null, String(k + 1)), el('td', null, f.a.s, el('span', { class: 'n2' }, f.a.n)), VENT.map((w) => { const g = por[w].filas.find((x) => x.a === f.a); return el('td', null, w === N ? el('b', null, g ? c2(g.r) : SD) : (g ? c2(g.r) : SD)); })))
          .concat(L.sinDato.map((b) => el('tr', null, el('td', null, '—'), el('td', null, b.s, el('span', { class: 'n2' }, b.n)), VENT.map(() => el('td', { class: 'ob-nota', style: 'margin:0' }, SD)))))));
      caja.replaceChildren(...[ // replaceChildren escribe «null» si le llega un hueco: se quitan antes
        el('p', { class: 'ob-nota', style: 'margin:10px 0 6px' }, origen),
        el('div', { class: 'ob-sels' }, selector(VENT.map((k) => [k, k + ' días']), N, (k) => { N = k; todas = false; pintar(); })),
        el('p', { class: 'ob-nota', style: 'margin:0 0 8px' }, frase),
        L.filas.length ? barras(filas, null) : null,
        L.filas.length > 10 ? el('button', { class: 'ob-btn', type: 'button', onclick: () => { todas = !todas; pintar(); } }, todas ? 'Ver solo las 10 primeras' : 'Ver las ' + L.filas.length) : null,
        L.sinDato.length ? el('p', { class: 'ob-nota' }, 'Sin dato a ' + N + ' días (no tienen ' + N + ' días en común con ' + a.s + '): ' + L.sinDato.map((b) => b.s).join(', ') + '.') : null,
        L.filas.length ? plegada(tabla) : null,
        el('p', { class: 'ob-nota' }, 'Cómo se ordena: correlación de Pearson entre los rendimientos diarios de ' + a.s + ' y los de cada activo de la cesta, en los últimos ' + N + ' días en que los dos tienen dato: 1 es moverse igual, 0 es no tener relación, −1 es moverse al revés. Pulsa una fila para ver la pareja día a día y de dónde sale cada precio.'),
        el('p', { class: 'ob-nota' }, res.origen === 'llama' ? LIMITE_CORR.replace(SOLO_BINANCE, '') + ' El precio de ' + a.par + ' viene de DefiLlama y el de la cesta, de Binance: son dos fuentes, sus precios no coinciden al céntimo y, con poca liquidez, puede haber saltos.' : LIMITE_CORR + (res.origen === 'binance' ? ' Con un símbolo se usa el par con esas letras en Binance, y no se puede comprobar que sea el activo que tienes en mente: hay letras repetidas entre activos distintos. Con la dirección del contrato no hay duda.' : ''))].filter((x) => x != null));
    }
    return el('div', { id: 'buscar-activo' }, el('h3', { class: 'ob-h3' }, 'Busca un activo: ¿con cuáles se mueve más?'),
      el('p', { class: 'ob-sub', style: 'margin:0 0 6px' }, 'Escribe o pega un símbolo (FET), un nombre (Bitcoin Cash) o la dirección de un contrato. Te digo qué activos de la cesta se han movido más como él. Si no está en la cesta, tu navegador trae su historia directamente de Binance (si es un símbolo) o de DefiLlama (si es una dirección); esta web no guarda lo que escribes.'),
      el('div', { class: 'ob-par', style: 'margin-top:6px' }, entrada, boton), aviso, caja);
  }
  function desacoples() {
    const btc = D.activos[0]; const F = filasCorr(); pintarMatriz();
    const m30 = M.mediana(F.map((f) => f.c30)), mPrev = M.mediana(F.map((f) => f.prev)); const nDes = F.filter((f) => f.e === 'desacopla').length, nAco = F.filter((f) => f.e === 'acopla').length;
    const fila = (f) => el('tr', { class: 'cl', onclick: () => fichaPar(f.a, btc) }, el('td', null, f.a.s, el('span', { class: 'n2' }, f.a.n)), el('td', null, c2(f.c30)), el('td', null, c2(f.prev)), el('td', { class: signo(f.d) }, dif2(f.d)), el('td', null, f.e ? el('span', { class: 'ob-chip ' + f.e }, f.e === 'desacopla' ? 'se desacopla' : 'se acopla') : ''), el('td', null, c2(f.c90)), el('td', null, c2(f.b)));
    return el('section', { class: 'zp', id: 'desacoples' }, el('p', { class: 'kick' }, 'Pregunta 4'), el('h2', null, '¿Qué activos se están desacoplando?'), el('p', { class: 'ob-sub' }, 'Cuánto se mueve cada activo al compás de bitcoin estos 30 días, comparado con los 30 anteriores. Con cierres hasta el ' + DC() + ': ' + (nDes === 1 ? '1 se desacopla' : nDes + ' se desacoplan') + ' y ' + (nAco === 1 ? '1 se acopla' : nAco + ' se acoplan') + '. La correlación mediana de la cesta con bitcoin es ' + c2(m30) + (mPrev == null ? '' : ' (' + c2(mPrev) + ' en los 30 días anteriores)') + '. Arriba, los que más se han separado.'),
      el('div', { class: 'ob-tw' }, el('table', { class: 'ob-t' }, el('thead', null, el('tr', null, ['Activo', 'Con BTC, 30 d', '30 d anteriores', 'Cambio', '', 'Con BTC, 90 d', 'Sensibilidad'].map((t) => el('th', null, t)))), el('tbody', null, F.map(fila)))),
      el('p', { class: 'ob-nota' }, 'Regla fija: «se desacopla» si la correlación a 30 días ha caído ' + nf(UMBRAL, 2) + ' o más; «se acopla» si ha subido otro tanto. Sensibilidad: cuánto se mueve el activo cuando bitcoin se mueve un 1 %, en los últimos 90 días. Con cierres hasta el ' + DC() + '. Pulsa una fila para ver la pareja a lo largo del tiempo.'),
      buscador(), el('h3', { class: 'ob-h3' }, 'Quién se mueve con quién'), cajaMx);
  }

  /* ---------- gráficos de conjunto: el gráfico va primero; cada marca abre sus datos completos y la tabla queda plegada debajo ---------- */
  const plegada = (tabla) => el('details', { class: 'ob-datos' }, el('summary', null, 'Ver la tabla de datos'), el('div', { class: 'ob-tw' }, tabla));
  const selector = (ops, actual, alElegir) => el('div', { class: 'ob-per' }, ops.map(([k, t]) => el('button', { class: k === actual ? 'on' : '', onclick: () => alElegir(k) }, t)));
  const leyenda = (pares) => el('div', { class: 'ob-ley' }, pares.map(([color, t]) => el('span', null, el('i', { style: 'background:' + color }), t)));
  // barras desde un eje: a la derecha lo que sube y a la izquierda lo que baja. filas: [{ t, sub, v, txt, abre }]; v null = sin dato (se dice, sin barra)
  function barras(filas, pie) {
    const con = filas.filter((f) => f.v != null && isFinite(f.v)); const neg = Math.max(0, ...con.map((f) => -f.v)), pos = Math.max(0, ...con.map((f) => f.v)); const tot = neg + pos || 1; const eje = neg / tot * 100;
    return el('div', null, el('div', { class: 'ob-bars' }, filas.map((f) => { const hay = f.v != null && isFinite(f.v); const w = hay ? Math.abs(f.v) / tot * 100 : 0;
      return el('button', { class: 'ob-br', title: f.t + ': ' + f.txt + '. Pulsa para ver sus datos.', onclick: f.abre }, el('span', { class: 'et' }, f.t, f.sub ? el('span', { class: 'n2' }, f.sub) : null), el('span', { class: 'pista' }, el('i', { class: 'eje', style: 'left:' + eje.toFixed(2) + '%' }), hay ? el('i', { class: 'b ' + (f.v >= 0 ? 'sube' : 'baja'), style: 'left:' + (f.v >= 0 ? eje : eje - w).toFixed(2) + '%;width:' + Math.max(w, 0.4).toFixed(2) + '%' }) : null), el('span', { class: 'va' + (hay ? '' : ' sd') }, f.txt)); })), pie ? el('p', { class: 'ob-nota' }, pie) : null);
  }
  // cadenas: cuánto ha cambiado lo que hay en cada una, en dólares o en porcentaje, en el plazo elegido
  let perRed = 30, uniRed = 'usd'; const cajaRedSt = el('div'), cajaRedTvl = el('div'); const PLAZOS_RED = [[7, '7 días'], [30, '30 días'], [90, '90 días'], [365, '1 año']];
  function pintarRedes() {
    const tp = PLAZOS_RED.find((p) => p[0] === perRed)[1];
    for (const [k, caja, que] of [['st', cajaRedSt, 'las stablecoins de'], ['tvl', cajaRedTvl, 'el dinero depositado en']]) {
      const F = D.redes.filas.filter((r) => r[k]).map((r) => { const a = M.atras(r[k], perRed), c = M.cambio(r[k], perRed); const dif = a ? (a.hoy - a.antes) * 1e6 : null;
        return { t: r.nombre, sub: mUsd(r[k][M.ultimo(r[k])] * 1e6), v: c == null ? null : uniRed === 'usd' ? dif : c, txt: c == null ? SD : uniRed === 'usd' ? (dif >= 0 ? '+' : '−') + mUsd(Math.abs(dif)) : pct(c), abre: () => fichaRed(r, k) }; }).sort((x, y) => (y.v == null ? -Infinity : y.v) - (x.v == null ? -Infinity : x.v));
      caja.replaceChildren(el('div', { class: 'ob-sels' }, selector(PLAZOS_RED, perRed, (q) => { perRed = q; pintarRedes(); }), selector([['usd', 'En dólares'], ['pct', 'En porcentaje']], uniRed, (q) => { uniRed = q; pintarRedes(); })),
        barras(F, 'Cuánto ha cambiado ' + que + ' cada cadena en ' + tp + ', ' + (uniRed === 'usd' ? 'en dólares' : 'en porcentaje') + '. De la que más gana a la que más pierde; junto al nombre, el último dato de la serie. Pulsa una barra para ver su serie y de dónde sale.'));
    }
  }
  // sectores de la cesta: rendimiento de cada sector en el plazo elegido
  let perSec = '30'; const cajaSecCesta = el('div');
  function pintarGraficoSectores() {
    const O = ordenSector(gruposSector(), perSec); const tp = PERIODOS.find((p) => p[0] === perSec)[1];
    cajaSecCesta.replaceChildren(selector(PERIODOS.map((p) => [p[0], p[1]]), perSec, (q) => { perSec = q; pintarGraficoSectores(); }),
      barras(O.map(({ g, r }) => ({ t: g.x.nombre, sub: g.x.fallo ? 'lectura fallida' : g.ms.length + (g.ms.length === 1 ? ' activo' : ' activos'), v: r ? r.mediana : null, txt: r ? pct(r.mediana, 1) : perSec === '24h' && !vivo ? 'sin lectura en vivo' : 'sin cifra', abre: () => fichaSector(g, perSec) })),
        'Rendimiento de cada sector en ' + tp + ': la mediana de lo que han subido o bajado sus activos de la cesta. Del que mejor va al que peor. Pulsa una barra para ver sus activos y de dónde sale.'));
  }
  /* ---------- lectura del día: la escribe assets/mercado-lectura.js con reglas fijas (sin IA); cada cifra abre su ficha de origen ---------- */
  const LEC = window.MLECTURA; let HL = null;
  const cajaLec = el('section', { class: 'zp ob-lec', id: 'lectura' });
  const fuSerie = () => [{ t: 'Serie propia del observatorio (una lectura al día)', u: 'data/mercado-serie.json', e: 'fichero de datos' }];
  const act = (s) => D.activos.find((a) => a.s === s);
  const NO_FOTO = ['Foto de otro día', 'todavía no hay ninguna en la serie propia; la comparación empieza con la segunda'];
  function fichaLectura(x) {
    const d = HL.dia, c = HL.capital, l = HL.liquidez, v = HL.vol, ds = HL.des; const fin = D.dias.length - 1; const regla = (i) => LEC.REGLAS[i][1];
    const cierres = fuenteDe(/Cierres y volumen diarios/);
    if (x.ref === 'amplitud') return abrir({ t: 'El día ' + fd(d.dia) + ' en la cesta', sub: 'Cambio de cada activo entre el cierre del ' + fd(D.dias[fin - 1]) + ' y el del ' + fd(d.dia) + ' (UTC), en Binance.', cifras: [['Activos con cierre ese día', String(d.n)], ['Cerraron al alza o igual', String(d.suben)], ['Cerraron a la baja', String(d.bajan)], ['Mediana', pct(d.mediana, 2)]].concat(d.lista.map((q) => [q.s + ' · ' + q.n, pct(q.r, 2)])), regla: regla(0), limite: 'Un día suelto es una foto: dice qué pasó, no qué va a pasar. Precios de una sola casa de cambio (Binance).', fuentes: cierres });
    if (x.ref === 'activo') { const a = act(x.s), r = d.lista.find((q) => q.s === x.s); return abrir({ t: a.n + ' (' + a.s + ') el ' + fd(d.dia), sub: 'Par ' + a.par + ' en Binance. Cierres diarios en UTC.', cifras: [['Cierre del ' + fd(D.dias[fin - 1]), precio(a.c[fin - 1])], ['Cierre del ' + fd(d.dia), precio(a.c[fin])], ['Cambio en el día', pct(r.r, 2)], ['Puesto en la cesta ese día', (d.lista.indexOf(r) + 1) + ' de ' + d.n]], serie: { x: D.dias, y: a.c, fmt: precio, pie: 'Cierres diarios en UTC.' }, regla: 'Cambio en el día = cierre de ese día dividido entre el cierre del día anterior, menos 1.', limite: 'Es el precio en una sola casa de cambio (Binance). Un día suelto no anticipa el siguiente.', fuentes: [{ t: 'Cierres y volumen diarios de ' + a.par + ' (Binance)', u: a.url }] }); }
    if (x.ref === 'sector') { const q = d.sectores.find((z) => z.id === x.id), sx = (D.sectoresCesta || []).find((z) => z.id === x.id); const ms = (sx.miembros || []).map((s) => d.lista.find((z) => z.s === s)).filter(Boolean).sort((p, r) => r.r - p.r); return abrir({ t: 'Sector «' + q.nombre + '» el ' + fd(d.dia), sub: 'Activos de la cesta que CoinGecko pone en este sector' + (sx.original ? ' («' + sx.original + '»)' : '') + '.', cifras: [['Mediana del sector', pct(q.mediana, 2)], ['Cerraron al alza o igual', q.suben + ' de ' + q.n], ['Sectores con cifra ese día', String(d.sectores.length)]].concat(ms.map((z) => [z.s + ' · ' + z.n, pct(z.r, 2)])), regla: regla(0), limite: 'El sector es una etiqueta de terceros (CoinGecko) y solo cuentan los activos de la cesta: no es el sector entero.', fuentes: [{ t: 'Activos del sector (CoinGecko)', u: sx.url }].concat(cierres) }); }
    if (x.ref === 'capital') return abrir({ t: 'Dónde está el capital', sub: 'Lectura del ' + fh((D.global && D.global.leidoEn) || D.leidoEn) + '.', cifras: [['Capitalización total', mUsd(c.total)], ['Bitcoin', nf(c.btc, 2) + ' %']].concat(c.eth != null ? [['Ether', nf(c.eth, 2) + ' %']] : [], c.st != null ? [['Stablecoins', nf(c.st, 2) + ' % (' + mUsd(c.stUsd) + ')']] : [], c.previa ? [['Bitcoin en la foto del ' + fd(c.previa.dia), nf(c.previa.btc, 2) + ' %'], ['Diferencia', puntos(c.previa.dif) + ' puntos']] : [NO_FOTO]), regla: regla(1), limite: 'Que el peso de bitcoin suba no dice que su precio suba: puede estar bajando menos que el resto.', fuentes: fuenteDe(/Capitalización total/).concat(fuenteDe(/Lista de stablecoins/), c.previa ? fuSerie() : []) });
    if (x.ref === 'stables') { const y = D.stables.serie; return abrir({ t: 'Stablecoins en circulación', sub: 'Suma de todas las stablecoins que sigue DefiLlama.', cifras: [['El ' + fd(y[y.length - 1][0]), mUsd(c.c30.hoy)], ['El ' + fd(c.c30.diaAntes), mUsd(c.c30.antes)], ['Cambio en 30 días', pct(c.c30.cambio, 2)]], serie: { x: y.map((q) => q[0]), y: y.map((q) => q[1]), fmt: mUsd, pie: 'Stablecoins en circulación, día a día.' }, regla: 'Cambio en 30 días = último dato de la serie diaria dividido entre el de 30 posiciones antes, menos 1. El último dato es del día en curso.', limite: 'Más stablecoins no es dinero que vaya a comprar: es dinero que está dentro del mercado en forma de dólar.', fuentes: fuenteDe(/Stablecoins en circulación, serie/) }); }
    if (x.ref === 'liquidez') return abrir({ t: 'Dinero esperando en los libros de Binance', sub: 'Foto de la última lectura' + (l.hora ? ' (' + fh(l.hora) + ')' : '') + ': órdenes a menos de un 1 % del precio.', cifras: l.libros.map((q) => [q.s, 'comprar ' + mUsd(q.compras) + ' · vender ' + mUsd(q.ventas)]).concat([['Suma para comprar', mUsd(l.compras)], ['Suma para vender', mUsd(l.ventas)], ['Desequilibrio', pct(l.desequilibrio, 1) + ': ' + l.lado], ['Libros con más dinero comprador', l.masComprador + ' de ' + l.n]], l.previa ? [['Los dos lados, en esta lectura (' + l.previa.n + ' libros comunes)', mUsd(l.previa.hoy)], ['Los dos lados en la foto del ' + fd(l.previa.dia), mUsd(l.previa.antes)], ['Cambio', pct(l.previa.cambio, 1)]] : [NO_FOTO]), regla: regla(2) + ' Desequilibrio = (compras − ventas) / (compras + ventas).', limite: 'Es la foto de un instante en una casa de cambio; las órdenes se pueden retirar antes de ejecutarse.', fuentes: l.libros.map((q) => ({ t: 'Libro de ' + q.par + ' (Binance; al abrirlo se ve el de ahora, no el de la foto)', u: q.url })).concat(fuSerie()) });
    if (x.ref === 'estado') { const b = v.lista.find((q) => q.s === x.s), a = act(x.s); return abrir({ t: 'Estado de ' + a.n, sub: 'Volatilidad realizada a 30 días con los cierres de Binance hasta el ' + fd(D.dias[fin]) + '.', cifras: [['Volatilidad a 30 días', va(b.v30)], ['Percentil en su historia', v0(b.p)], ['Estado', NOMBRE_ESTADO[b.e]], ['Percentil con los datos hasta el día anterior', v0(b.pAyer)], ['Estado el día anterior', b.eAyer ? NOMBRE_ESTADO[b.eAyer] : SD]], serie: { x: D.dias, y: M.serieVol(a.c, 30), fmt: (q) => nf(q, 1) + ' %', pie: 'Volatilidad a 30 días, día a día.' }, regla: REGLA_VOL, limite: LIMITE_VOL, fuentes: [{ t: 'Cierres y volumen diarios de ' + a.par + ' (Binance)', u: a.url }] }); }
    if (x.ref === 'volCesta') { const nombres = (q) => (q.length ? q.length + ': ' + q.join(', ') : 'ninguno'); return abrir({ t: 'Activos agitados o en extremo', sub: 'Estado de cada activo de la cesta según el percentil de su volatilidad a 30 días. Cierres hasta el ' + fd(D.dias[fin]) + '.', cifras: [['El ' + fd(D.dias[fin]) + ', de ' + v.n + ' activos', nombres(v.altos)], ['El día anterior, de ' + v.nAyer, nombres(v.altosAyer)]].concat(ESTADOS.map((e) => [NOMBRE_ESTADO[e] + ' ese día', String(v.lista.filter((q) => q.e === e).length)])), regla: REGLA_VOL, limite: LIMITE_VOL, fuentes: cierres }); }
    if (x.ref === 'esperada') { const e = v.esperada, xe = D.esperada.filas.find((q) => q.s === e.s); return abrir({ t: 'Volatilidad esperada y ocurrida de bitcoin', sub: 'La esperada sale de los precios de las opciones en Deribit (cierre del ' + fd(e.dia) + '); la ocurrida, de los cierres de Binance.', cifras: [['Esperada para los próximos 30 días', va(e.esperada)], ['Ocurrida en los últimos 30 días', va(e.realizada)], ['Diferencia', puntos(e.dif) + ' puntos']], serie: { x: D.dias, y: xe.v, fmt: (q) => nf(q, 1) + ' %', pie: 'Volatilidad esperada, día a día.' }, regla: 'La esperada es el índice de volatilidad de Deribit: lo que descuentan los precios de las opciones para los 30 días siguientes, en % anual. La diferencia es esperada menos ocurrida, en puntos.', limite: 'Lo esperado no es una previsión que se cumpla: es lo que se paga en ese momento por protegerse de los movimientos.', fuentes: [{ t: 'Índice de volatilidad de ' + e.s + ' (Deribit)', u: xe.url }, { t: 'Cierres y volumen diarios (Binance)', u: act(e.s).url }] }); }
    if (x.ref === 'desacoples') return abrir({ t: 'Desacoples de bitcoin', sub: 'Correlación a 30 días de cada activo con bitcoin frente a la de los 30 días anteriores. Cierres hasta el ' + fd(D.dias[fin]) + '.', cifras: [['Activos con dato', String(ds.n)], ['Se desacoplan', String(ds.lista.length)], ['Entran en la lista con el último cierre', ds.entran.length ? ds.entran.join(', ') : 'ninguno'], ['Salen de la lista con el último cierre', ds.salen.length ? ds.salen.join(', ') : 'ninguno'], ['Correlación mediana, últimos 30 días', c2(ds.medianaHoy)], ['Correlación mediana, 30 días anteriores', c2(ds.medianaAntes)]].concat(ds.lista.map((q) => [q.s + ' · ' + q.n, c2(q.c30) + ' (antes ' + c2(q.prev) + '; cambio ' + dif2(q.d) + ')'])), regla: REGLA_CORR + ' ' + regla(4), limite: LIMITE_CORR, fuentes: cierres });
    if (x.ref === 'par') return fichaPar(act(x.s), D.activos[0]);
  }
  function pintarLectura() {
    if (!LEC) { cajaLec.hidden = true; return; }
    let P = []; try { HL = LEC.hechos(D, filasSerie()); P = LEC.frases(HL); } catch (e) { P = []; }
    const cab = [el('p', { class: 'kick' }, 'Lectura del ' + fh(D.leidoEn)), el('h2', null, 'Lectura del día')];
    if (!P.length) { cajaLec.replaceChildren(...cab, el('p', { class: 'ob-nota' }, 'Con los datos de la última lectura no se puede escribir la lectura. No se muestra nada en su lugar.')); return; }
    const parte = (x) => (typeof x === 'string' ? x : el('button', { class: 'ob-cif', type: 'button', title: 'Ver de dónde sale esta cifra', onclick: () => fichaLectura(x) }, x.t));
    cajaLec.replaceChildren(...cab,
      el('p', { class: 'ob-nota' }, 'La escribe un programa con reglas fijas: sin IA y sin opinión. Usa los cierres hasta el ' + fd(D.dias[D.dias.length - 1]) + ' (UTC) y las fotos del ' + fh(D.leidoEn) + '; no cambia hasta la siguiente lectura (se hace cada 6 horas). Cada cifra subrayada abre su origen. Los bloques a los que lleva «Ver el bloque» pueden enseñar otra cifra, porque usan además el precio leído en el momento desde tu navegador (por ejemplo, el mapa de calor a 24 horas).'),
      el('ol', { class: 'ob-lec-l' }, P.map((p) => el('li', null, el('b', null, p.titulo + '. '), p.partes.map(parte), ' ', el('a', { class: 'mas', href: '#' + p.ancla }, 'Ver el bloque ↓')))),
      el('details', { class: 'ob-datos' }, el('summary', null, 'Cómo se escribe esta lectura'), el('ul', { class: 'ob-reglas', style: 'margin-top:8px' }, LEC.REGLAS.map(([b, t]) => el('li', null, el('b', null, b + '. '), t)), el('li', null, el('b', null, 'Lo que no se puede calcular no se dice. '), 'Si falta un dato, la frase se acorta o el punto no aparece; nunca se rellena.'))));
  }

  /* ---------- las cuatro preguntas, arriba ---------- */
  const cajaPreg = el('div', { class: 'ob-preg' });
  function pintarPreguntas() {
    const G = D.global, S = D.stables; const pSt = S.totalUsd / G.capTotalUsd * 100; const y = S.serie.map((x) => x[1]); const c30 = y.length > 30 ? y[y.length - 1] / y[y.length - 31] - 1 : null;
    const L = sectoresUtiles(); const sb = L.filter((s) => s.cambio24hPct >= 0).length;
    const F = filasCorr(); const des = F.filter((f) => f.e === 'desacopla'); const conDato = F.filter((f) => f.d != null).length;
    const p = (id, q, r) => el('a', { class: 'ob-p', href: '#' + id }, el('p', { class: 'q' }, q), el('p', { class: 'r' }, r), el('span', { class: 'mas' }, 'Ver el detalle ↓'));
    cajaPreg.replaceChildren(
      p('capital', '1 · ¿Dónde está el capital?', ['De cada 100 $ del mercado, ', el('b', null, nf(G.dominanciaPct.btc, 0)), ' están en bitcoin, ', el('b', null, nf(G.dominanciaPct.eth, 0)), ' en ether, ', el('b', null, nf(pSt, 0)), ' en stablecoins y ', el('b', null, nf(100 - G.dominanciaPct.btc - G.dominanciaPct.eth - pSt, 0)), ' en todo lo demás.']),
      p('liquidez', '2 · ¿Dónde aumenta la liquidez?', [c30 == null ? '' : ['Las stablecoins en circulación han ', c30 >= 0 ? 'subido' : 'bajado', ' un ', el('b', null, nf(Math.abs(c30 * 100), 1) + ' %'), ' en 30 días. '], fraseLiquidez()]),
      p('sectores', '3 · ¿Qué sectores ganan actividad?', fraseSectores(L, sb)),
      p('desacoples', '4 · ¿Qué activos se están desacoplando?', [el('b', null, String(des.length)), ' de ', String(conDato), ' activos se mueven estos 30 días menos pegados a bitcoin que los 30 anteriores', des.length ? [': ', des.slice(0, 5).map((f) => f.a.s).join(', '), des.length > 5 ? ' y ' + (des.length - 5) + ' más' : '', '.'] : '.']));
  }

  /* ---------- lectura en vivo del precio ---------- */
  const estado = el('div', { class: 'ob-estado' });
  const urlVivo = (pares) => 'https://data-api.binance.vision/api/v3/ticker/24hr?type=MINI&symbols=' + encodeURIComponent(JSON.stringify(pares));
  function pintarEstado() { const edad = (Date.now() - Date.parse(D.leidoEn)) / 3600000; estado.replaceChildren(el('span', null, el('b', null, 'Datos de la lectura (cada 6 h): '), fh(D.leidoEn), edad > 13 ? ' · ¡tienen más de 13 horas: se han perdido lecturas!' : ''), el('span', null, el('i', { class: 'ob-vivo' + (vivo ? '' : ' mal') }), el('b', null, 'Precio en vivo: '), vivo ? 'Binance, leído el ' + fh(vivo.hora) + ' (se relee cada minuto)' : 'no se pudo leer ahora' + (vivoError ? ' (' + vivoError + ')' : '') + '; se usan los cierres del ' + DC()), el('span', null, el('b', null, 'Cesta: '), D.activos.length + ' activos')); }
  let pausaVivo = 0; // si Binance pide esperar (418 o 429) no se insiste durante diez minutos: insistir alarga el bloqueo
  async function leerVivo() { if (Date.now() < pausaVivo) return; try { const j = await traer(urlVivo(D.activos.map((a) => a.par))); const m = new Map(); for (const t of j) { const u = Number(t.lastPrice), o = Number(t.openPrice); if (u > 0) m.set(t.symbol, { ultimo: u, apertura: o, volumen: Number(t.quoteVolume) }); } if (m.size < D.activos.length * 0.8) throw new Error('respuesta incompleta'); m.hora = new Date().toISOString(); vivo = m; vivoError = null; } catch (e) { vivoError = e.message; if (/HTTP (418|429)/.test(e.message)) { pausaVivo = Date.now() + 600000; vivoError = 'Binance pide esperar; se volverá a intentar en diez minutos'; } } pintarEstado(); pintarCalor(); pintarTablaSectores(); pintarPreguntas(); if (!leyendoLibro) pintarLiquidez(); }

  /* ---------- montaje ---------- */
  function limites() { return el('section', { class: 'zp', id: 'limites' }, el('p', { class: 'kick' }, 'Antes de leer nada'), el('h2', null, 'Qué es esto y qué no'), el('ul', { class: 'ob-reglas' }, [
    ['Es contexto, no consejo. ', 'Aquí no hay señales de compra ni de venta, ni previsiones.'],
    ['La cesta son los mayores del día de la lectura. ', String(D.metodo.cesta).replace(/^Los ([0-9]+) mayores activos/, 'Se parte de los $1 mayores activos').replace('Son los mayores de HOY', 'Son los mayores del día de la lectura') + ' Tras las comprobaciones, en la lectura del ' + fd(String(D.leidoEn).slice(0, 10)) + ' quedan ' + D.activos.length + ' activos.'],
    ['Un solo mercado para los precios. ', 'Los precios y los libros de órdenes son de Binance. ' + D.metodo.series],
    ['Los sectores son una etiqueta de terceros. ', D.metodo.sectores],
    ['Lo que no hay gratis se dice. ', 'No existe histórico gratuito de la dominancia ni de la profundidad de los libros: el observatorio guarda su propia lectura, una al día' + (filasSerie().length ? ' (' + filasSerie().length + ' lecturas, del ' + fd(filasSerie()[0].dia) + ' al ' + fd(filasSerie()[filasSerie().length - 1].dia) + ').' : '.')],
    ['Las cifras las hace un programa. ', 'Sin IA. Los cálculos tienen pruebas y se contrastan con una segunda herramienta independiente sobre los mismos datos.'],
  ].map(([b, t]) => el('li', null, el('b', null, b), t))), el('details', { style: 'margin-top:10px' }, el('summary', { class: 'ob-nota', style: 'cursor:pointer' }, 'Activos que no entran en la cesta y por qué (' + D.excluidos.length + ')'), el('div', { class: 'ob-tw' }, el('table', { class: 'ob-t' }, el('tbody', null, D.excluidos.map((e) => el('tr', null, el('td', null, e.s, el('span', { class: 'n2' }, e.n || '')), el('td', { style: 'text-align:left;white-space:normal' }, e.motivo)))))))); }
  // la serie propia es un añadido: si no se puede leer, la página sigue y lo dice en su sitio
  const leeSerie = fetch('data/mercado-serie.json', { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : null)).then((j) => (j && j.version === 1 && Array.isArray(j.filas) ? j : null)).catch(() => null);
  fetch('data/mercado.json', { cache: 'no-cache' }).then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }).then((j) => leeSerie.then((q) => { SP = q; return j; })).then((j) => {
    if (!j || j.version !== 2 || !j.redes || !Array.isArray(j.redes.filas) || !Array.isArray(j.activos) || j.activos.length < 10 || !j.global || !j.stables) throw new Error('formato inesperado');
    D = j; pintarEstado(); pintarLectura(); pintarPreguntas(); pintarCalor();
    raiz.replaceChildren(estado, cajaLec, cajaPreg, capital(), calor(), liquidez(), sectores(), volatilidad(), desacoples(), limites());
    if (/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) raiz.before(el('div', { class: 'ob-aviso' }, el('b', null, 'Vista local de la fase 2, sin publicar. '), 'Los datos son reales. Están las cinco entregas: capital y mapa de calor, volatilidad, correlaciones y desacoples, liquidez y la lectura del día.'));
    if (location.hash.length > 1) { const destino = document.getElementById(decodeURIComponent(location.hash.slice(1))); if (destino) destino.scrollIntoView({ behavior: 'instant' }); }
    leerVivo(); setInterval(() => { if (!document.hidden) leerVivo(); }, 60000);
    leerEsperada(); setInterval(() => { if (!document.hidden) leerEsperada(); }, 300000);
  }).catch((e) => { raiz.replaceChildren(el('div', { class: 'ob-aviso' }, el('b', null, 'No se pudieron leer los datos del observatorio. '), 'Motivo: ' + e.message + '. No se muestra nada en su lugar.')); });
})();
