/* Página «¿Qué rango pongo en mi pool?»: lee los cierres diarios (pares-datos.js), calcula (pares-calc.js) y dibuja. Sin IA y sin guardar nada. */
(() => {
  'use strict';
  const el = C.el, P = window.PARES, D = window.PARESDATOS, G = window.PARESPOOLS;
  const $ = (id) => document.getElementById(id);
  const nf = (d) => new Intl.NumberFormat('es-ES', { maximumFractionDigits: d, minimumFractionDigits: d, useGrouping: 'always' });
  const n0 = nf(0), n2 = nf(2);
  const pc = (x, d = 1) => (x == null ? '—' : nf(d).format(x * 100) + ' %');
  const sg = (x, d = 1) => (x == null ? '—' : (x > 0 ? '+' : '') + pc(x, d));
  const c2 = (x) => (x == null ? '—' : n2.format(x));
  const precio = (x) => new Intl.NumberFormat('es-ES', { maximumSignificantDigits: 6, useGrouping: 'always' }).format(x);
  const dia = (iso) => (iso ? iso.split('-').reverse().join('/') : '—');
  const dias = (n) => n0.format(n) + (n === 1 ? ' día' : ' días');
  const veces = (x) => nf(1).format(x) + '×';

  let indice = null, estudio = null, datos = null, banda = 35, umbral = 0.9, tablaDias = null, detDias = null, turno = 0;
  const graficos = [];
  const poolsLeidos = new Map(), volumenLeido = new Map();
  let grafPool = null, poolPedido = null;
  const nombres = () => datos.a.simbolo + '/' + datos.b.simbolo;

  function estado(texto, error) { const e = $('pr-estado'); e.textContent = texto || ''; e.className = 'pr-estado' + (error ? ' error' : ''); }
  function grafico(lienzo, cfg) { const g = new Chart(lienzo, cfg); graficos.push(g); return g; }
  function lienzo(clase, etiqueta) { const c = el('canvas', { role: 'img', 'aria-label': etiqueta }); return { caja: el('div', { class: clase }, c), c }; }
  const ejeFechas = () => ({ ticks: { maxTicksLimit: 8, maxRotation: 0, callback(v) { return dia(this.getLabelForValue(v)); } }, grid: { display: false } });
  const tabla = (cabeza, filas) => el('div', { class: 'pr-sc' }, el('table', { class: 't' }, el('thead', null, el('tr', null, cabeza.map((c, i) => el('th', { style: i ? 'text-align:right' : null }, c)))), el('tbody', null, filas.map((f) => el('tr', null, f.map((v, i) => el('td', { class: i ? 'n' : null }, v)))))));
  // una fecha que se pulsa: lleva a su fila en los datos día a día
  const enDatos = (iso) => (iso ? el('button', { type: 'button', class: 'pr-link', title: 'Ver ese día en los datos', onclick: () => verDia(iso) }, dia(iso)) : '—');
  function verDia(iso) {
    detDias.open = true;
    const q = detDias.querySelector('input.q'); q.value = iso; q.dispatchEvent(new Event('input'));
    detDias.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  const ir = (id) => $(id).scrollIntoView({ behavior: 'smooth', block: 'start' });
  const kpi = (titulo, valor, nota, alPulsar) => el('button', { type: 'button', class: 'kpi pr-kpi', style: 'text-align:left;font:inherit;color:inherit', onclick: alPulsar }, el('div', { class: 'kl' }, titulo), el('div', { class: 'kv' }, valor), el('div', { class: 'kn' }, nota));

  /* ---------- datos usados ---------- */
  function seccionDatos() {
    const al = estudio.al;
    const enlaces = (l) => l.urls.map((u, i) => [i ? ' · ' : '', el('a', { href: u, target: '_blank', rel: 'noopener' }, 'respuesta' + (l.urls.length > 1 ? ' ' + (i + 1) : ''))]);
    const linea = (l) => el('li', null, el('strong', null, l.nombre === l.simbolo ? l.simbolo : l.nombre + ' (' + l.simbolo + ')'), ' — ' + l.fuente + ', ' + l.detalle + '. ', l.urls.length ? ['En bruto: ', enlaces(l)] : null,
      l.descartados ? ' Precios descartados por estar leídos lejos de la medianoche: ' + l.descartados + '.' : null,
      l.otros && l.otros.length ? [' Hay otras monedas con ese símbolo: ', l.otros.map((o, i) => [i ? ', ' : '', el('button', { type: 'button', class: 'pr-link', onclick: () => cambiarMoneda(l, 'coingecko:' + o.id) }, o.nombre)])] : null);
    return el('section', { class: 'panel pr-sec', id: 'pr-datos' },
      el('h2', null, 'Datos usados'),
      el('p', { class: 'sub' }, 'Cierres diarios (UTC) del ' + dia(al.desde) + ' al ' + dia(al.hasta) + ': ' + dias(al.n) + ' con dato de las dos' + (al.faltan.length ? '; ' + dias(al.faltan.length) + ' sin dato de alguna, que se quedan en blanco (no se rellenan).' : ', sin huecos.')),
      datos.motivo ? el('p', { class: 'sub' }, datos.motivo + ': las dos se leen de DefiLlama, para que la fuente sea la misma.') : null,
      el('ul', { class: 'pr-frases' }, linea(datos.a), linea(datos.b)),
      estudio.suficiente ? null : el('p', { class: 'pr-estado error' }, 'Hay menos de ' + P.MIN_DIAS + ' días en común: se enseñan las cifras, pero no se recomienda ninguna banda.'));
  }
  function cambiarMoneda(lado, id) { const f = $('pr-form'); const campo = lado === datos.a ? f.a : f.b; campo.value = id; estudiar(); }

  /* ---------- qué banda elegir ---------- */
  function seccionElegir() {
    const caja = el('section', { class: 'pr-sec', id: 'pr-elegir' });
    const pintar = () => {
      const bs = estudio.bandas, c = P.conclusiones(bs, estudio.robustez, { umbral });
      const r = estudio.ratio, de = (p) => bs.find((b) => b.pct === p);
      const e90 = (p) => estudio.robustez.find((x) => x.pct === p).horizontes.find((h) => h && h.horizonte === 90);
      const tarjeta = (titulo, pct, vacio) => {
        if (pct == null) return el('div', { class: 'pr-card', style: 'cursor:default' }, el('span', { class: 't' }, titulo), el('span', { class: 'b' }, '—'), el('span', { class: 'l' }, vacio));
        const b = de(pct), l = P.limites(r.ultimo, pct), h = e90(pct);
        return el('button', { type: 'button', class: 'pr-card' + (pct === banda ? ' on' : ''), onclick: () => { elegir(pct); ir('pr-ratio'); } },
          el('span', { class: 't' }, titulo), el('span', { class: 'b' }, '±' + pct + ' %'),
          el('span', { class: 'l' }, pc(b.pctDentro, 2) + ' de los días dentro · ' + b.salidas + (b.salidas === 1 ? ' salida' : ' salidas')),
          el('span', { class: 'l' }, 'Eficiencia de capital ' + veces(b.eficiencia)),
          h ? el('span', { class: 'l' }, 'Entrando cualquier día, 90 días sin salirse: ' + pc(h.sinSalir, 0) + ' de las veces') : null,
          el('span', { class: 'p' }, 'Centrada en el último cierre (' + dia(estudio.al.hasta) + '):', el('br'), el('strong', null, precio(l.min) + ' – ' + precio(l.max)), ' ' + datos.b.simbolo + ' por ' + datos.a.simbolo, el('br'), 'Si tu pool lo muestra al revés: ', el('strong', null, precio(1 / l.max) + ' – ' + precio(1 / l.min)), ' ' + datos.a.simbolo + ' por ' + datos.b.simbolo));
      };
      const frases = [];
      frases.push(el('li', null, 'La banda más ajustada que ', el('strong', null, 'no se habría salido nunca'), ' en este periodo es de ', el('strong', null, '±' + pc(r.bandaSinSalir)), ' (está calculada mirando hacia atrás: se ajusta a lo que ya pasó).'));
      if (c.eficiente === c.permanencia) frases.push(el('li', null, 'Con esta pareja y este periodo, la banda más estrecha de la lista ya es la que más días estuvo dentro: partiendo del primer día no hubo que elegir entre eficiencia y permanencia.'));
      if (r.bandaSinSalir < 0.1) frases.push(el('li', null, 'El ratio se movió muy poco: todas las bandas de la lista son ', el('strong', null, 'mucho más anchas de lo necesario'), ' para esta pareja.'));
      const cor = estudio.correlacion.pearson;
      if (cor != null && cor >= 0.7 && Math.max(Math.abs(r.maximo.desviacion), Math.abs(r.minimo.desviacion)) >= 0.2) frases.push(el('li', null, 'Ojo: la correlación es alta (' + c2(cor) + ') y aun así el ratio se alejó ' + pc(Math.max(Math.abs(r.maximo.desviacion), Math.abs(r.minimo.desviacion))) + ' del inicial. Moverse juntas no es mantener el ratio.'));
      frases.push(el('li', null, 'El pasado no garantiza que el ratio se comporte igual. Aquí no se cuentan comisiones ganadas, pérdida impermanente ni el coste de recolocar la posición.'));
      const sel = el('select', { 'aria-label': 'Días dentro que exige la banda equilibrada', onchange: (ev) => { umbral = Number(ev.target.value); pintar(); } }, [0.8, 0.85, 0.9, 0.95, 1].map((v) => el('option', { value: v, selected: v === umbral }, Math.round(v * 100) + ' %')));
      caja.replaceChildren(
        el('h2', null, 'Qué banda elegir'),
        el('p', { class: 'sub' }, 'Cuatro reglas fijas sobre las diez bandas. Para la equilibrada, exijo estar dentro al menos el ', sel, ' de los días. La conservadora no puede haberse salido nunca y, además, entrando cualquier otro día tiene que haber aguantado 90 días sin salirse al menos 9 de cada 10 veces.'),
        estudio.suficiente ? el('div', { class: 'pr-elige' },
          tarjeta('La más eficiente (la más estrecha, por fórmula)', c.eficiente),
          tarjeta('La que más tiempo estuvo dentro (la más estrecha de las que empatan)', c.permanencia),
          tarjeta('Equilibrio: la más estrecha con al menos el ' + Math.round(umbral * 100) + ' % de los días dentro', c.equilibrio, 'Ninguna de las diez llega a ese porcentaje.'),
          tarjeta('Conservadora, para medio y largo plazo', c.conservadora, c.sinDatosConservador ? 'No hay datos suficientes para probar entradas a 90 días.' : 'Ninguna de las diez cumple las dos condiciones.')
        ) : el('p', { class: 'pr-estado error' }, 'Menos de ' + P.MIN_DIAS + ' días en común: no se elige banda.'),
        el('ul', { class: 'pr-frases' }, frases));
    };
    caja.repintar = pintar; pintar();
    return caja;
  }

  /* ---------- 1 · el ratio ---------- */
  let grafRatio = null;
  function seccionRatio() {
    const al = estudio.al, r = estudio.ratio;
    const chips = el('div', { class: 'pr-chips', id: 'pr-chips' }, el('span', { class: 'hint', style: 'margin:0' }, 'Banda dibujada:'), P.BANDAS.map((p) => el('button', { type: 'button', 'data-p': p, onclick: () => elegir(p) }, '±' + p + ' %')));
    const g = lienzo('pr-graf', 'Ratio ' + nombres() + ' día a día, con los límites de la banda elegida');
    const v = lienzo('pr-graf baja', 'Volatilidad del ratio en ventanas de 30 días');
    const sec = el('section', { class: 'pr-sec', id: 'pr-ratio' },
      el('h2', null, '1 · El ratio ' + nombres()),
      el('p', { class: 'sub' }, 'Precio de ' + datos.a.simbolo + ' dividido por el de ' + datos.b.simbolo + '. Es lo que decide si la posición está dentro o fuera. Ratio inicial (' + dia(al.desde) + '): ' + precio(r.inicial) + '; último (' + dia(al.hasta) + '): ' + precio(r.ultimo) + '.'),
      el('div', { class: 'panel' }, chips, g.caja, el('p', { class: 'hint' }, 'En rojo, los días fuera de la banda. Pulsa un punto para ver ese día en los datos.')),
      el('div', { class: 'kpis' },
        kpi('Cambio de principio a fin', sg(r.cambioTotal), 'del ' + dia(al.desde) + ' al ' + dia(al.hasta), () => verDia(al.hasta)),
        kpi('Máxima desviación al alza', sg(r.maximo.desviacion), 'frente al inicial · ' + dia(r.maximo.fecha), () => verDia(r.maximo.fecha)),
        kpi('Máxima desviación a la baja', sg(r.minimo.desviacion), 'frente al inicial · ' + dia(r.minimo.fecha), () => verDia(r.minimo.fecha)),
        kpi('Mayor subida acumulada', sg(r.subidaAcumulada.cambio), 'del ' + dia(r.subidaAcumulada.desde) + ' al ' + dia(r.subidaAcumulada.hasta), () => verDia(r.subidaAcumulada.hasta)),
        kpi('Mayor bajada acumulada', sg(r.caidaAcumulada.cambio), 'del ' + dia(r.caidaAcumulada.desde) + ' al ' + dia(r.caidaAcumulada.hasta), () => verDia(r.caidaAcumulada.hasta)),
        kpi('Volatilidad del ratio', pc(r.volatilidad), 'anualizada, todo el periodo', () => ir('pr-vol')),
        kpi('Variación de un día', pc(r.variacion.mediaAbs, 2), 'de media (en cualquier sentido)', () => verDia('')),
        r.variacion.mayorSubida ? kpi('Mejor día', sg(r.variacion.mayorSubida.cambio), dia(r.variacion.mayorSubida.fecha), () => verDia(r.variacion.mayorSubida.fecha)) : null,
        r.variacion.mayorBajada ? kpi('Peor día', sg(r.variacion.mayorBajada.cambio), dia(r.variacion.mayorBajada.fecha), () => verDia(r.variacion.mayorBajada.fecha)) : null),
      el('div', { class: 'panel', id: 'pr-vol' }, el('h3', { style: 'margin:0 0 4px' }, '¿Cuándo se movió más? Volatilidad de los 30 días anteriores'), v.caja,
        r.corteAgitado != null ? el('p', { class: 'hint' }, 'Periodos agitados (por encima de ' + pc(r.corteAgitado) + ', el quinto más movido del periodo): ', r.agitados.slice().sort((a, b) => b.pico - a.pico).slice(0, 4).map((x, i) => [i ? '; ' : '', 'del ', enDatos(x.desde), ' al ', enDatos(x.hasta), ' (hasta ' + pc(x.pico) + ')']), '.') : el('p', { class: 'hint' }, 'No hay datos suficientes para marcar periodos agitados.')),
      el('div', { class: 'panel', style: 'margin-top:12px' }, el('h3', { style: 'margin:0 0 4px' }, 'Cambios de tendencia'), el('p', { class: 'hint', style: 'margin:0 0 8px' }, 'Un tramo termina cuando el ratio se da la vuelta un 15 % o más desde su extremo.'),
        tabla(['Desde', 'Hasta', 'Cambio del ratio', 'Días'], r.tramos.map((t) => [enDatos(t.desde), t.enCurso ? [enDatos(t.hasta), ' (sin terminar)'] : enDatos(t.hasta), sg(t.cambio), n0.format(t.dias)]))));
    sec.montar = () => {
      grafRatio = grafico(g.c, { type: 'line', data: { labels: al.fechas, datasets: [] }, options: { maintainAspectRatio: false, interaction: { mode: 'index', intersect: false }, onClick: (ev, x) => { if (x.length) verDia(al.fechas[x[0].index]); }, scales: { x: ejeFechas() }, plugins: { tooltip: { callbacks: { title: (i) => dia(i[0].label), label: (i) => ' ' + i.dataset.label + ': ' + precio(i.parsed.y) } } } } });
      grafico(v.c, { type: 'line', data: { labels: al.fechas, datasets: [{ label: 'Volatilidad 30 días', data: r.vol30, borderColor: C.css('--fg'), borderWidth: 1.5, pointRadius: 0 }] }, options: { maintainAspectRatio: false, interaction: { mode: 'index', intersect: false }, onClick: (ev, x) => { if (x.length) verDia(al.fechas[x[0].index]); }, scales: { x: ejeFechas(), y: { ticks: { callback: (y) => pc(y, 0) } } }, plugins: { legend: { display: false }, tooltip: { callbacks: { title: (i) => dia(i[0].label), label: (i) => ' Volatilidad: ' + pc(i.parsed.y) } } } } });
      pintarRatio();
    };
    return sec;
  }
  function pintarRatio() {
    const al = estudio.al, r = estudio.ratio, l = P.limites(r.inicial, banda), rojo = C.css('--bad') || '#ff6b83';
    const fuera = (i) => al.R[i] != null && (al.R[i] < l.min || al.R[i] > l.max);
    const recta = (y, label, color, dash) => ({ label, data: al.fechas.map(() => y), borderColor: color, borderWidth: 1.3, borderDash: dash, pointRadius: 0 });
    grafRatio.data.datasets = [
      { label: 'Ratio ' + nombres(), data: al.R, borderColor: C.css('--fg'), borderWidth: 1.6, pointRadius: al.R.map((_, i) => (fuera(i) ? 2 : 0)), pointBackgroundColor: rojo, pointBorderColor: rojo, segment: { borderColor: (c) => (fuera(c.p1DataIndex) ? rojo : undefined) } },
      recta(l.max, 'Máximo (+' + banda + ' %)', C.css('--warn'), [6, 4]),
      recta(r.inicial, 'Ratio inicial', C.css('--mut'), [2, 4]),
      recta(l.min, 'Mínimo (−' + banda + ' %)', C.css('--warn'), [6, 4]),
    ];
    grafRatio.update('none');
    document.querySelectorAll('#pr-chips button').forEach((b) => b.classList.toggle('on', Number(b.dataset.p) === banda));
  }

  /* ---------- 2 · las bandas ---------- */
  let cajaSalidas = null;
  function seccionBandas() {
    const bs = estudio.bandas;
    const g = lienzo('pr-barras', 'Porcentaje de días dentro de cada banda');
    cajaSalidas = el('div', { class: 'panel', id: 'pr-salidas', style: 'margin-top:12px' });
    const fila = (b) => [el('button', { type: 'button', class: 'pr-link', onclick: () => { elegir(b.pct); ir('pr-salidas'); } }, '±' + b.pct + ' %'), pc(b.pctDentro, 2), pc(b.pctFuera, 2), n0.format(b.diasFuera), n0.format(b.salidas), b.maxDiasFuera ? dias(b.maxDiasFuera) : '—', b.masAllaDelBorde ? pc(b.masAllaDelBorde) : '—', veces(b.eficiencia), veces(b.aprovechada)];
    const rob = estudio.robustez;
    const sec = el('section', { class: 'pr-sec', id: 'pr-bandas' },
      el('h2', null, '2 · Las diez bandas'),
      el('p', { class: 'sub' }, 'Cada banda se centra en el ratio inicial (' + precio(estudio.ratio.inicial) + ') y no se mueve en todo el periodo. Lo más lejos que llegó el ratio desde ahí: ' + sg(estudio.ratio.maximo.desviacion) + ' y ' + sg(estudio.ratio.minimo.desviacion) + '.'),
      el('div', { class: 'panel' }, g.caja),
      el('div', { class: 'panel', style: 'margin-top:12px' },
        tabla(['Banda', 'Días dentro', 'Días fuera (%)', 'Días fuera', 'Salidas', 'Racha más larga fuera', 'Máx. fuera del borde', 'Eficiencia de capital', 'Eficiencia × días dentro'], bs.map(fila)),
        el('p', { class: 'hint' }, 'Eficiencia de capital: cuántas veces más liquidez pone el mismo dinero en esa banda que repartido sin rango (fórmula de Uniswap v3, sun.io V3 y Orca; en Meteora DLMM es solo orientativa). «Eficiencia × días dentro» es una aproximación: supone que las comisiones son iguales todos los días. Pulsa una banda para ver sus salidas.')),
      cajaSalidas,
      el('div', { class: 'panel', style: 'margin-top:12px' },
        el('h3', { style: 'margin:0 0 4px' }, '¿Y si hubieras abierto la posición otro día?'),
        el('p', { class: 'hint', style: 'margin:0 0 8px' }, 'Lo de arriba depende del día en que se empieza. Aquí se abre la posición cada uno de los días del periodo, centrada en el ratio de ese día, y se cuenta cuántas veces aguantó sin salirse ni una vez. Las entradas de días seguidos comparten casi todos sus días: no son pruebas independientes.'),
        tabla(['Banda'].concat(rob[0].horizontes.map((h, i) => P.HORIZONTES[i] + ' días sin salirse')), rob.map((x) => ['±' + x.pct + ' %'].concat(x.horizontes.map((h) => (h ? pc(h.sinSalir, 0) + ' (de ' + n0.format(h.casos) + ')' : '—')))))));
    sec.montar = () => {
      grafico(g.c, { type: 'bar', data: { labels: bs.map((b) => '±' + b.pct + ' %'), datasets: [{ label: 'Días dentro', data: bs.map((b) => b.pctDentro * 100), backgroundColor: C.css('--ok') || '#a9d884' }, { label: 'Días fuera', data: bs.map((b) => b.pctFuera * 100), backgroundColor: C.css('--bad') || '#ff6b83' }] }, options: { indexAxis: 'y', maintainAspectRatio: false, onClick: (ev, x) => { if (x.length) { elegir(bs[x[0].index].pct); ir('pr-salidas'); } }, scales: { x: { stacked: true, max: 100, ticks: { callback: (v) => v + ' %' } }, y: { stacked: true, grid: { display: false } } }, plugins: { tooltip: { callbacks: { label: (i) => ' ' + i.dataset.label + ': ' + n2.format(i.parsed.x) + ' %' } } } } });
      pintarSalidas();
    };
    return sec;
  }
  function pintarSalidas() {
    const b = estudio.bandas.find((x) => x.pct === banda);
    cajaSalidas.replaceChildren(
      el('h3', { style: 'margin:0 0 4px' }, 'Salidas y vueltas de la banda ±' + banda + ' %'),
      el('p', { class: 'hint', style: 'margin:0 0 8px' }, 'Límites: ' + precio(b.min) + ' – ' + precio(b.max) + ' ' + datos.b.simbolo + ' por ' + datos.a.simbolo + '.'),
      b.periodos.length ? tabla(['Sale el', 'Último día fuera', 'Vuelve el', 'Días fuera', 'Por dónde', 'Desviación máxima'], b.periodos.map((p) => [enDatos(p.salida), enDatos(p.ultimoFuera), p.vuelta ? enDatos(p.vuelta) : el('span', { class: 'pr-fuera' }, 'no ha vuelto'), n0.format(p.dias), p.lado === 'arriba' ? 'por arriba' : 'por abajo', sg(p.desviacion)])) : el('p', null, 'No salió ningún día del periodo.'));
  }

  /* ---------- 3 · correlación ---------- */
  function seccionCorrelacion() {
    const c = estudio.correlacion, al = estudio.al, j = c.conjunto;
    if (c.quieta) return el('section', { class: 'pr-sec', id: 'pr-corr' }, el('h2', null, '3 · ¿Suben y bajan juntas?'), el('p', { class: 'sub' }, 'No aplica: una de las dos no se ha movido en el periodo (por ejemplo, USDT, que es la moneda en la que se mide). No hay correlación que calcular.'));
    const g = lienzo('pr-graf', 'Correlación en ventanas móviles de 30, 60 y 90 días');
    let medida = 'pearson', chart = null;
    const botones = el('div', { class: 'pr-chips' }, [['pearson', 'Pearson'], ['spearman', 'Spearman']].map(([k, t]) => el('button', { type: 'button', class: k === medida ? 'on' : null, onclick: (ev) => { medida = k; botones.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b === ev.currentTarget)); pintar(); } }, t)));
    const series = () => c.ventanas.map((v, i) => ({ label: v.dias + ' días', data: v[medida], borderColor: [C.css('--mut'), C.css('--warn'), C.css('--fg')][i], borderWidth: i === 2 ? 2 : 1.2, pointRadius: 0 }));
    function pintar() { chart.data.datasets = series(); chart.update('none'); }
    const filas = [];
    for (const v of c.ventanas) for (const [k, t] of [['resumenPearson', 'Pearson'], ['resumenSpearman', 'Spearman']]) { const s = v[k]; filas.push(s ? [v.dias + ' días · ' + t, c2(s.min), c2(s.mediana), c2(s.max), c2(s.ultimo), pc(s.altas, 0)] : [v.dias + ' días · ' + t, '—', '—', '—', '—', '—']); }
    const r90 = c.ventanas[2].resumenPearson, amplitud = r90 ? r90.max - r90.min : null;
    const sec = el('section', { class: 'pr-sec', id: 'pr-corr' },
      el('h2', null, '3 · ¿Suben y bajan juntas?'),
      el('p', { class: 'sub' }, 'La correlación mide si los movimientos diarios van en el mismo sentido (1 = igual, 0 = sin relación, −1 = al revés). No dice si el ratio se mantiene: eso está en el apartado 1.'),
      el('div', { class: 'kpis' },
        kpi('Correlación de Pearson', c2(c.pearson), n0.format(c.n) + ' movimientos diarios', () => ir('pr-ventanas')),
        kpi('Correlación de Spearman', c2(c.spearman), 'por orden, menos sensible a días extremos', () => ir('pr-ventanas')),
        kpi('Van en el mismo sentido', pc(j.mismaDireccion), 'suben las dos ' + n0.format(j.ambasSuben) + ' días, bajan las dos ' + n0.format(j.ambasBajan) + ', opuestas ' + n0.format(j.opuestas), () => verDia('')),
        kpi('Si ' + datos.a.simbolo + ' baja, ' + datos.b.simbolo + ' baja', pc(j.bCaeSiACae), 'de los días en que ' + datos.a.simbolo + ' bajó', () => verDia('')),
        kpi('Sensibilidad', c2(c.beta), 'por cada 1 % de ' + datos.b.simbolo + ', ' + datos.a.simbolo + ' se movió ese %', () => verDia(''))),
      el('div', { class: 'panel' }, botones, g.caja, amplitud == null ? null : el('p', { class: 'hint' }, 'A 90 días la correlación de Pearson fue de ' + c2(r90.min) + ' a ' + c2(r90.max) + ': ' + (amplitud <= 0.2 ? 'se mantuvo bastante estable.' : amplitud <= 0.4 ? 'cambió de forma apreciable.' : 'cambió mucho.'))),
      el('div', { class: 'panel', id: 'pr-ventanas', style: 'margin-top:12px' }, tabla(['Ventana móvil', 'Mínima', 'Mediana', 'Máxima', 'Última', 'Tiempo ≥ 0,70'], filas)));
    sec.montar = () => { chart = grafico(g.c, { type: 'line', data: { labels: al.fechas, datasets: series() }, options: { maintainAspectRatio: false, interaction: { mode: 'index', intersect: false }, onClick: (ev, x) => { if (x.length) verDia(al.fechas[x[0].index]); }, scales: { x: ejeFechas(), y: { suggestedMax: 1 } }, plugins: { tooltip: { callbacks: { title: (i) => dia(i[0].label), label: (i) => ' ' + i.dataset.label + ': ' + c2(i.parsed.y) } } } } }); };
    return sec;
  }

  /* ---------- 4 · pools de la pareja ---------- */
  const FRENADO = 'GeckoTerminal no ha respondido. Suele ser porque admite muy pocas consultas seguidas: espera un minuto y vuelve a intentarlo.';
  const dolares = (x) => (x == null ? '—' : x >= 1e6 ? n2.format(x / 1e6) + ' M$' : x >= 1e3 ? nf(1).format(x / 1e3) + ' mil $' : n0.format(x) + ' $');
  const enlace = (url, texto) => el('a', { href: url, target: '_blank', rel: 'noopener' }, texto);
  const ultimoDato = (l) => { for (let i = l.length - 1; i >= 0; i--) if (l[i] != null) return l[i]; return null; };

  function seccionPools() {
    const moneda = (lado, serie) => ({ simbolo: lado.simbolo, id: lado.id, precio: ultimoDato(serie) });
    const a = moneda(datos.a, estudio.al.A), b = moneda(datos.b, estudio.al.B);
    const lista = el('div'), detalle = el('div');
    const sec = el('section', { class: 'pr-sec', id: 'pr-pools' },
      el('h2', null, '4 · Pools de esta pareja'),
      el('p', { class: 'sub' }, 'Dónde se puede poner liquidez: el enlace a cada pool en su plataforma, lo negociado en las últimas 24 horas, el dinero que hay dentro (TVL) y lo que ha pagado en comisiones. El volumen y el dinero son de GeckoTerminal en el momento de consultar. Las comisiones cambian mucho de un día a otro. Otras páginas pueden dar cifras distintas para el mismo pool.'),
      lista, detalle);
    // GeckoTerminal admite muy pocas consultas seguidas: solo se le pregunta cuando el apartado está a punto de verse.
    sec.montar = () => {
      lista.replaceChildren(el('div', { class: 'panel' }, el('p', { class: 'sub', style: 'margin:0' }, 'Buscando los pools…')));
      const vigia = new IntersectionObserver((vistos) => { if (vistos.some((v) => v.isIntersecting)) { vigia.disconnect(); cargarPools(a, b, lista, detalle); } }, { rootMargin: '300px' });
      vigia.observe(sec);
    };
    return sec;
  }

  async function cargarPools(a, b, lista, detalle) {
    const clave = [a.simbolo, a.id, b.simbolo, b.id].join('|');
    const aviso = (texto, reintentar) => lista.replaceChildren(el('div', { class: 'panel' }, el('p', { class: 'sub', style: 'margin:0 0 8px' }, texto), reintentar ? el('button', { type: 'button', class: 'btn mini', onclick: () => cargarPools(a, b, lista, detalle) }, 'Volver a intentar') : null));
    let r = poolsLeidos.get(clave);
    if (!r) {
      aviso('Buscando los pools…');
      try {
        r = await G.buscar(a, b);
        r.urls = [r.url];
        if (r.leidos >= 20) {
          try {
            const mas = await G.buscar(a, b, { pagina: 2 });
            r.pools = G.filtrar(r.pools.concat(mas.pools), a, b).pools; r.descartados += mas.descartados; r.urls.push(mas.url);
          } catch (err) { r.incompleto = true; }
        }
        if (!r.incompleto) poolsLeidos.set(clave, r);
      } catch (err) { aviso(err.message === 'FRENADO' ? FRENADO : err.message, true); return; }
    }
    pintarPools(r, lista, detalle, () => cargarPools(a, b, lista, detalle));
  }

  // Comisiones de cada pool: se piden a su plataforma cuando la fila se ve, de cuatro en cuatro como mucho, y se recuerdan.
  const rindes = new Map(), cola = [];
  let enMarcha = 0;
  function siguiente() {
    if (enMarcha >= 4 || !cola.length) return;
    enMarcha++;
    const t = cola.shift();
    G.rendimiento(t.p).then(t.bien, t.mal).finally(() => { enMarcha--; siguiente(); });
    siguiente();
  }
  function pedirRinde(p) {
    let v = rindes.get(p.id);
    if (!v) {
      v = new Promise((bien, mal) => { cola.push({ p, bien, mal }); siguiente(); });
      v.catch(() => rindes.delete(p.id));
      rindes.set(p.id, v);
    }
    return v;
  }
  const tasa = (x) => (x == null ? '—' : x > 0 && x < 0.001 ? '< 0,1 %' : pc(x, 1));
  // El botón a la plataforma. En sun.io, Orca y Meteora solo se enseña cuando ella confirma que ese pool es suyo (los antiguos dan «no encontrado»).
  function botonAbrir(p) {
    const url = G.enPlataforma(p), f = G.fuenteRendimiento(p);
    if (!url) return null;
    const boton = el('div', null, el('a', { class: 'btn mini pr-abrir', href: url, target: '_blank', rel: 'noopener' }, 'Abrir en ' + p.nombre.replace(/ V?v?\d$/, '') + ' ↗'));
    boton.hidden = Boolean(f && f.tipo !== 'llama');
    return boton;
  }
  function celdaRinde(p, boton) {
    const td = el('td', { class: 'n pr-rinde', 'data-l': 'Comisiones al año' });
    if (!G.fuenteRendimiento(p)) { td.append(el('span', { class: 'pr-red' }, 'no se consulta')); return td; }
    const llenar = () => {
      td.replaceChildren(el('span', { class: 'pr-red' }, 'leyendo…'));
      pedirRinde(p).then((x) => {
        if (boton && G.fuenteRendimiento(p).tipo !== 'llama') boton.hidden = !x;
        if (!x || (x.dia == null && x.semana == null)) { td.replaceChildren(el('span', { class: 'pr-red' }, 'sin cifra publicada')); return; }
        const linea = (nombre, v) => el('div', null, el('span', { class: 'pr-red' }, nombre + ' '), v == null ? '—' : enlace(x.fuente, tasa(v)));
        td.replaceChildren(linea('7 días', x.semana), linea('24 h', x.dia));
        if (x.premios > 0) td.append(el('div', { class: 'pr-red' }, '+ premios ', enlace(x.fuente, tasa(x.premios))));
        else if (x.conPremios) td.append(el('div', { class: 'pr-red' }, 'tiene premios aparte'));
        if (x.comision != null) td.append(el('div', { class: 'pr-red' }, 'comisión ' + new Intl.NumberFormat('es-ES', { maximumFractionDigits: 3 }).format(x.comision * 100) + ' %'));
      }, () => { if (boton) boton.hidden = false; td.replaceChildren(el('button', { type: 'button', class: 'pr-link', onclick: llenar }, 'no respondió · reintentar')); });
    };
    llenar();
    return td;
  }

  function pintarPools(r, lista, detalle, repetir) {
    let otras = false, pequenos = false;
    const casilla = (texto, marcada, alCambiar) => el('label', null, el('input', { type: 'checkbox', checked: marcada, onchange: (ev) => alCambiar(ev.target.checked) }), ' ' + texto);
    const fila = (p) => { const boton = botonAbrir(p); return el('tr', null,
      el('td', null, el('strong', null, p.nombre), el('br'), el('span', { class: 'pr-red' }, p.redNombre)),
      el('td', null, enlace(p.enlace, p.par), boton),
      el('td', { class: 'n', 'data-l': 'Volumen 24 h' }, enlace(p.enlace, dolares(p.volumen24))),
      el('td', { class: 'n', 'data-l': 'Dinero dentro (TVL)' }, enlace(p.enlace, dolares(p.dinero))),
      celdaRinde(p, boton),
      el('td', { class: 'n', 'data-l': 'Volumen por cada dólar' }, p.porDolar == null ? '—' : n2.format(p.porDolar) + ' $'),
      el('td', { class: 'n' }, el('button', { type: 'button', class: 'pr-link', onclick: () => verPool(p, detalle) }, 'Ver por días'))); };
    const pintar = () => {
      const visibles = r.pools.filter((p) => (otras || p.principal) && (pequenos || !p.pocoDinero));
      const nOtras = r.pools.filter((p) => !p.principal && (pequenos || !p.pocoDinero)).length;
      const nPequenos = r.pools.filter((p) => p.pocoDinero && (otras || p.principal)).length;
      const cab = ['Plataforma y red', 'Pool', 'Volumen 24 h', 'Dinero dentro (TVL)', 'Comisiones al año', 'Volumen por cada dólar', 'Días anteriores'];
      lista.replaceChildren(el('div', { class: 'panel' },
        r.pools.length ? el('div', { class: 'pr-checks' },
          casilla('Ver también otras plataformas (' + n0.format(nOtras) + ')', otras, (v) => { otras = v; pintar(); }),
          casilla('Ver pools con menos de ' + n0.format(G.POCO_DINERO) + ' $ dentro (' + n0.format(nPequenos) + ')', pequenos, (v) => { pequenos = v; pintar(); })) : null,
        visibles.length
          ? el('div', { class: 'pr-sc' }, el('table', { class: 't pr-tp' }, el('thead', null, el('tr', null, cab.map((c, i) => el('th', { style: i > 1 ? 'text-align:right' : null }, c)))), el('tbody', null, visibles.map(fila))))
          : el('p', null, r.pools.length ? 'Con estas casillas no queda ningún pool. Márcalas para ver el resto.' : 'GeckoTerminal no ha devuelto ningún pool con estas dos monedas.'),
        el('p', { class: 'hint' }, 'Un día suelto puede engañar: «Ver por días» da las medias de 7 y 30 días. «Volumen por cada dólar» es el volumen de 24 horas dividido por el dinero que hay dentro; no es tu ganancia, que depende de la comisión del pool y de cuánto dinero haya en tu rango.'),
        el('p', { class: 'hint' }, '«Comisiones al año»: lo que pagaron en comisiones quienes cambiaron monedas en ese pool, en los últimos 7 días o en las últimas 24 horas, pasado a un año y dividido por el dinero que hay dentro. Es un APR (sin reinvertir). Es el pasado y la media de todo el pool: lo que tú ganes depende de tu rango, no resta lo que puedas perder porque cambie el precio y algunas plataformas se quedan una parte. La dan sun.io, Orca y Meteora; la de Uniswap viene de DefiLlama. Pulsa la cifra para ver de dónde sale.'),
        el('p', { class: 'hint' }, 'Solo salen los pools cuyos precios cuadran con los del estudio'
          + (r.descartados === 1 ? ' (1 con el mismo nombre no cuadra y se ha dejado fuera)' : r.descartados ? ' (' + n0.format(r.descartados) + ' con el mismo nombre no cuadran y se han dejado fuera)' : '')
          + '. WETH, WBTC, cbBTC o WTRX son versiones envueltas: el nombre del pool dice cuál. La búsqueda trae como mucho 40 resultados. En bruto: ',
          r.urls.map((u, i) => [i ? ' · ' : '', enlace(u, 'respuesta' + (r.urls.length > 1 ? ' ' + (i + 1) : ''))])),
        r.incompleto ? el('p', { class: 'pr-estado error' }, 'No se pudo leer la segunda página de resultados: la lista puede estar incompleta. ', el('button', { type: 'button', class: 'pr-link', onclick: repetir }, 'Volver a intentar')) : null));
    };
    pintar();
  }

  async function verPool(p, detalle) {
    poolPedido = p.id;
    if (grafPool) { grafPool.destroy(); grafPool = null; }
    const titulo = p.nombre + ' · ' + p.redNombre + ' · ' + p.par;
    const caja = (...hijos) => detalle.replaceChildren(el('div', { class: 'panel', style: 'margin-top:12px' }, el('h3', { style: 'margin:0 0 8px' }, 'Volumen por días: ' + titulo), hijos));
    let h = volumenLeido.get(p.id);
    if (!h) {
      caja(el('p', { class: 'hint' }, 'Leyendo…'));
      detalle.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      try { h = await G.diario(p); volumenLeido.set(p.id, h); }
      catch (err) { if (poolPedido === p.id) caja(el('p', { class: 'sub' }, err.message === 'FRENADO' ? FRENADO : err.message), el('button', { type: 'button', class: 'btn mini', onclick: () => verPool(p, detalle) }, 'Volver a intentar')); return; }
    }
    if (poolPedido !== p.id || !detalle.isConnected) return;
    if (!h.dias.length) { caja(el('p', null, 'GeckoTerminal no da el volumen por días de este pool.')); return; }
    const g = lienzo('pr-graf baja', 'Volumen negociado cada día en ' + titulo);
    const media = (n, nombre) => { const m = G.media(h.dias, n); return el('div', { class: 'kpi' }, el('div', { class: 'kl' }, nombre), el('div', { class: 'kv' }, enlace(h.url, dolares(m.media))), el('div', { class: 'kn' }, 'al día, sobre ' + dias(m.dias) + ' con operaciones')); };
    caja(el('div', { class: 'kpis' }, media(7, 'Media de los últimos 7 días'), media(30, 'Media de los últimos 30 días'), media(100000, 'Media de todo lo disponible')),
      g.caja,
      el('p', { class: 'hint' }, 'Del ' + dia(h.dias[0].fecha) + ' al ' + dia(h.dias[h.dias.length - 1].fecha) + '. El día en curso no se cuenta y GeckoTerminal da como mucho unos seis meses. En bruto: ', enlace(h.url, 'respuesta')));
    detalle.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    grafPool = new Chart(g.c, { type: 'bar', data: { labels: h.dias.map((d) => d.fecha), datasets: [{ label: 'Volumen', data: h.dias.map((d) => d.volumen), backgroundColor: C.css('--warn') }] }, options: { maintainAspectRatio: false, scales: { x: ejeFechas(), y: { beginAtZero: true, ticks: { callback: (y) => dolares(y) } } }, plugins: { legend: { display: false }, tooltip: { callbacks: { title: (i) => dia(i[0].label), label: (i) => ' Volumen: ' + dolares(i.parsed.y) } } } } });
  }

  /* ---------- datos día a día y método ---------- */
  function seccionDiaADia() {
    const al = estudio.al, r0 = estudio.ratio.inicial;
    const filas = al.fechas.map((f, i) => ({ f, a: al.A[i], b: al.B[i], r: al.R[i], d: al.R[i] == null ? null : al.R[i] / r0 - 1, v: estudio.ratio.variacion.serie[i] }));
    const col = (t, k, fmt) => ({ t, num: true, v: (x) => (x[k] == null ? '—' : fmt(x[k])), o: (x) => (x[k] == null ? -Infinity : x[k]), csv: (x) => (x[k] == null ? '' : String(x[k])) });
    tablaDias = UI.tabla({ rows: filas, pp: 15, ph: 'Buscar una fecha (2026-03-15)…', csv: 'ratio-' + datos.a.simbolo + '-' + datos.b.simbolo + '.csv', cols: [
      { t: 'Día (UTC)', v: (x) => dia(x.f), o: (x) => x.f, csv: (x) => x.f },
      col('Cierre ' + datos.a.simbolo, 'a', precio), col('Cierre ' + datos.b.simbolo, 'b', precio), col('Ratio', 'r', precio), col('Frente al inicial', 'd', (x) => sg(x, 2)), col('Variación del día', 'v', (x) => sg(x, 2))] });
    detDias = el('details', { class: 'panel pr-det pr-sec' }, el('summary', null, 'Ver los datos día a día (y descargarlos en CSV)'), tablaDias);
    return detDias;
  }
  const seccionMetodo = () => el('section', { class: 'panel pr-sec' }, el('h2', null, 'Cómo se calcula y qué no mide'),
    el('ul', { class: 'pr-frases' },
      el('li', null, 'Ratio = cierre de la primera moneda ÷ cierre de la segunda, el mismo día. Solo cuentan los días con dato de las dos.'),
      el('li', null, 'Banda ±X %: de ratio inicial × (1 − X) a ratio inicial × (1 + X), bordes incluidos. Con la pareja al revés salen los mismos días dentro; cambian los números de los límites.'),
      el('li', null, 'Correlación: sobre los rendimientos diarios (logarítmicos). Volatilidad: desviación típica diaria × √365.'),
      el('li', null, 'Solo se miran los precios de cierre. Una posición puede salirse y volver dentro del mismo día sin que aquí se vea.'),
      el('li', null, 'Pools: GeckoTerminal, en el momento de consultar. Solo se enseñan los que tienen las dos monedas a un precio que no se aparta más de un 20 % del último cierre del estudio.'),
        el('li', null, 'Comisiones de cada pool: la interfaz pública de sun.io, Orca y Meteora; para Uniswap, DefiLlama, y solo si la red, la versión, las monedas, la comisión y el dinero dentro cuadran con un único pool.'),
      el('li', null, 'No se estima lo que ganarías tú, ni la pérdida impermanente, ni los costes de recolocar. No es consejo de inversión.')));

  /* ---------- conjunto ---------- */
  function elegir(p) {
    banda = p; pintarRatio(); pintarSalidas(); $('pr-elegir').repintar();
  }
  function pintar() {
    while (graficos.length) graficos.pop().destroy();
    if (grafPool) { grafPool.destroy(); grafPool = null; }
    poolPedido = null;
    const c = estudio.conclusiones;
    banda = (c && (c.conservadora || c.equilibrio)) || 35;
    const secciones = [seccionDatos(), seccionElegir(), seccionRatio(), seccionBandas(), seccionCorrelacion(), seccionPools(), seccionDiaADia(), seccionMetodo()];
    $('pr-res').replaceChildren(...secciones);
    for (const s of secciones) if (s.montar) s.montar();
  }

  async function estudiar() {
    const f = $('pr-form'), mio = ++turno;
    const a = f.a.value.trim(), b = f.b.value.trim(), d = Number(f.d.value);
    if (!a || !b) { estado('Escribe las dos monedas.', true); return; }
    estado('Leyendo los cierres diarios…');
    f.querySelector('button[type=submit]').disabled = true;
    try {
      if (!indice) indice = await fetch('data/fundamentales-indice.json').then((r) => (r.ok ? r.json() : null)).catch(() => null);
      const leido = await D.pareja(a, b, d, { indice });
      if (mio !== turno) return;
      const e = P.estudiar(leido.a.serie, leido.b.serie, { dias: d, umbral });
      if (!e.ok) throw new Error('Las dos monedas no tienen días en común.');
      datos = leido; estudio = e; pintar();
      estado(e.al.n < d - 5 ? 'Se han pedido ' + n0.format(d) + ' días y solo hay ' + n0.format(e.al.n) + ' en común.' : '');
      try { history.replaceState(null, '', location.pathname + '?a=' + encodeURIComponent(a) + '&b=' + encodeURIComponent(b) + '&d=' + d); } catch (err) { /* sin historial */ }
    } catch (err) {
      if (mio === turno) { $('pr-res').replaceChildren(); estado(err.message || 'No se ha podido leer.', true); }
    } finally {
      if (mio === turno) f.querySelector('button[type=submit]').disabled = false;
    }
  }

  C.chartDefaults();
  const f = $('pr-form');
  f.addEventListener('submit', (ev) => { ev.preventDefault(); estudiar(); });
  document.querySelectorAll('[data-ej]').forEach((b) => b.addEventListener('click', () => { const [a, c] = b.dataset.ej.split(','); f.a.value = a; f.b.value = c; estudiar(); }));
  const q = new URLSearchParams(location.search);
  if (q.get('a') && q.get('b')) { f.a.value = q.get('a'); f.b.value = q.get('b'); if (['180', '365', '730', '1095'].includes(q.get('d'))) f.d.value = q.get('d'); estudiar(); }
})();
