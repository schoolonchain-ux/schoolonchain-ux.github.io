'use strict';
// DECIDE si la lectura recién hecha de las otras redes es VÁLIDA y si hay que PUBLICARLA, y compone el fichero que se publicaría. Solo lee; escribe únicamente si se le pide con --salida.
// Uso: node decidir.cjs <nuevo.json> [publicado.json] [--previa lectura-anterior.json] [--salida resultado.json]
// Salida (una línea JSON): { publicar, motivo, problemas: [..], pendientes: [..], cambios: [..] }
// 1) VALIDEZ POR RED (cada red se juzga aparte: si una falla, las demás se publican y la que falla conserva SU lectura anterior, marcada «heredado», con su fecha, para que la web diga cuántas horas tiene):
//    una red es válida si trae los precios de referencia, todas sus monedas, ninguna con el importe de 1.000 $ sin leer ni con más de un importe sin leer, ninguna con la referencia dudosa
//    (los agregadores valoran lo que entregas más de un 25 % distinto que DefiLlama) y si al menos una de sus fuentes respondió.
// 2) PÉRDIDA DE MERCADO: una moneda que tenía mercado y ahora sale «sin mercado» se publica solo cuando la lectura anterior (--previa, de hace entre 10 min y 6 h, válida) dice lo mismo;
//    con una sola lectura queda «pendiente» y esa moneda conserva su ficha anterior (marcada con su fecha). Es la misma cautela que en TRON: un fallo de un servicio no debe parecer «sin liquidez».
// 3) PUBLICAR cuando: no hay nada publicado; hay una red o una moneda que ya se lee bien y todavía no está publicada; han pasado 2,5 h o más desde la última lectura publicada; o cambia el veredicto «Sí / Caro / No» de alguna moneda en los importes habituales
//    (10 mil, 100 mil, 1 M, 10 M $) y límites del selector (0,1 / 0,5 / 1 / 2 / 5 %), pero no antes de 1,5 h desde la última publicación. Si ninguna red se lee bien, no se publica nada.
const fs = require('fs'); const path = require('path');
const LIQ = require('../liquidez-sunswap/interp.js');
const IMPORTES = [1e4, 1e5, 1e6, 1e7], UMBRALES = [0.1, 0.5, 1, 2, 5];
// Dos lecturas completas con 20 minutos de diferencia difieren, en costes menores del 5 %, 0,15 puntos de mediana y hasta 0,4 (el 90 % de los casos): un cambio de veredicto con menos diferencia de coste que eso es ruido del mercado
// y no cuenta como cambio (si el importe deja de caber, o la moneda pierde o recupera su mercado, sí cuenta siempre).
const RUIDO_PUNTOS = Number(process.env.LIQR_RUIDO || 0.4);
const HORAS_CAP = Number(process.env.LIQR_HORAS_CAP || 2.5), HORAS_MIN = Number(process.env.LIQR_HORAS_MIN || 1.5);
const leer = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const sin = (t) => t.sinMercado || !t.curva || !t.curva.length;
const copia = (x) => JSON.parse(JSON.stringify(x));

function validaRed(bloque, cr, tamanos) {
  const p = [];
  if (!bloque || !Array.isArray(bloque.tokens)) return ['formato de la red no válido'];
  for (const e of bloque.errores || []) p.push(e);
  for (const t of cr.tokens) if (!bloque.tokens.some((x) => x.simbolo === t.simbolo)) p.push('falta la moneda ' + t.simbolo);
  for (const t of bloque.tokens) {
    if (t.referenciaDudosa) p.push(t.simbolo + ': la referencia de precio es dudosa (los agregadores la valoran un ' + Math.round((t.desvioReferencia || 0) * 100) + ' % distinta)');
    if ((t.sinLeer || []).includes(1000)) p.push(t.simbolo + ': no se pudo leer el importe de 1.000 $');
    else if ((t.sinLeer || []).length > 1) p.push(t.simbolo + ': ' + t.sinLeer.length + ' importes sin leer (' + t.sinLeer.join(', ') + ')');
    if (!(t.curva || []).length) p.push(t.simbolo + ': sin ningún punto leído');
  }
  if ((bloque.fuentesCaidas || []).length && bloque.fuentesCaidas.length >= (cr.fuentes || []).length) p.push('todas las fuentes de la red fallaron (' + bloque.fuentesCaidas.join(', ') + ')');
  return p;
}
function veredictos(bloques) {
  const o = {};
  for (const b of bloques) for (const t of b.tokens) for (const v of IMPORTES) {
    const ev = sin(t) ? null : LIQ.evaluar(t.curva, v), coste = ev && ev.estado === 'ok' ? ev.costePct : null;
    for (const u of UMBRALES) o[b.id + ':' + t.simbolo + ' · ' + v + ' $ · ' + u + ' %'] = { v: sin(t) ? 'rojo' : LIQ.semaforo(ev, u, u * 4), c: coste };
  }
  return o;
}
const maxFecha = (bs) => Math.max(...bs.map((b) => Date.parse(b.generado)));
const minFecha = (bs) => Math.min(...bs.map((b) => Date.parse(b.generado)));

function decidir(nuevo, pub, ahora = Date.now(), previa = null, cfg = leer(path.join(__dirname, 'redes.json'))) {
  const vacio = { problemas: [], pendientes: [], cambios: [], resultado: null };
  if (!nuevo || nuevo.version !== 2 || !Array.isArray(nuevo.redes)) return { publicar: false, motivo: 'el fichero nuevo no tiene el formato esperado', ...vacio, problemas: ['formato'] };
  const problemas = [], pendientes = [], cambios = [], bloques = [], validas = new Set();
  const minutos = previa && Array.isArray(previa.redes) ? (Date.parse(nuevo.generado) - Date.parse(previa.generado)) / 6e4 : NaN;
  for (const cr of cfg.redes) {
    const nb = nuevo.redes.find((r) => r.id === cr.id), pb = pub && Array.isArray(pub.redes) ? pub.redes.find((r) => r.id === cr.id) : null;
    const prob = nb ? validaRed(nb, cr) : ['la red no viene en la lectura'];
    if (prob.length) { problemas.push(cr.nombre + ': ' + prob.join(' ; ')); if (pb) bloques.push({ ...copia(pb), heredado: true }); continue; }
    const bloque = copia(nb); validas.add(cr.id);
    const pv = previa && Array.isArray(previa.redes) ? previa.redes.find((r) => r.id === cr.id) : null;
    const previaSirve = pv && minutos >= 10 && minutos <= 360 && !validaRed(pv, cr).length;
    if (pb) for (let i = 0; i < bloque.tokens.length; i++) {
      const t = bloque.tokens[i], a = pb.tokens.find((x) => x.simbolo === t.simbolo);
      if (a && !sin(a) && sin(t)) {
        const p = previaSirve ? pv.tokens.find((x) => x.simbolo === t.simbolo) : null;
        if (p && sin(p)) cambios.push(cr.nombre + ' · ' + t.simbolo + ': ha perdido su mercado (confirmado en dos lecturas)');
        else { pendientes.push(cr.nombre + ' · ' + t.simbolo); bloque.tokens[i] = { ...copia(a), generado: a.generado || pb.generado }; }
      }
    }
    delete bloque.heredado; bloques.push(bloque);
  }
  const resultado = bloques.length ? { version: 2, generado: new Date(minFecha(bloques)).toISOString(), ultimaLectura: new Date(maxFecha(bloques)).toISOString(), tamanosUsd: nuevo.tamanosUsd, redes: bloques, segundos: nuevo.segundos } : null;
  const base = { problemas, pendientes, cambios, resultado };
  if (!validas.size) return { publicar: false, motivo: 'ninguna red se leyó bien: no se publica y se deja lo anterior', ...base, resultado: null };
  if (!pub || !Array.isArray(pub.redes) || !pub.redes.length) return { publicar: true, motivo: 'todavía no hay nada publicado', ...base };
  // una red (o una moneda) que ya se lee bien pero todavía no está en lo publicado se publica sin esperar a las 1,5 h: de otro modo no aparecería en la web hasta que cambiara un veredicto o pasaran 2,5 h
  const sinPublicar = [];
  for (const cr of cfg.redes) {
    if (!validas.has(cr.id)) continue;
    const nb = bloques.find((x) => x.id === cr.id), pb = pub.redes.find((r) => r.id === cr.id);
    if (!pb) sinPublicar.push(cr.nombre); else for (const tk of nb.tokens) if (!pb.tokens.some((x) => x.simbolo === tk.simbolo)) sinPublicar.push(cr.nombre + ' · ' + tk.simbolo);
  }
  if (sinPublicar.length) return { publicar: true, motivo: 'todavía sin publicar: ' + sinPublicar.slice(0, 6).join(', ') + (sinPublicar.length > 6 ? ' y ' + (sinPublicar.length - 6) + ' más' : ''), ...base };
  const horas = (ahora - maxFecha(pub.redes)) / 36e5;
  const vn = veredictos(bloques.filter((b) => validas.has(b.id))), va = veredictos(pub.redes.filter((b) => validas.has(b.id)));
  for (const k of Object.keys(vn)) if (va[k] !== undefined && va[k].v !== vn[k].v && (va[k].c == null || vn[k].c == null || Math.abs(va[k].c - vn[k].c) >= RUIDO_PUNTOS)) cambios.push(k + ': ' + va[k].v + ' → ' + vn[k].v);
  const lista = cambios.slice(0, 8), aviso = pendientes.length ? ' (pendiente de confirmar: ' + pendientes.join(', ') + ')' : '';
  if (horas >= HORAS_CAP) return { publicar: true, motivo: 'han pasado ' + horas.toFixed(1) + ' h desde la última lectura publicada' + aviso, ...base, cambios: lista };
  if (cambios.length && horas >= HORAS_MIN) return { publicar: true, motivo: 'cambia el veredicto en ' + cambios.length + ' caso(s)' + aviso, ...base, cambios: lista };
  return { publicar: false, motivo: (cambios.length ? 'hay ' + cambios.length + ' cambio(s) de veredicto pero se publicó hace solo ' + horas.toFixed(1) + ' h' : 'sin cambios apreciables (última lectura publicada hace ' + horas.toFixed(1) + ' h)') + aviso, ...base, cambios: lista };
}
module.exports = { decidir, validaRed, veredictos };

if (require.main === module) {
  const args = process.argv.slice(2), tomar = (n) => { const i = args.indexOf(n); if (i < 0) return null; const v = args[i + 1]; args.splice(i, 2); return v; };
  const pf = tomar('--previa'), sf = tomar('--salida'); const [nf, af] = args;
  if (!nf) { console.error('Uso: node decidir.cjs <nuevo.json> [publicado.json] [--previa lectura-anterior.json] [--salida resultado.json]'); process.exit(2); }
  const intenta = (f) => { if (!f || !fs.existsSync(f)) return null; try { return leer(f); } catch { return null; } };
  let nuevo = null; try { nuevo = leer(nf); } catch (e) { console.log(JSON.stringify({ publicar: false, motivo: 'no se pudo leer el fichero nuevo: ' + e.message.slice(0, 120), problemas: ['lectura'], pendientes: [], cambios: [] })); process.exit(0); }
  const d = decidir(nuevo, intenta(af), Date.now(), intenta(pf));
  if (d.publicar && sf && d.resultado) fs.writeFileSync(sf, JSON.stringify(d.resultado));
  const { resultado, ...linea } = d; console.log(JSON.stringify(linea));
}
