/* Zona 3 · pestaña «Cuánto cuesta vender»: ¿cuánto cuesta vender X dólares de cada token? TRON: por USDT en sun.io (V1–V4), simulado pool a pool. Otras redes (data/liquidez-redes.json): cotización de un agregador público.
   El importe se escribe a mano. Lee data/liquidez-sunswap.json, que prepara el publicador de EquipoIA leyendo la cadena (TronGrid) y simulando la venta con el mismo motor de la investigación
   «sun.io bajo el microscopio» (enteros exactos; contrastado con los cotizadores de los contratos). El fichero trae, para cada token, el coste de vender una cuadrícula de tamaños (de 100 $ a 50 M$);
   para el importe que escribes se interpola entre dos puntos de esa cuadrícula (assets/interp.js). Coste = comisión + deslizamiento de la curva. Sin IA. Si no hay fichero, la pestaña lo dice. */
(function () {
  const { el, n } = C;
  const raiz = document.getElementById('sunswap-raiz'); if (!raiz) return;
  const LIQ = window.LIQ; if (!LIQ) { raiz.replaceChildren(el('p', { class: 'muted' }, 'No se pudo cargar el cálculo de la pestaña.')); return; }
  const lee = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : v; } catch (e) { return d; } };
  const guarda = (k, v) => { try { localStorage.setItem(k, String(v)); } catch (e) { /* sin almacenamiento */ } };
  let importe = Number(lee('liq-importe', '1000000')) || 1000000, umbral = Number(lee('liq-umbral', '0.5')) || 0.5, datos = null, redes = null, abierto = new Set();
  // Otras redes (Ethereum, Base, Arbitrum, BNB Chain, Solana): data/liquidez-redes.json. Si no existe o falla, la ficha sigue funcionando solo con TRON.
  const cercano = (curva, usd) => { let m = null, d = Infinity; for (const p of curva) { const x = Math.abs(Math.log(p.usd / usd)); if (x < d) { d = x; m = p; } } return m; };
  const usd = (x) => (x == null || isNaN(x) ? '—' : n(x, x < 100 ? 2 : 0) + ' $');
  const corto = (x) => (x >= 1e6 ? n(x / 1e6, x >= 1e7 ? 0 : 1) + ' M$' : x >= 1e3 ? n(x / 1e3, x >= 1e5 ? 0 : 1) + ' mil $' : n(x) + ' $');
  const hace = (t) => { const h = (Date.now() - new Date(t).getTime()) / 36e5; return h < 1 ? 'hace menos de 1 hora' : h < 48 ? 'hace ' + n(Math.round(h)) + ' horas' : 'hace ' + n(Math.round(h / 24)) + ' días'; };
  const fh = (t) => new Date(t).toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
  const pct = (x) => (x < 0.1 ? n(x, 3) : x < 10 ? n(x, 2) : n(x, 1)) + ' %';
  const ext = (href, texto, cls) => el('a', { class: cls || 'addr', href, target: '_blank', rel: 'noopener', title: 'Se abre en otra pestaña' }, texto);

  // Tamaño máximo con coste ≤ u (%) a partir de la curva (interpolando en el logaritmo del tamaño); null si ni el menor tamaño lo cumple
  function maximo(curva, u) {
    let ult = -1; for (let i = 0; i < curva.length; i++) { const p = curva[i]; if (LIQ.cabe(p) && p.costePct <= u) ult = i; else if (LIQ.cabe(p)) break; else break; }
    if (ult < 0) return 0; const a = curva[ult], b = curva[ult + 1]; if (!b || !LIQ.cabe(b)) return a.usd;
    const t = (u - a.costePct) / (b.costePct - a.costePct); return Math.exp(Math.log(a.usd) + Math.max(0, Math.min(1, t)) * (Math.log(b.usd) - Math.log(a.usd)));
  }
  function veredicto(ev) { const s = LIQ.semaforo(ev, umbral, umbral * 4); return s; }
  const TXT = { verde: 'Sí', ambar: 'Caro', rojo: 'No' };

  // mini gráfico: coste frente al tamaño (escala de raíz del coste para ver bien los costes bajos), con el importe escrito y el límite aceptado
  function grafico(t, ev) {
    const W = 300, H = 92, pad = 6, c = t.curva, x0 = Math.log(c[0].usd), x1 = Math.log(c[c.length - 1].usd);
    const X = (u) => pad + (Math.log(u) - x0) / (x1 - x0) * (W - 2 * pad), Y = (p) => H - 16 - Math.sqrt(Math.min(100, Math.max(0, p)) / 100) * (H - 26);
    const ns = 'http://www.w3.org/2000/svg'; const mk = (tag, a) => { const e = document.createElementNS(ns, tag); for (const k in a) e.setAttribute(k, a[k]); return e; };
    const svg = mk('svg', { viewBox: '0 0 ' + W + ' ' + H, class: 'liq-graf', role: 'img', 'aria-label': 'Coste de vender frente al tamaño de la venta' });
    svg.append(mk('line', { x1: pad, y1: H - 16, x2: W - pad, y2: H - 16, class: 'ej' }));
    svg.append(mk('line', { x1: pad, y1: Y(umbral), x2: W - pad, y2: Y(umbral), class: 'lim' }));
    let d = ''; c.forEach((p) => { if (!LIQ.cabe(p)) return; d += (d ? 'L' : 'M') + X(p.usd).toFixed(1) + ' ' + Y(p.costePct).toFixed(1); }); svg.append(mk('path', { d, class: 'cur' }));
    if (importe >= c[0].usd && importe <= c[c.length - 1].usd) { svg.append(mk('line', { x1: X(importe), y1: 4, x2: X(importe), y2: H - 16, class: 'imp' })); if (ev && ev.estado === 'ok') svg.append(mk('circle', { cx: X(importe), cy: Y(ev.costePct), r: 3.5, class: 'pt' })); }
    [[c[0].usd, 'start'], [c[c.length - 1].usd, 'end']].forEach(([u, an]) => { const tx = mk('text', { x: X(u), y: H - 3, 'text-anchor': an, class: 'et' }); tx.textContent = corto(u); svg.append(tx); });
    const tl = mk('text', { x: W - pad, y: Y(umbral) - 3, 'text-anchor': 'end', class: 'et' }); tl.textContent = 'límite ' + n(umbral, 1) + ' %'; svg.append(tl);
    return svg;
  }
  function detalle(t, ev) {
    const caja = el('div', { class: 'liq-det' });
    const izq = el('div', null);
    if (!ev || ev.estado === 'fuera') izq.append(el('p', { class: 'muted' }, 'Importe fuera del rango calculado (de ' + usd(t.curva[0].usd) + ' a ' + usd(t.curva[t.curva.length - 1].usd) + ').'));
    else if (ev.estado === 'no-cabe') izq.append(el('p', null, el('b', null, 'No cabe entera. '), 'Hasta ' + (ev.desde ? usd(ev.desde) : 'el menor tamaño probado') + ' se puede vender; con ' + usd(ev.hasta) + ' ya no hay liquidez suficiente en el rango de precios leído (o el mercado la cobra a un precio absurdo).'));
    else {
      izq.append(el('p', null, el('b', null, 'Vendes ' + usd(importe) + ' de ' + t.simbolo + ' y recibes ' + usd(ev.salidaUsdt) + ' (coste ' + pct(ev.costePct) + '). ')));
      if (ev.salidaUsdt > importe * 1.00005) izq.append(el('p', { class: 'muted' }, 'Recibes algo más que el valor de referencia porque uno de los mercados paga un poco por encima del precio del mercado más profundo (diferencia de precio entre mercados); el coste se muestra como 0.'));
      izq.append(el('p', null, el('b', null, 'Ruta: '), ev.ruta === 'directa' ? 'directamente token → USDT' : 'en dos saltos, token → TRX/WTRX → USDT'));
      const filas = (ev.partes || []).map((p) => { const m = datos.mercados[p[0]]; const quien = m.version === 'V4' ? 'V4 ' + m.par : m.version + ' ' + m.par; const enlace = m.version === 'V4' ? null : ext('https://tronscan.org/#/contract/' + m.direccion, quien); return el('li', null, (p[2] ? 'salto ' + p[2] + ': ' : '') + n(p[1] * 100, p[1] < 0.1 ? 1 : 0) + ' % en ', enlace || quien, ' ', el('span', { class: 'muted' }, '(comisión ' + n(m.comisionPpm / 1e4, 2) + ' %, capital el 11-nov ' + corto(m.capital11nov) + ')')); });
      izq.append(el('ul', { class: 'liq-partes' }, filas));
      if (!ev.exacto) izq.append(el('p', { class: 'muted' }, 'Coste interpolado entre dos tamaños calculados (error medido: menos de 0,02 puntos con costes de hasta el 5 %).'));
    }
    izq.append(el('p', { class: 'muted' }, 'Precio de referencia: ' + n(t.precioReferenciaUsdt, t.precioReferenciaUsdt < 0.001 ? 9 : t.precioReferenciaUsdt < 1 ? 5 : 3) + ' USDT por ' + t.simbolo + ' (el del mercado más profundo). Token: ', ext('https://tronscan.org/#/token20/' + t.direccion, t.direccion.slice(0, 6) + '…' + t.direccion.slice(-4))));
    caja.append(izq, grafico(t, ev)); return caja;
  }

  function detalleRed(red, t, ev) {
    const caja = el('div', { class: 'liq-det' });
    const izq = el('div', null);
    if (!ev || ev.estado === 'fuera') izq.append(el('p', { class: 'muted' }, t.sinLeer && t.sinLeer.length && importe <= Math.max(...t.sinLeer) && importe >= t.curva[0].usd ? 'En esta lectura no se pudo leer este importe (algún servicio no contestó a tiempo); se reintenta en la siguiente. Importes leídos: de ' + usd(t.curva[0].usd) + ' a ' + usd(t.curva[t.curva.length - 1].usd) + '.' : 'Importe fuera del rango calculado (de ' + usd(t.curva[0].usd) + ' a ' + usd(t.curva[t.curva.length - 1].usd) + ').'));
    else if (ev.estado === 'no-cabe') izq.append(el('p', null, el('b', null, 'No cabe entera. '), 'Hasta ' + (ev.desde ? usd(ev.desde) : 'el menor tamaño probado') + ' hay salida; con ' + usd(ev.hasta) + ' ya no hay ruta que pierda menos de un 90 % (o los servicios consultados dicen que ese importe no se puede vender).'));
    else {
      izq.append(el('p', null, el('b', null, 'Vendes ' + usd(importe) + ' de ' + t.simbolo + ' y recibes ' + usd(ev.salidaUsdt) + ' ' + red.estable.simbolo + ' (coste ' + pct(ev.costePct) + '). ')));
      if (ev.salidaUsdt > importe * 1.00005) izq.append(el('p', { class: 'muted' }, 'Recibes algo más que el valor de referencia: el servicio encuentra un precio algo mejor que el de DefiLlama; el coste se muestra como 0.'));
      const pc = cercano(t.curva, importe), cons = (nombre) => LIQURL.FUENTES[nombre](red, { direccion: t.direccion, decimales: t.decimales }, pc.bruto);
      if (pc && pc.fuente) {
        const lista = [[pc.fuente, pc.salidaUsdt, true]].concat(Object.entries(pc.otras || {}).map(([k, v]) => [k, v, false]));
        izq.append(el('p', { class: 'muted' }, 'Lo que devolvía cada servicio con ' + usd(pc.usd) + ' (el importe calculado más cercano al tuyo; pulsa para ver la consulta tal como la pide esta página):'),
          el('ul', { class: 'liq-partes' }, lista.map(([k, v, mejor]) => el('li', null, v == null ? k + ': sin cotización' : [ext(cons(k), k), ' devolvía ' + usd(v) + (mejor ? ' (la mejor, la que se usa)' : '')]))));
        if (pc.partes && pc.partes.length) izq.append(el('p', { class: 'muted' }, 'Dónde vende ' + pc.fuente + ' la moneda (el primer salto de cada camino, aproximado; los nombres son los del propio servicio y pueden ser creadores de mercado privados, no solo pools):'), el('ul', { class: 'liq-partes' }, pc.partes.map((p) => el('li', null, n(p[1] * 100, p[1] < 0.1 ? 1 : 0) + ' % en ' + p[0]))));
      }
      if (!ev.exacto) izq.append(el('p', { class: 'muted' }, 'Coste interpolado entre dos importes calculados.'));
    }
    if (t.generado) izq.append(el('p', { class: 'liq-aviso' }, 'Los datos de esta moneda son de ' + hace(t.generado) + ' (' + fh(t.generado) + '): la lectura más reciente dice que perdió su mercado y se espera a la siguiente para confirmarlo.'));
    izq.append(el('p', { class: 'muted' }, 'Valor de referencia: 1 ' + t.simbolo + ' = ' + n(t.precioReferencia, t.precioReferencia < 0.001 ? 9 : t.precioReferencia < 1 ? 5 : 2) + ' $ (', ext(LIQURL.precios(red, [t.direccion]), 'DefiLlama'), '). Token: ', ext(red.explorador.url + t.direccion, t.direccion.slice(0, 6) + '…' + t.direccion.slice(-4)), ' en ' + red.explorador.nombre + '.'));
    caja.append(izq, grafico(t, ev)); return caja;
  }

  // Un grupo = una red. TRON usa el cálculo pool a pool de siempre; las demás, la mejor cotización de agregadores públicos independientes (cada red con su fecha de lectura).
  function grupos() {
    const g = [{ clave: 'tron', titulo: 'TRON', sub: 'sun.io (V1–V4) · se simula pool a pool · se vende por USDT', tokens: datos.tokens, tron: true, leido: datos.generado }];
    if (redes) for (const r of redes.redes) {
      const L = r.lecturas || {}, caidas = r.fuentesCaidas || [], vivas = r.fuentes.filter((x) => !caidas.includes(x));
      let quien = vivas.length > 1 ? 'la mejor cotización de ' + vivas.join(' y ') : 'cotización de ' + vivas.join(' y ');
      const parciales = vivas.filter((x) => L[x] && L[x].error > 0).map((x) => x + ' respondió en ' + n(L[x].ok + L[x].sinruta) + ' de ' + n(L[x].total) + ' consultas');
      if (caidas.length) quien += ' (' + caidas.join(', ') + ' no respondió)'; if (parciales.length) quien += ' (' + parciales.join('; ') + ')';
      g.push({ clave: r.id, titulo: r.nombre, sub: quien + ' · se vende por ' + r.estable.simbolo, tokens: r.tokens, red: r, leido: r.generado });
    }
    return g;
  }
  function pintaTabla() {
    const cuerpo = el('tbody');
    for (const g of grupos()) {
      const horas = (Date.now() - new Date(g.leido).getTime()) / 36e5, viejo = horas > 4 || (g.red && g.red.heredado);
      cuerpo.append(el('tr', { class: 'liq-grupo' }, el('th', { colspan: '6', scope: 'colgroup' }, el('b', null, g.titulo), el('span', null, g.sub + ' · leído ' + hace(g.leido)))));
      if (viejo) cuerpo.append(el('tr', { class: 'liq-grupo-aviso' }, el('td', { colspan: '6' }, el('p', { class: 'liq-aviso' }, 'Atención: los datos de ' + g.titulo + ' son de ' + hace(g.leido) + ' (' + fh(g.leido) + ')' + (g.red && g.red.heredado ? '; la última lectura de esta red no fue válida y se conserva la anterior.' : '; el monitor no se ha actualizado desde entonces.')))));
      const filas = g.tokens.map((t) => { const sin = t.sinMercado || !t.curva.length; const ev = sin ? null : LIQ.evaluar(t.curva, importe); const nd = !!(ev && ev.estado === 'fuera' && t.sinLeer && t.sinLeer.length && importe >= t.curva[0].usd && importe <= Math.max(...t.sinLeer)); return { t, ev, sin, nd, s: sin ? 'rojo' : veredicto(ev), max: sin ? 0 : maximo(t.curva, umbral) }; });
      filas.sort((a, b) => { const ca = a.sin || !a.ev || a.ev.estado !== 'ok' ? Infinity : a.ev.costePct, cb = b.sin || !b.ev || b.ev.estado !== 'ok' ? Infinity : b.ev.costePct; return ca === cb ? a.t.simbolo.localeCompare(b.t.simbolo) : ca - cb; });
      for (const f of filas) {
        const { t, ev } = f, clave = g.clave + ':' + t.simbolo, ab = abierto.has(clave);
        const res = f.sin ? el('span', { class: 'liq-b rojo' }, 'No') : f.nd ? el('span', { class: 'liq-b nd', title: 'Esta lectura no pudo leer este importe' }, 'Sin dato') : el('span', { class: 'liq-b ' + f.s }, TXT[f.s]);
        const coste = f.sin ? 'sin mercado suficiente' : !ev || ev.estado === 'fuera' ? '—' : ev.estado === 'no-cabe' ? 'no cabe' : pct(ev.costePct);
        const recibes = f.sin || !ev || ev.estado !== 'ok' ? '—' : usd(ev.salidaUsdt);
        let pcRuta = null; if (!g.tron && ev && ev.estado === 'ok') pcRuta = cercano(t.curva, importe);
        const ruta = f.sin ? 'Solo hay mercados muy pequeños' : !ev || ev.estado !== 'ok' ? '—'
          : g.tron ? (ev.ruta === 'directa' ? 'directa' : 'dos saltos') + ' · ' + (ev.partes || []).filter((p) => !p[2] || p[2] === 1).map((p) => datos.mercados[p[0]].version).filter((v, i, a) => a.indexOf(v) === i).join('+')
          : !pcRuta || !(pcRuta.partes || []).length ? 'agregador' : pcRuta.partes[0][0] + ' (' + n(pcRuta.partes[0][1] * 100, 0) + ' %)' + (pcRuta.partes.length > 1 ? ' + ' + (pcRuta.partes.length - 1) + ' más' : '');
        const tr = el('tr', { class: 'liq-fila' + (ab ? ' abierta' : ''), tabindex: '0', 'aria-expanded': ab ? 'true' : 'false', title: 'Pulsa para ver los mercados y la curva' },
          el('td', { class: 'liq-tok' }, el('b', null, t.simbolo)), el('td', null, res), el('td', { class: 'num' }, coste), el('td', { class: 'num' }, recibes), el('td', { class: 'liq-ruta' }, ruta), el('td', { class: 'num' }, f.sin ? '—' : (f.max <= 0 ? 'menos de ' + usd(t.curva[0].usd) : usd(Math.round(f.max)))));
        const alterna = () => { if (abierto.has(clave)) abierto.delete(clave); else abierto.add(clave); pinta(); };
        tr.addEventListener('click', alterna); tr.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); alterna(); } });
        cuerpo.append(tr);
        if (ab) cuerpo.append(el('tr', { class: 'liq-detf' }, el('td', { colspan: '6' }, f.sin
          ? el('p', { class: 'muted' }, g.tron ? 'Ningún mercado de sun.io admite vender 1.000 $ de ' + t.simbolo + ' con menos de un 10 % de coste, ni con USDT ni con TRX. Cantidades pequeñas sí pueden venderse, perdiendo parte.' : 'Ninguna de las rutas que ofrecen los servicios consultados admite vender 1.000 $ de ' + t.simbolo + ' con menos de un 10 % de coste. Cantidades pequeñas sí pueden venderse, perdiendo parte.')
          : g.tron ? detalle(t, ev) : detalleRed(g.red, t, ev))));
      }
    }
    return el('div', { class: 'liq-caja' }, el('table', { class: 'liq-tabla' }, el('thead', null, el('tr', null, el('th', null, 'Token'), el('th', null, '¿Cabe?'), el('th', { class: 'num' }, 'Coste de vender'), el('th', { class: 'num' }, 'Recibirías'), el('th', null, 'Ruta'), el('th', { class: 'num' }, 'Máximo con coste ≤ ' + n(umbral, 1) + ' %'))), cuerpo));
  }

  function pinta() {
    if (!datos) return;
    const inp = el('input', { id: 'liq-importe', name: 'importe', inputmode: 'decimal', autocomplete: 'off', value: n(importe), 'aria-label': 'Importe a vender en dólares' });
    const aplica = () => { const v = Number(String(inp.value).replace(/\./g, '').replace(',', '.').replace(/[^0-9.]/g, '')); if (v > 0) { importe = v; guarda('liq-importe', v); } else { inp.value = n(importe); return; } pinta(); };
    inp.addEventListener('change', aplica); inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); aplica(); } });
    const rapidos = [1e4, 1e5, 1e6, 1e7].map((v) => el('button', { type: 'button', class: 'liq-q' + (v === importe ? ' on' : ''), onclick: () => { importe = v; guarda('liq-importe', v); pinta(); } }, corto(v)));
    const sel = el('select', { id: 'liq-umbral', 'aria-label': 'Coste máximo que acepto' }, [0.1, 0.5, 1, 2, 5].map((v) => el('option', { value: String(v), selected: v === umbral ? 'selected' : null }, n(v, 1) + ' %')));
    sel.addEventListener('change', () => { umbral = Number(sel.value); guarda('liq-umbral', umbral); pinta(); });
    const mn = datos.tamanosUsd, mr = redes ? redes.tamanosUsd : null; const fuera = importe < mn[0] || importe > mn[mn.length - 1], fueraR = !!mr && (importe < mr[0] || importe > mr[mr.length - 1]);
    raiz.replaceChildren(...[
      el('div', { class: 'liq-cab' }, el('h3', null, '¿Cuánto cuesta vender?'), el('p', { class: 'sub' }, 'Escribe cuántos dólares quieres vender de cada token y lo cambiamos por dólares digitales (USDT en TRON, USDC en las demás redes). Calculamos cuánto perderías por la comisión y por el deslizamiento del precio, repartiendo la venta entre los mercados donde sale mejor. Las redes salen una debajo de otra.')),
      el('form', { class: 'liq-form', onsubmit: (e) => e.preventDefault() }, el('label', null, 'Importe a vender (USD)', inp), el('div', { class: 'liq-qs', role: 'group', 'aria-label': 'Importes habituales' }, rapidos), el('label', null, 'Coste máximo que acepto', sel)),
      fuera ? el('p', { class: 'liq-aviso' }, 'El cálculo de TRON cubre de ' + usd(mn[0]) + ' a ' + usd(mn[mn.length - 1]) + '. Para ese importe no hay dato.') : null,
      fueraR ? el('p', { class: 'liq-aviso' }, 'El cálculo de las otras redes cubre de ' + usd(mr[0]) + ' a ' + usd(mr[mr.length - 1]) + '. Para ese importe no hay dato.') : null,
      pintaTabla(),
      el('p', { class: 'liq-pie' }, 'TRON: leído el ' + fh(datos.generado) + ' (' + hace(datos.generado) + '), bloque ' + n(datos.bloque.n) + '.' + (redes ? ' Cada otra red lleva bajo su nombre la fecha de su lectura.' : '') + ' «Sí»: cuesta hasta tu límite; «Caro»: hasta cuatro veces tu límite; «No»: más, o no cabe entero. El monitor relee cada hora y renueva esta página cuando cambia algún veredicto o, como mucho, cada 3 horas.'),
      el('details', { class: 'liq-met' }, el('summary', null, 'Cómo se calcula y qué no dice'),
        el('ul', null,
          el('li', null, el('b', null, 'TRON: es una simulación, no una venta real. '), 'Se lee el estado de cada mercado (reservas en V1 y V2; precio, liquidez y mapa de ticks en V3 y V4) y se calcula, con enteros exactos, lo que daría vender ese importe. El mismo motor reprodujo los cotizadores oficiales de los contratos en ' + (datos.validacion ? datos.validacion : 'la comparación del día') + '.'),
          el('li', null, el('b', null, 'Coste = comisión + deslizamiento. '), 'No incluye la energía/gas de TRON ni las aprobaciones, ni lo que cambie el mercado entre que miras y que operas.'),
          el('li', null, el('b', null, 'El importe se valora al precio del mercado más profundo. '), 'Para vender «1 M$ de JST» se vende la cantidad de JST que valía 1 M$ a ese precio; lo que recibes es lo que devuelve la curva.'),
          el('li', null, el('b', null, 'TRON: dos rutas. '), 'Directa (token → USDT, repartida entre los mercados token/USDT) y de dos saltos (token → TRX/WTRX → USDT). Se muestra la que más da; una mezcla de las dos podría dar algo más. WTRX y TRX se tratan como equivalentes 1 a 1 (envolver y desenvolver no tiene coste de mercado; sí algo de energía).'),
          el('li', null, el('b', null, 'Capital no es liquidez vendible. '), 'Un mercado puede tener millones depositados fuera del rango de precios actual y no admitir una venta: aquí cuenta lo que realmente absorbe la venta.'),
          el('li', null, el('b', null, 'Otras redes: cotizaciones, no una simulación propia. '), 'En Ethereum, Base, Arbitrum y BNB Chain se pregunta a dos agregadores independientes, ParaSwap y KyberSwap, y para cada importe se usa el que más devuelve (en el detalle se ven las dos cifras). En Solana solo a Jupiter, el único agregador libre que la cubre. Un agregador busca la mejor ruta entre decenas de plataformas (Uniswap, Curve, PancakeSwap, Aerodrome, Orca, Raydium, Meteora…): por eso esas plataformas no se suman a él. Los nombres del reparto son los que da el propio servicio y pueden incluir creadores de mercado privados.'),
          el('li', null, el('b', null, 'Referencia y comprobaciones. '), 'El importe se valora al precio de DefiLlama. Si los propios agregadores valoran lo que entregas más de un 25 % distinto, esa red no se publica. Si una red falla, se conserva su lectura anterior con su fecha (sale un aviso bajo su nombre). Cada cifra enlaza a la consulta exacta que hizo la página.'),
          el('li', null, el('b', null, 'Límites en las otras redes. '), 'Solo cuenta la compraventa de la moneda (no mercados de futuros ni libros de órdenes) y no se contrasta con los contratos como en TRON. Es una cotización de ese momento, no una promesa de ese precio. Un solo agregador puede quedarse corto con importes enormes: el 16-dic, con 10 M$ de WETH en Arbitrum, ParaSwap daba 3,3 M$ y KyberSwap 4,4 M$. Si un servicio no contesta a un importe, sale «Sin dato» (no «No») y se reintenta en la siguiente lectura; a un servicio que dice que con 10.000 $ o más no hay ruta, no se le preguntan los importes mayores.'),
          el('li', null, el('b', null, 'Cuánto se equivoca la interpolación y cuánto se mueve el mercado. '), 'Hay 13 importes entre 100 $ y 10 M$ y, para el que escribes, se interpola entre los dos más cercanos. Medido el 16-dic con 36 importes intermedios (20 mil, 150 mil y 2 M$ en 12 monedas) frente a una lectura nueva: con costes menores del 5 %, diferencia mediana de 0,15 puntos (el 90 % de los casos, menos de 0,4; máximo 1,4); con costes altos pudo pasar de 3 puntos (máximo 6,9). Esa comparación incluye lo que se mueve el mercado en unos 15 minutos: dos lecturas completas con 20 minutos de diferencia difieren, en costes menores del 5 %, 0,15 puntos de mediana (máximo 1,5). Por eso, por debajo de un 0,3 % las diferencias entre monedas o entre redes no son significativas.'),
          el('li', null, el('b', null, 'TRON: límites. '), 'Mapa de ticks leído en una ventana alrededor del precio actual (60 palabras del bitmap a cada lado); lo que quede fuera cuenta como «no cabe». Mercados con hooks que alteran el intercambio, y mercados con menos de 200 $, no se incluyen.')),
          el('p', null, 'Método completo en el informe ', el('a', { href: 'doc.html?f=investigacion/docs/SUNSWAP-INFORME-FINAL-2026-11-12.md#8-profundidad-y-eficiencia' }, 'sun.io bajo el microscopio (apartado 8)'), '. Nada de esto es consejo de inversión.'))].filter(Boolean));
  }
  fetch('data/liquidez-sunswap.json', { cache: 'no-cache' }).then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }).then((d) => { datos = d; pinta(); return fetch('data/liquidez-redes.json', { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : null)).then((x) => { if (x && Array.isArray(x.redes)) { redes = x; pinta(); } }).catch(() => { /* sin otras redes: la ficha sigue con TRON */ }); })
    .catch((e) => raiz.replaceChildren(el('p', { class: 'muted' }, 'Todavía no hay datos del monitor (' + e.message + '). Se publican cuando el publicador de EquipoIA los lee de la cadena.')));
})();
