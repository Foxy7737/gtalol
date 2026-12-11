/**
 * quiz.js — Quiz y minijuegos.
 * Todas las preguntas se generan a partir de la base de datos local (personajes,
 * vehículos, armas, regiones, misiones, trofeos, mitos de la guía y el museo),
 * así que solo se pregunta lo que ya está documentado y cada respuesta muestra
 * su explicación. Se respetan los spoilers: lo oculto no entra en el quiz.
 *
 * XP sin «farmeo»: el reto diario solo puntúa una vez por día y cada
 * combinación modo + dificultad da un bonus único al lograr la puntuación perfecta.
 */
import { DB, places, byId } from './data.js';
import { P, commit } from './storage.js';
import { esc, isHidden, toast, tag } from './ui.js';
import { grantXP, checkAchievements } from './achievements.js';
import { museumData } from './museum.js';

const MODES = [
  { id: 'mix', ico: '🎯', name: 'Quiz GTA', desc: 'Preguntas variadas de toda la base de datos.' },
  { id: 'char', ico: '🧑‍🤝‍🧑', name: 'Adivina el personaje', desc: 'Lee la descripción y elige quién es.' },
  { id: 'veh', ico: '🚗', name: 'Adivina el vehículo', desc: 'Categorías, precios y datos del registro.' },
  { id: 'tf', ico: '✅', name: 'Verdadero o falso', desc: 'Mitos de la comunidad e historia de la saga.' },
  { id: 'timed', ico: '⏱', name: 'Contrarreloj', desc: 'Preguntas variadas con tiempo límite.' },
  { id: 'region', ico: '🗺', name: 'Regiones de Leonida', desc: '¿En qué región está cada lugar?' },
  { id: 'daily', ico: '📅', name: 'Reto diario', desc: '10 preguntas iguales para todo el día. Bonus de XP una vez al día.' }
];
const DIFFS = { easy: { name: 'Fácil', opts: 3, time: 25, n: 8 }, normal: { name: 'Normal', opts: 4, time: 15, n: 10 }, hard: { name: 'Difícil', opts: 5, time: 10, n: 12 } };

/* ---------- utilidades aleatorias (con semilla para el reto diario) ---------- */
function rng(seed) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return ((s >>> 0) % 1e6) / 1e6; }; }
const hash = str => [...str].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619), 2166136261);
const shuffle = (a, r) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const pick = (a, r) => a[Math.floor(r() * a.length)];
const strip = s => String(s || '').replace(/\s*\[[^\]]+\]/g, '').trim();
const today = () => new Date().toISOString().slice(0, 10);

/** Construye una pregunta de opción múltiple con distractores distintos. */
function mc(q, right, pool, n, r, explain, src) {
  const wrong = shuffle([...new Set(pool.filter(x => x && x !== right))], r).slice(0, n - 1);
  if (wrong.length < 1) return null;
  return { q, opts: shuffle([right, ...wrong], r), right, explain, src };
}

/* ---------- generadores ---------- */
const GEN = {
  char(r, n) {
    const cs = DB.characters.filter(c => !isHidden(c.spoiler) && c.bio);
    if (cs.length < 3) return null;
    const c = pick(cs, r);
    const same = cs.filter(x => x.type === c.type);
    if (same.length < 3) return null;
    return mc(`¿Quién es? «${strip(c.bio)}»`, c.name, same.map(x => x.name), n, r, `${c.name} · ${c.role || ''}. ${strip(c.bio)}`, 'Personajes');
  },
  charRole(r, n) {
    const cs = DB.characters.filter(c => !isHidden(c.spoiler) && c.role);
    const c = pick(cs, r); if (!c) return null;
    return mc(`¿Qué papel tiene ${c.name}?`, c.role, cs.map(x => x.role), n, r, `${c.name}: ${c.role}.`, 'Personajes');
  },
  vehCat(r, n) {
    const vs = DB.vehicles.filter(v => !isHidden(v.spoiler) && v.category);
    const v = pick(vs, r); if (!v) return null;
    return mc(`¿A qué categoría pertenece el ${v.name}?`, v.category, vs.map(x => x.category), n, r, `${v.name}: ${v.category}.${v.notes ? ' ' + strip(v.notes) : ''}`, 'Vehículos');
  },
  vehPrice(r, n) {
    const vs = DB.vehicles.filter(v => !isHidden(v.spoiler) && typeof v.price === 'number');
    if (vs.length < 3) return null;
    const v = pick(vs, r);
    const others = vs.filter(x => x.price !== v.price).map(x => x.name);
    return mc(`¿Qué vehículo tiene un ${(v.priceLabel || 'precio').toLowerCase()} de ${v.price.toLocaleString('es-ES')} $?`, v.name, others, n, r, `${v.name}: ${v.price.toLocaleString('es-ES')} $ (${v.priceLabel || 'precio'}).`, 'Vehículos');
  },
  vehFast(r, n) {
    const vs = DB.vehicles.filter(v => !isHidden(v.spoiler) && typeof v.speed === 'number');
    if (vs.length < n) return null;
    const set = shuffle(vs, r).slice(0, n);
    const top = Math.max(...set.map(v => v.speed));
    if (set.filter(v => v.speed === top).length > 1) return null;
    const best = set.find(v => v.speed === top);
    return { q: '¿Cuál de estos vehículos tiene más velocidad en el registro?', opts: set.map(v => v.name), right: best.name, explain: set.map(v => `${v.name}: ${String(v.speed).replace('.', ',')}/10`).join(' · '), src: 'Vehículos' };
  },
  weapon(r, n) {
    const ws = DB.weapons.filter(w => !isHidden(w.spoiler) && w.category);
    const w = pick(ws, r); if (!w) return null;
    return mc(`¿Qué tipo de arma es la ${w.name}?`, w.category, ws.map(x => x.category), n, r, `${w.name}: ${w.category}.`, 'Armas');
  },
  region(r, n) {
    const ps = places().filter(p => p.region && !p.name.includes(':') && !isHidden(p.spoiler) && byId('locations', p.region));
    const p = pick(ps, r); if (!p) return null;
    const regs = DB.locations.filter(l => l.kind === 'region').map(l => l.name);
    const reg = byId('locations', p.region).name;
    return mc(`¿En qué región de Leonida está ${p.name}?`, reg, regs, n, r, `${p.name} está en ${reg}.`, 'Mapa');
  },
  mission(r, n) {
    const ms = DB.missions.filter(m => !isHidden(m.spoiler, m.chapter));
    const m = pick(ms, r); if (!m) return null;
    const chs = [...new Set(DB.missions.map(x => 'Capítulo ' + x.chapter))];
    return mc(`¿En qué capítulo está la misión «${m.name}»?`, 'Capítulo ' + m.chapter, chs, n, r, `«${m.name}» es la misión ${m.order} del capítulo ${m.chapter}${m.chapterTitle ? ' (' + m.chapterTitle + ')' : ''}.`, 'Misiones');
  },
  trophy(r, n) {
    const ts = DB.trophies.filter(t => !t.hidden && !isHidden(t.spoiler) && t.type);
    const t = pick(ts, r); if (!t) return null;
    return mc(`¿De qué tipo es el trofeo «${t.name}»? (${strip(t.description)})`, t.type, ['bronce', 'plata', 'oro', 'platino'], n, r, `«${t.name}» es de ${t.type}.`, 'Trofeos');
  },
  myth(r) {
    // Solo mitos desmentidos: los «sin confirmar» no tienen respuesta verificable
    const ms = (DB.guide.myths || []).filter(m => m.m && m.r && m.tag !== 'SIN CONFIRMAR' && !/ni confirmado|sin confirmar/i.test(m.r));
    const m = pick(ms, r); if (!m) return null;
    return { q: `Verdadero o falso: ${strip(m.m).replace(/^«|»$/g, '')}`, opts: ['Verdadero', 'Falso'], right: 'Falso', explain: `Es un mito. ${strip(m.r)}. ${tag(m.tag || 'COMUNIDAD')}`, src: 'Mitos de la guía', html: true };
  },
  history(r, n, M) {
    if (!M) return null;
    const g = pick(M.games, r);
    if (r() < .5) {
      const years = [...new Set(M.games.map(x => String(x.year)))];
      return mc(`¿En qué año salió ${g.title}?`, String(g.year), years, n, r, `${g.title} salió en ${g.year} (${g.platforms}).`, 'Museo GTA');
    }
    const ps = M.games.filter(x => !/seleccionables|jugador/.test(x.protagonists));
    const h = pick(ps, r);
    return mc(`¿Quién protagoniza ${h.title}?`, h.protagonists, ps.map(x => x.protagonists), n, r, `${h.title} (${h.year}): ${h.protagonists}.`, 'Museo GTA');
  },
  historyTF(r, n, M) {
    if (!M) return null;
    const g = pick(M.games, r);
    const truth = r() < .5;
    const shown = truth ? g.year : g.year + pick([-3, -2, -1, 1, 2, 3], r);
    return { q: `Verdadero o falso: ${g.title} salió en ${shown}.`, opts: ['Verdadero', 'Falso'], right: truth ? 'Verdadero' : 'Falso', explain: `${g.title} salió en ${g.year}.`, src: 'Museo GTA' };
  }
};
const MODE_GENS = {
  mix: ['char', 'vehCat', 'vehPrice', 'weapon', 'region', 'mission', 'trophy', 'history', 'myth', 'vehFast'],
  timed: ['char', 'vehCat', 'weapon', 'region', 'mission', 'history', 'historyTF'],
  daily: ['char', 'charRole', 'vehCat', 'vehPrice', 'weapon', 'region', 'mission', 'trophy', 'history', 'myth'],
  char: ['char', 'charRole'], veh: ['vehCat', 'vehPrice', 'vehFast'], tf: ['myth', 'historyTF'], region: ['region']
};

function buildQuestions(mode, diff, M) {
  const D = DIFFS[diff];
  const seed = mode === 'daily' ? hash('daily:' + today()) : (Date.now() ^ (Math.random() * 1e9));
  const r = rng(seed);
  const total = mode === 'daily' ? 10 : D.n;
  const nOpts = mode === 'daily' ? 4 : D.opts;
  const gens = MODE_GENS[mode];
  const out = []; const seen = new Set(); let guard = 0;
  while (out.length < total && guard++ < total * 25) {
    const q = GEN[pick(gens, r)](r, nOpts, M);
    if (q && q.opts.length >= 2 && !seen.has(q.q)) { seen.add(q.q); out.push(q); }
  }
  return out;
}

export async function renderQuiz(view) {
  const d = P();
  d.quiz ||= { best: {}, daily: {}, answered: {} };
  view.innerHTML = `<div class="page-head"><div><div class="eyebrow">Comunidad</div><h1>Quiz y minijuegos</h1>
    <p>Todas las preguntas salen de la base de datos de Leonida Hub y respetan tu nivel de spoilers. Cada respuesta incluye su explicación.</p></div></div>
    <div id="qzRoot"></div>`;
  const root = view.querySelector('#qzRoot');
  const M = await museumData();
  let timer = null; let diffSel = 'normal';
  const stopTimer = () => { clearInterval(timer); timer = null; };

  const lobby = () => {
    stopTimer();
    const best = d.quiz.best || {};
    const dailyDone = d.quiz.daily[today()];
    root.innerHTML = `
      <div class="card stack">
        <div><span class="small">Dificultad</span>
          <div class="seg mt-1" role="group" aria-label="Dificultad" id="qzDiff">${Object.entries(DIFFS).map(([k, v]) => `<button type="button" data-diff="${k}" aria-pressed="${k === diffSel}">${v.name}</button>`).join('')}</div>
          <p class="tiny muted mt-1">Fácil: 3 opciones y 25 s · Normal: 4 opciones y 15 s · Difícil: 5 opciones y 10 s (el tiempo solo cuenta en Contrarreloj).</p></div>
      </div>
      <div class="mode-grid mt-2" id="qzModes">${MODES.map(m => {
        const rec = Object.entries(best).filter(([k]) => k.startsWith(m.id + ':')).map(([, v]) => v);
        return `<button class="card" type="button" data-mode="${m.id}"><span class="ico" aria-hidden="true">${m.ico}</span><strong>${esc(m.name)}</strong><span class="small muted">${esc(m.desc)}</span>
        <span class="tiny">${m.id === 'daily' ? (dailyDone != null ? `Hoy: ${dailyDone}/10 ✔` : 'Pendiente hoy') : rec.length ? `Récord: ${Math.max(...rec)} pts` : 'Sin récord'}</span></button>`;
      }).join('')}</div>
      <p class="tiny muted mt-2">Partidas completadas: ${d.stats.quizzes || 0}. La XP del quiz no se puede repetir: el reto diario puntúa una vez al día y cada modo da un bonus único por una partida perfecta.</p>`;
    root.querySelector('#qzDiff').addEventListener('click', e => {
      const b = e.target.closest('[data-diff]'); if (!b) return;
      diffSel = b.dataset.diff;
      root.querySelectorAll('[data-diff]').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    });
    root.querySelector('#qzModes').addEventListener('click', e => {
      const b = e.target.closest('[data-mode]'); if (!b) return;
      play(b.dataset.mode, diffSel);
    });
  };

  const play = (mode, diff) => {
    const qs = buildQuestions(mode, diff, M);
    if (!qs.length) { toast('No hay suficientes datos visibles con tu nivel de spoilers para este modo.', { type: 'error' }); return; }
    const D = DIFFS[diff]; const timed = mode === 'timed';
    let i = 0, score = 0, points = 0; const log = [];
    const meta = MODES.find(m => m.id === mode);

    const show = () => {
      stopTimer();
      const q = qs[i];
      root.innerHTML = `<div class="card quiz-card">
        <div class="row-between"><span class="badge">${esc(meta.name)} · ${D.name}</span><span class="small">Pregunta ${i + 1}/${qs.length} · ${points} pts</span></div>
        ${timed ? `<div class="quiz-timer mt-1" aria-hidden="true"><span id="qzBar" style="width:100%"></span></div><p class="tiny muted" id="qzLeft" aria-live="polite">${D.time} s</p>` : ''}
        <p class="quiz-q" id="qzQ">${esc(q.q)}</p>
        <div class="quiz-opts" role="group" aria-labelledby="qzQ">${q.opts.map((o, k) => `<button class="btn" type="button" data-o="${k}">${String.fromCharCode(65 + k)}. ${esc(o)}</button>`).join('')}</div>
        <div id="qzExplain" class="mt-2" aria-live="polite"></div>
        <div class="row-between mt-2"><button class="btn btn-sm btn-ghost" type="button" data-quit>Salir</button><span class="tiny muted">Fuente: ${esc(q.src)}</span></div>
      </div>`;
      const started = Date.now();
      if (timed) {
        let left = D.time;
        timer = setInterval(() => {
          left--; const bar = root.querySelector('#qzBar'); if (!bar) return stopTimer();
          bar.style.width = (left / D.time * 100) + '%'; root.querySelector('#qzLeft').textContent = left + ' s';
          if (left <= 0) answer(null, started);
        }, 1000);
      }
      root.querySelector('.quiz-opts').addEventListener('click', e => { const b = e.target.closest('[data-o]'); if (b) answer(Number(b.dataset.o), started); });
      root.querySelector('[data-quit]').addEventListener('click', lobby);
      root.querySelector('[data-o]').focus();
    };

    const answer = (k, started) => {
      stopTimer();
      const q = qs[i]; const opts = root.querySelectorAll('[data-o]');
      if (opts[0].disabled) return;
      const ok = k != null && q.opts[k] === q.right;
      opts.forEach((b, j) => { b.disabled = true; if (q.opts[j] === q.right) b.classList.add('right'); else if (j === k) b.classList.add('wrong'); });
      if (ok) { score++; points += timed ? 10 + Math.max(0, D.time - Math.round((Date.now() - started) / 1000)) : 10; }
      log.push({ q: q.q, ok });
      const ex = q.html ? q.explain : esc(q.explain);
      root.querySelector('#qzExplain').innerHTML = `<div class="callout ${ok ? 'info' : 'warn'}"><span class="callout-ico" aria-hidden="true">${ok ? '✅' : '❌'}</span><div><strong>${ok ? '¡Correcto!' : k == null ? 'Se acabó el tiempo.' : 'No es correcto.'}</strong> ${ex}</div></div>
        <button class="btn btn-primary mt-1" type="button" id="qzNext">${i + 1 < qs.length ? 'Siguiente →' : 'Ver resultado'}</button>`;
      const next = root.querySelector('#qzNext');
      next.addEventListener('click', () => { i++; i < qs.length ? show() : finish(); });
      next.focus();
    };

    const finish = () => {
      stopTimer();
      const key = `${mode}:${mode === 'daily' ? 'daily' : diff}`;
      const prev = d.quiz.best[key] || 0;
      const record = points > prev;
      if (record) d.quiz.best[key] = points;
      d.stats.quizzes = (d.stats.quizzes || 0) + 1;
      if (mode === 'daily' && d.quiz.daily[today()] == null) {
        d.quiz.daily[today()] = score;
        const keys = Object.keys(d.quiz.daily).sort(); while (keys.length > 60) delete d.quiz.daily[keys.shift()];
        grantXP('quiz:daily:' + today(), 30, 'Reto diario del quiz completado');
      }
      if (score === qs.length) grantXP('quiz:perfect:' + key, 25, `Partida perfecta en ${meta.name}`);
      commit('quiz'); checkAchievements();
      root.innerHTML = `<div class="card quiz-card stack">
        <h2 class="mb-0">${score === qs.length ? '🏆 ¡Perfecto!' : score >= qs.length / 2 ? '👏 ¡Buen trabajo!' : '📚 Sigue practicando'}</h2>
        <p class="mb-0"><strong>${score}/${qs.length}</strong> aciertos · <strong>${points}</strong> puntos${record ? ' · <span class="badge">¡Nuevo récord!</span>' : ` · Récord: ${prev}`}</p>
        <ul class="checklist">${log.map(l => `<li class="${l.ok ? 'done' : ''}"><span aria-hidden="true">${l.ok ? '✅' : '❌'}</span><span class="cl-text small">${esc(l.q)}</span></li>`).join('')}</ul>
        <div class="row">${mode !== 'daily' ? '<button class="btn btn-primary" type="button" data-again>Jugar otra vez</button>' : ''}<button class="btn" type="button" data-lobby>Elegir otro modo</button></div>
      </div>`;
      root.querySelector('[data-lobby]').addEventListener('click', lobby);
      root.querySelector('[data-again]')?.addEventListener('click', () => play(mode, diff));
    };
    show();
  };

  // Detener el temporizador al salir de la página
  window.addEventListener('hashchange', stopTimer, { once: true });
  lobby();
}
