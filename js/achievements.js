/**
 * achievements.js — Logros PROPIOS de Leonida Hub.
 * Son independientes de los trofeos y logros oficiales del juego: solo premian
 * el uso de esta web (registrar progreso, explorar el mapa, planificar…).
 */
import { DB, places } from './data.js';
import { syncCards } from './cards.js';
import { P, commit, on, activeProfile, renameProfile } from './storage.js';
import { esc, toast, fmtNum, fmtDate, bar, animateBars, animateCounts, isHidden, confirmDialog } from './ui.js';

/** Avatar del perfil (emoji sobre degradado elegido por el usuario). */
export function profileAvatar(d = P(), size = '') {
  const a = d.avatar || {};
  return `<span class="p-avatar ${size}" style="background:linear-gradient(135deg,${esc(a.c1 || '#ff2e88')},${esc(a.c2 || '#8b3dff')})" aria-hidden="true">${esc(a.emoji || '🌴')}</span>`;
}

const n = o => Object.keys(o || {}).length;

/** Categorías de las insignias de Leonida Hub (no son trofeos del juego). */
export const ACH_CATS = { exploracion: 'Exploración', coleccionismo: 'Coleccionismo', vehiculos: 'Vehículos', fauna: 'Fauna', historia: 'Historia', cultura: 'Cultura', investigacion: 'Investigación', cuestionarios: 'Cuestionarios', progreso: 'Progreso' };
const xpKeys = (d, prefix) => Object.keys(d.xp || {}).filter(k => k.startsWith(prefix)).length;

/** Definición de logros: id, categoría, nombre, descripción, icono, XP y condición. */
export const ACHIEVEMENTS = [
  { id: 'bienvenida', cat: 'progreso', name: 'Bienvenido a Leonida', desc: 'Abre Leonida Hub por primera vez con un perfil.', icon: '🌴', xp: 50, test: () => true },
  { id: 'primera-mision', cat: 'historia', name: 'Primeros pasos', desc: 'Registra tu primera misión completada.', icon: '✦', xp: 50, test: d => n(d.missions) >= 1 },
  { id: 'capitulo-cerrado', cat: 'historia', name: 'Capítulo cerrado', desc: 'Completa todas las misiones de un capítulo.', icon: '📕', xp: 150, test: d => [1, 2, 3, 4, 5].some(c => { const ms = DB.missions.filter(m => m.chapter === c); return ms.length && ms.every(m => d.missions[m.id]); }) },
  { id: 'maestro-misiones', cat: 'historia', name: 'Maestro de las misiones', desc: 'Registra todas las misiones principales.', icon: '🎬', xp: 500, test: d => n(d.missions) >= DB.missions.length },
  { id: 'explorador', cat: 'exploracion', name: 'Explorador de Vice City', desc: 'Marca 10 lugares del mapa como visitados.', icon: '🧭', xp: 150, test: d => n(d.places.visited) >= 10 },
  { id: 'cartografo', cat: 'exploracion', name: 'Cartógrafo', desc: 'Añade 3 marcadores personales al mapa.', icon: '📍', xp: 100, test: d => d.markers.length >= 3 },
  { id: 'rutero', cat: 'exploracion', name: 'Hoja de ruta', desc: 'Planifica una ruta de 3 paradas o más en Leonida Maps.', icon: '🗺', xp: 60, test: d => (d.route || []).length >= 3 },
  { id: 'todos-condados', cat: 'exploracion', name: 'Seis condados', desc: 'Visita al menos un lugar de cada condado.', icon: '🧳', xp: 150, test: d => DB.locations.filter(r => r.kind === 'region').every(r => places().some(p => p.region === r.id && d.places.visited[p.id])) },
  { id: 'turista', cat: 'exploracion', name: 'Turista de lujo', desc: 'Visita todos los lugares turísticos del mapa.', icon: '📸', xp: 120, test: d => { const t = places().filter(p => p.category === 'turisticos'); return t.length && t.every(p => d.places.visited[p.id]); } },
  { id: 'coleccionista-vehiculos', cat: 'vehiculos', name: 'Coleccionista de vehículos', desc: 'Marca 10 vehículos con «Lo tengo».', icon: '🚗', xp: 200, test: d => n(d.vehicles.owned) >= 10 },
  { id: 'garajista', cat: 'vehiculos', name: 'Dueño del concesionario', desc: 'Crea un garaje personalizado.', icon: '🏁', xp: 60, test: d => d.garage.lists.length >= 1 },
  { id: 'tuner', cat: 'vehiculos', name: 'Tuneador', desc: 'Guarda una configuración en Leonida Customs.', icon: '🎨', xp: 60, test: d => d.customs.length >= 1 },
  { id: 'ojo-critico', cat: 'vehiculos', name: 'Ojo crítico', desc: 'Usa un comparador.', icon: '⚖', xp: 60, test: d => (d.stats.compares || 0) >= 1 },
  { id: 'experto-armas', cat: 'coleccionismo', name: 'Experto en armas', desc: 'Registra 15 armas conseguidas.', icon: '🎯', xp: 200, test: d => n(d.weapons.owned) >= 15 },
  { id: 'album-5', cat: 'coleccionismo', name: 'Álbum empezado', desc: 'Desbloquea 5 cartas de Leonida.', icon: '🃏', xp: 60, test: d => n(d.cards?.unlocked) >= 5 },
  { id: 'album-25', cat: 'coleccionismo', name: 'Coleccionista de cartas', desc: 'Desbloquea 25 cartas de Leonida.', icon: '🎴', xp: 200, test: d => n(d.cards?.unlocked) >= 25 },
  { id: 'curador', cat: 'coleccionismo', name: 'Curador', desc: 'Guarda 5 fichas de la enciclopedia en favoritos.', icon: '⭐', xp: 60, test: d => Object.keys(d.favs).length >= 5 },
  { id: 'naturalista', cat: 'fauna', name: 'Naturalista', desc: 'Marca como vistos todos los puntos de fauna del mapa.', icon: '🐊', xp: 120, test: d => { const a = places().filter(p => p.category === 'animales'); return a.length && a.every(p => d.places.visited[p.id]); } },
  { id: 'fauna-cartas', cat: 'fauna', name: 'Guía de campo', desc: 'Desbloquea 3 cartas de animales.', icon: '🦩', xp: 80, test: d => Object.keys(d.cards?.unlocked || {}).filter(k => k.startsWith('animal:')).length >= 3 },
  { id: 'historiador', cat: 'cultura', name: 'Historiador de la saga', desc: 'Visita el Museo GTA.', icon: '🏛', xp: 40, test: d => xpKeys(d, 'museum:') >= 1 },
  { id: 'lector', cat: 'cultura', name: 'Lector voraz', desc: 'Abre 10 fichas distintas de la enciclopedia.', icon: '📖', xp: 100, test: d => xpKeys(d, 'ency:') >= 10 },
  { id: 'periodista', cat: 'cultura', name: 'Lector del Times', desc: 'Abre la portada de Leonida Times.', icon: '🗞', xp: 30, test: d => xpKeys(d, 'times:') >= 1 },
  { id: 'cazador-secretos', cat: 'investigacion', name: 'Cazador de secretos', desc: 'Descubre 10 secretos o misterios.', icon: '👁', xp: 200, test: d => n(d.secrets) >= 10 },
  { id: 'detective', cat: 'investigacion', name: 'Detective', desc: 'Pon 5 tarjetas y 3 conexiones en el tablero de investigación.', icon: '🧷', xp: 120, test: d => (d.board?.nodes || []).length >= 5 && (d.board?.links || []).length >= 3 },
  { id: 'sabueso', cat: 'investigacion', name: 'Sabueso', desc: 'Haz 10 búsquedas con el buscador global.', icon: '🔎', xp: 60, test: d => (d.stats.searches || 0) >= 10 },
  { id: 'consultor', cat: 'investigacion', name: 'Consulta a Leonida AI', desc: 'Haz 5 preguntas al asistente.', icon: '🤖', xp: 50, test: d => (d.stats.assistant || 0) >= 5 },
  { id: 'quiz-novato', cat: 'cuestionarios', name: 'Concursante', desc: 'Completa 1 partida de quiz o minijuego.', icon: '❓', xp: 50, test: d => (d.stats.quizzes || 0) >= 1 },
  { id: 'quiz-experto', cat: 'cuestionarios', name: 'Enciclopedia andante', desc: 'Completa 10 partidas de quiz o minijuegos.', icon: '🧠', xp: 150, test: d => (d.stats.quizzes || 0) >= 10 },
  { id: 'quiz-perfecto', cat: 'cuestionarios', name: 'Sin fallos', desc: 'Consigue una partida perfecta en cualquier modo.', icon: '💯', xp: 100, test: d => xpKeys(d, 'quiz:perfect:') >= 1 },
  { id: 'quiz-diario', cat: 'cuestionarios', name: 'Constancia', desc: 'Completa 7 retos diarios del quiz.', icon: '📅', xp: 150, test: d => Object.keys(d.quiz?.daily || {}).length >= 7 },
  { id: 'cazatrofeos', cat: 'progreso', name: 'Cazatrofeos', desc: 'Registra 25 trofeos oficiales conseguidos.', icon: '🏆', xp: 250, test: d => n(d.trophies) >= 25 },
  { id: 'rumbo-platino', cat: 'progreso', name: 'Rumbo al platino', desc: 'Registra todos los trofeos del juego.', icon: '💎', xp: 500, test: d => n(d.trophies) >= DB.trophies.length },
  { id: 'completista', cat: 'progreso', name: 'Completista', desc: 'Llega al 100 % en todos los bloques de la checklist de la web.', icon: '👑', xp: 1000, test: d => DB.completion.every(b => (Number(d.completion[b.id]) || 0) >= b.need) },
  { id: 'planificador', cat: 'progreso', name: 'Planificador', desc: 'Crea 3 objetivos personales.', icon: '🗒', xp: 80, test: d => d.goals.length >= 3 },
  { id: 'estratega', cat: 'progreso', name: 'Estratega', desc: 'Guarda una lista del planificador de sesiones.', icon: '⏳', xp: 60, test: d => d.sessions.length >= 1 },
  { id: 'retador', cat: 'progreso', name: 'Retador', desc: 'Completa 5 retos del centro de retos.', icon: '🎯', xp: 120, test: d => n(d.challenges?.done) >= 5 },
  { id: 'cronista', cat: 'progreso', name: 'Cronista de Leonida', desc: 'Escribe al menos 100 caracteres en el bloc de notas.', icon: '✍', xp: 60, test: d => (d.notes || '').length >= 100 },
  { id: 'diarista', cat: 'progreso', name: 'Diario de a bordo', desc: 'Escribe 3 entradas en el diario de partida.', icon: '📔', xp: 100, test: d => d.diary.length >= 3 },
  { id: 'mente-financiera', cat: 'progreso', name: 'Mente financiera', desc: 'Usa la calculadora de ahorro.', icon: '🏦', xp: 60, test: d => (d.stats.calcUses || 0) >= 1 },
  { id: 'maraton', cat: 'progreso', name: 'Maratón en Leonida', desc: 'Registra 50 horas de juego.', icon: '⏱', xp: 150, test: d => d.hours.reduce((s, h) => s + (Number(h.hours) || 0), 0) >= 50 },
  { id: 'copia-seguridad', cat: 'progreso', name: 'Copia de seguridad', desc: 'Exporta tu progreso a un archivo JSON.', icon: '💾', xp: 80, test: d => (d.stats.exports || 0) >= 1 }
];

/** Rangos de Leonida Hub (solo de esta web, no del juego). */
export const RANKS = [
  { from: 1, name: 'Recién llegado', icon: '🌴' },
  { from: 8, name: 'Explorador', icon: '🧭' },
  { from: 16, name: 'Conductor', icon: '🚗' },
  { from: 26, name: 'Coleccionista', icon: '💎' },
  { from: 38, name: 'Investigador', icon: '🔎' },
  { from: 52, name: 'Veterano', icon: '🌆' },
  { from: 68, name: 'Maestro de Leonida', icon: '🏝' },
  { from: 85, name: 'Leyenda de Vice City', icon: '👑' }
];
export const MAX_LEVEL = 100;
export const rankOf = level => [...RANKS].reverse().find(r => level >= r.from);

/**
 * XP por el estado ACTUAL del registro (si desmarcas algo, deja de contar):
 * así nadie puede sumar XP infinita marcando y desmarcando.
 */
export function stateXP(d = P()) {
  let xp = n(d.missions) * 10 + n(d.trophies) * 15 + n(d.vehicles.owned) * 5 + n(d.weapons.owned) * 5 + n(d.secrets) * 10 + n(d.places.visited) * 4;
  if (DB.completion) xp += DB.completion.reduce((s, b) => s + Math.round(Math.min(1, (Number(d.completion[b.id]) || 0) / b.need) * 30), 0);
  return xp;
}
/** XP de acciones únicas (quiz, diario, enciclopedia, retos…). Cada clave solo puntúa una vez. */
export function bonusXP(d = P()) { return Object.values(d.xp || {}).reduce((s, v) => s + (Number(v) || 0), 0); }
/** XP total = logros + registro actual + acciones únicas. */
export function totalXP(d = P()) {
  return ACHIEVEMENTS.reduce((s, a) => s + (d.achievements[a.id] ? a.xp : 0), 0) + stateXP(d) + bonusXP(d);
}
/**
 * Umbral del nivel L (1–100): 6·(L−1)^1,85 XP. Nivel 10 ≈ 350 XP, nivel 50 ≈ 8.000 XP,
 * nivel 100 ≈ 29.500 XP: llegar arriba exige completar casi todo y mucha constancia.
 */
export const threshold = L => Math.round(6 * Math.pow(L - 1, 1.85));
export function levelInfo(d = P()) {
  const total = totalXP(d);
  // Con prestigio, el nivel se calcula con la XP ganada desde que se activó
  const xp = Math.max(0, total - (Number(d.prestigeBase) || 0));
  let level = 1;
  while (level < MAX_LEVEL && threshold(level + 1) <= xp) level++;
  const cur = threshold(level), next = level < MAX_LEVEL ? threshold(level + 1) : null;
  const rank = rankOf(level);
  const chosen = d.title && d.achievements[d.title] ? ACHIEVEMENTS.find(a => a.id === d.title)?.name : null;
  return { xp, total, level, rank, prestige: Number(d.prestige) || 0, title: chosen || rank.name, next, progress: next ? Math.round((xp - cur) / (next - cur) * 100) : 100 };
}
/** Prestigio opcional: solo con nivel 100. Vuelve al nivel 1 y suma una estrella de prestigio. */
export function doPrestige() {
  const d = P(); const l = levelInfo(d);
  if (l.level < MAX_LEVEL) return false;
  d.prestige = (Number(d.prestige) || 0) + 1; d.prestigeBase = l.total;
  logActivity('xp', 'prestige:' + d.prestige, `Prestigio ${d.prestige} activado`);
  commit('xp'); return true;
}

/**
 * Concede XP por una acción única. Devuelve true si es la primera vez.
 * key debe identificar la acción (p. ej. "quiz:daily:2026-12-08").
 */
export function grantXP(key, amount, text = '') {
  const d = P();
  if (!d.xp) d.xp = {};
  if (d.xp[key] != null) return false;
  d.xp[key] = Math.max(0, Math.min(500, Number(amount) || 0));
  if (text) logActivity('xp', key, text);
  commit('xp');
  if (text) toast(`${text} · +${amount} XP`, { type: 'success', icon: '⭐', duration: 2600 });
  return true;
}

/* ---------------- Historial de actividad ---------------- */
export function logActivity(type, id, text = '') {
  const d = P();
  d.activity.unshift({ t: new Date().toISOString(), type, id, text: String(text).slice(0, 160) });
  if (d.activity.length > 300) d.activity.length = 300;
}
const TRACKED = [
  ['mission', d => d.missions], ['trophy', d => d.trophies], ['vehicle', d => d.vehicles.owned], ['weapon', d => d.weapons.owned],
  ['secret', d => d.secrets], ['place', d => d.places.visited],
  ['block', d => Object.fromEntries((DB.completion || []).filter(b => (Number(d.completion[b.id]) || 0) >= b.need).map(b => [b.id, 1]))]
];
let snap = null; let snapProfile = null;
function takeSnap(d) { return Object.fromEntries(TRACKED.map(([k, f]) => [k, new Set(Object.keys(f(d) || {}))])); }
/** Compara el registro con la última foto y anota lo nuevo en el historial. */
function trackActivity() {
  const d = P();
  if (snapProfile !== d) { snap = takeSnap(d); snapProfile = d; return; }
  const now = takeSnap(d);
  for (const [k] of TRACKED) for (const id of now[k]) if (!snap[k].has(id)) logActivity(k, id);
  snap = now;
  // Una foto al día del % registrado para el gráfico de evolución
  import('./progress.js').then(({ computeProgress }) => {
    const today = new Date().toISOString().slice(0, 10);
    const pctNow = computeProgress().overall;
    const last = d.snapshots[d.snapshots.length - 1];
    if (last && last.date === today) last.pct = pctNow; else d.snapshots.push({ date: today, pct: pctNow });
    if (d.snapshots.length > 400) d.snapshots.splice(0, d.snapshots.length - 400);
  });
}

/** Texto legible de una entrada del historial (respeta los spoilers al pintarla). */
export function activityText(a, hidden = () => false) {
  const names = { mission: ['✦', 'Misión completada', 'missions', '#/misiones/'], trophy: ['🏆', 'Trofeo conseguido', 'trophies', '#/trofeos'], vehicle: ['🚗', 'Vehículo registrado', 'vehicles', '#/vehiculos/'], weapon: ['🎯', 'Arma conseguida', 'weapons', '#/armas/'], secret: ['👁', 'Secreto descubierto', 'secrets', '#/secretos/'], place: ['📍', 'Lugar visitado', 'locations', '#/mapa/'], block: ['✅', 'Bloque del 100 % completado', 'completion', '#/100'] };
  if (a.type === 'xp') return { icon: '⭐', text: a.text, href: '#/logros' };
  if (a.type === 'note') return { icon: '✍', text: a.text, href: '#/diario' };
  const m = names[a.type]; if (!m) return { icon: '•', text: a.text || a.type, href: '#/panel' };
  const item = (DB[m[2]] || []).find(x => x.id === a.id);
  const sp = item ? Math.max(Number(item.spoiler) || 0, item.hidden ? 1 : 0) : 0;
  const name = !item ? a.id : hidden(sp, item.chapter) ? 'contenido con spoiler' : item.name;
  return { icon: m[0], text: `${m[1]}: ${name}`, href: m[3] + (m[3].endsWith('/') ? a.id : '') };
}

/** Comprueba logros nuevos y los anuncia con una animación. */
let checking = false;
export function checkAchievements({ silent = false } = {}) {
  if (checking || !DB.missions) return [];
  checking = true;
  try { syncCards({ silent }); } catch (e) { console.warn(e); }
  const d = P();
  const unlocked = [];
  for (const a of ACHIEVEMENTS) {
    if (!d.achievements[a.id]) {
      let ok = false;
      try { ok = a.test(d); } catch { ok = false; }
      if (ok) { d.achievements[a.id] = new Date().toISOString(); unlocked.push(a); }
    }
  }
  if (unlocked.length) {
    commit('achievement');
    if (!silent) unlocked.forEach((a, i) => setTimeout(() => toast(`${a.name} · +${a.xp} XP`, { type: 'achievement', title: 'Logro de la web desbloqueado', icon: a.icon, duration: 5200 }), i * 600));
    window.dispatchEvent(new CustomEvent('achievements', { detail: unlocked }));
    if (!silent) import('./notify.js').then(m => unlocked.forEach(a => m.notify('badges', `${a.icon} ${a.name}`, `${a.desc} (+${a.xp} XP)`, '#/logros'))).catch(() => {});
  }
  checking = false;
  return unlocked;
}

/** Engancha la comprobación automática a cada cambio de progreso. */
export function initAchievements() {
  let t = null;
  trackActivity();
  on('progress', reason => { if (reason === 'achievement' || reason === 'xp') return; trackActivity(); clearTimeout(t); t = setTimeout(() => checkAchievements(), 400); });
  on('profile', () => { trackActivity(); setTimeout(() => checkAchievements({ silent: true }), 50); });
}

/* ---------------- Perfil 3.0: nivel, prestigio, vitrina e insignias ---------------- */
const EMOJIS = ['🌴', '🦩', '🐊', '🌅', '🏎', '🛥', '🎯', '💎', '👑', '🕶', '🌊', '🎧', '🔥', '⭐', '🐬', '🌺'];
const GRADS = [['#ff2e88', '#8b3dff'], ['#19e6d4', '#8b3dff'], ['#ff8a3d', '#ff2e88'], ['#ffd23f', '#ff8a3d'], ['#3ddc84', '#19e6d4'], ['#6bb8ff', '#19e6d4'], ['#111111', '#ff2e88']];
export const SHOWCASE_MAX = 6;

export function renderAchievements(view) {
  const prof = activeProfile();
  const d = P();
  if (!d.profile) d.profile = { region: null, bio: '' };
  if (!Array.isArray(d.showcase)) d.showcase = [];
  const lvl = levelInfo();
  const got = ACHIEVEMENTS.filter(a => d.achievements[a.id]).length;
  const achXP = ACHIEVEMENTS.reduce((s, a) => s + (d.achievements[a.id] ? a.xp : 0), 0);
  const unlockedList = ACHIEVEMENTS.filter(a => d.achievements[a.id]);
  const regions = (DB.locations || []).filter(r => r.kind === 'region');
  const hours = d.hours.reduce((s, h) => s + (Number(h.hours) || 0), 0);
  const showcase = d.showcase.map(id => ACHIEVEMENTS.find(a => a.id === id && d.achievements[id])).filter(Boolean);
  const cat = achCat;
  const stars = lvl.prestige ? `<span class="prestige-stars" title="Prestigio ${lvl.prestige}">${'★'.repeat(Math.min(lvl.prestige, 10))}${lvl.prestige > 10 ? '+' : ''}</span>` : '';

  view.innerHTML = `
  <div class="page-head"><div><div class="eyebrow">Solo de esta web</div><h1>Perfil del jugador</h1>
  <p>Experiencia, niveles (1–100), rangos, prestigio e insignias pertenecen <strong>únicamente a Leonida Hub</strong>. No son trofeos de PlayStation ni logros de Xbox y no afectan a tu partida.</p></div>
  <div class="row"><button class="btn" type="button" id="pCard">🪪 Tarjeta de jugador</button><a class="btn btn-ghost" href="#/ajustes">Partidas guardadas</a></div></div>

  <div class="grid grid-3">
    <div class="card card-neon row" style="gap:18px">${profileAvatar(d, 'xl')}
      <div style="flex:1;min-width:0"><div class="eyebrow">${lvl.rank.icon} ${esc(lvl.rank.name)} ${stars}</div><h2 class="mb-0">Nivel ${lvl.level}</h2><p class="muted mb-1">${esc(prof.name)} · ${esc(lvl.title)}</p>${bar(lvl.progress, 'teal')}
      <p class="tiny muted mt-1">${fmtNum(lvl.xp)} XP${lvl.prestige ? ` (desde el prestigio · total ${fmtNum(lvl.total)})` : ''}${lvl.next ? ` · nivel ${lvl.level + 1} a ${fmtNum(lvl.next)} XP` : ' · nivel máximo'}</p>
      ${lvl.level >= MAX_LEVEL ? '<button class="btn btn-sm mt-1" type="button" id="prestige">✦ Activar prestigio</button>' : ''}</div></div>
    <div class="card"><div class="stat"><span class="stat-value"><span data-count="${got}">0</span> / ${ACHIEVEMENTS.length}</span><span class="stat-label">insignias desbloqueadas</span></div>${bar(Math.round(got / ACHIEVEMENTS.length * 100))}
      <table class="mt-1 small"><tbody><tr><td>Insignias</td><td class="num">${fmtNum(achXP)} XP</td></tr><tr><td>Tu registro actual</td><td class="num">${fmtNum(stateXP(d))} XP</td></tr><tr><td>Acciones únicas (quiz, retos, lecturas…)</td><td class="num">${fmtNum(bonusXP(d))} XP</td></tr></tbody></table></div>
    <div class="card"><h3>Cómo se gana XP</h3><ul class="small muted mb-0"><li>Misión 10 · trofeo 15 · secreto 10 · vehículo o arma 5 · lugar 4 · bloque del 100 % hasta 30.</li><li>Si desmarcas algo, esa XP deja de contar: no se puede «farmear».</li><li>Quiz, retos y descubrimientos dan XP <strong>una sola vez</strong> por acción.</li><li>Nivel 100 ≈ ${fmtNum(threshold(MAX_LEVEL))} XP. El prestigio es opcional: vuelves al nivel 1 y ganas una estrella; tus insignias y tu registro no se tocan.</li></ul></div>
  </div>

  <h2 class="section-title mt-3">Vitrina</h2>
  <div class="card"><div class="showcase" id="showcase">${showcase.length ? showcase.map(a => `<div class="showcase-item"><span class="ach-badge" aria-hidden="true">${a.icon}</span><strong class="small">${esc(a.name)}</strong><span class="tiny muted">${esc(ACH_CATS[a.cat] || '')}</span></div>`).join('') : '<p class="muted small mb-0">Elige hasta 6 insignias desbloqueadas con el botón ☆ de cada una para mostrarlas aquí y en tu tarjeta de jugador.</p>'}</div></div>

  <div class="grid grid-2 mt-3">
    <div class="card stack"><h2>Datos del perfil</h2>
      <label class="field" for="pName">Nombre de usuario<input id="pName" maxlength="40" value="${esc(prof.name)}" autocomplete="off"><small>Solo se guarda en este navegador.</small></label>
      <label class="field" for="pRegion">Región favorita<select id="pRegion"><option value="">Sin elegir</option>${regions.map(r => `<option value="${esc(r.id)}" ${d.profile.region === r.id ? 'selected' : ''}>${esc(r.name)}</option>`).join('')}</select></label>
      <label class="field" for="pStart">Fecha de inicio de tu partida<input id="pStart" type="date" value="${esc(d.game.startDate || '')}"></label>
      <label class="field" for="pBio">Lema (opcional)<input id="pBio" maxlength="80" value="${esc(d.profile.bio || '')}" placeholder="Ej.: Del pantano a Vice Beach"></label>
      <p class="tiny muted mb-0">Horas registradas: <strong>${fmtNum(Math.round(hours * 10) / 10)} h</strong> (desde el diario/planificador). Perfil creado el ${fmtDate(prof.created)}.</p>
    </div>
    <div class="card stack"><h2>Personaliza tu avatar</h2>
      <div><span class="small">Avatar</span><div class="chips mt-1" id="avEmoji">${EMOJIS.map(e => `<button class="chip" type="button" data-em="${e}" aria-pressed="${d.avatar.emoji === e}" aria-label="Avatar ${e}">${e}</button>`).join('')}</div></div>
      <div><span class="small">Colores</span><div class="chips mt-1" id="avGrad">${GRADS.map((g, i) => `<button class="chip swatch" type="button" data-gr="${i}" aria-pressed="${d.avatar.c1 === g[0] && d.avatar.c2 === g[1]}" aria-label="Combinación ${i + 1}" style="background:linear-gradient(135deg,${g[0]},${g[1]})"></button>`).join('')}</div></div>
      <label class="field" for="titleSel">Título visible<select id="titleSel"><option value="">Rango automático (${esc(lvl.rank.name)})</option>${unlockedList.map(a => `<option value="${a.id}" ${d.title === a.id ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</select><small>Cada insignia desbloqueada te da su título.</small></label>
    </div>
  </div>

  <div class="grid grid-2 mt-3">
    <div class="card"><h2>Rangos</h2><ol class="rank-list">${RANKS.map(r => `<li class="${lvl.level >= r.from ? 'done' : ''}"><span aria-hidden="true">${r.icon}</span> <strong>${esc(r.name)}</strong> <span class="tiny muted">desde el nivel ${r.from} (${fmtNum(threshold(r.from))} XP)</span></li>`).join('')}</ol></div>
    <div class="card"><div class="row-between"><h2 class="mb-0">Historial de actividad</h2><span class="tiny muted">${d.activity.length} registros</span></div>
      <ul class="activity mt-1">${d.activity.slice(0, 20).map(a => { const x = activityText(a, isHidden); return `<li><span aria-hidden="true">${x.icon}</span><a href="${x.href}">${esc(x.text)}</a><time class="tiny muted">${fmtDate(a.t, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</time></li>`; }).join('') || '<li class="muted small">Aún no hay actividad: marca una misión, un trofeo o un lugar.</li>'}</ul>
      <p class="tiny mb-0"><a href="#/estadisticas">Ver el centro de estadísticas →</a></p></div>
  </div>

  <div class="row-between mt-3"><h2 class="section-title mb-0">Insignias de Leonida Hub</h2></div>
  <div class="chips mt-1" id="catChips" role="group" aria-label="Filtrar por categoría">
    <button class="chip" type="button" data-cat="all" aria-pressed="${cat === 'all'}">Todas</button>
    ${Object.entries(ACH_CATS).map(([k, v]) => { const all = ACHIEVEMENTS.filter(a => a.cat === k); const g = all.filter(a => d.achievements[a.id]).length; return `<button class="chip" type="button" data-cat="${k}" aria-pressed="${cat === k}">${esc(v)} <span class="tiny muted">${g}/${all.length}</span></button>`; }).join('')}
  </div>
  <div class="grid grid-auto mt-2 stagger" id="achGrid">
    ${ACHIEVEMENTS.filter(a => cat === 'all' || a.cat === cat).map(a => {
      const when = d.achievements[a.id]; const inShow = d.showcase.includes(a.id);
      return `<div class="card ach-card ${when ? 'unlocked' : ''}" id="ach-${a.id}"><div class="ach-badge" aria-hidden="true">${a.icon}</div>
        <div style="flex:1;min-width:0"><h3 class="mb-0">${esc(a.name)}</h3><p class="small muted mb-0">${esc(a.desc)}</p>
        <p class="tiny mb-0"><strong>+${a.xp} XP</strong> · ${esc(ACH_CATS[a.cat] || '')} · ${when ? `Desbloqueada el ${fmtDate(when)}` : 'Bloqueada'}</p></div>
        ${when ? `<button class="icon-btn" type="button" data-show="${a.id}" aria-pressed="${inShow}" aria-label="${inShow ? 'Quitar de' : 'Poner en'} la vitrina: ${esc(a.name)}" title="Vitrina">${inShow ? '★' : '☆'}</button>` : ''}</div>`;
    }).join('')}
  </div>`;
  animateBars(view); animateCounts(view);
  const rerender = () => renderAchievements(view);
  view.querySelector('#avEmoji').addEventListener('click', e => { const b = e.target.closest('[data-em]'); if (!b) return; d.avatar.emoji = b.dataset.em; commit('avatar'); rerender(); });
  view.querySelector('#avGrad').addEventListener('click', e => { const b = e.target.closest('[data-gr]'); if (!b) return; const g = GRADS[b.dataset.gr]; d.avatar.c1 = g[0]; d.avatar.c2 = g[1]; commit('avatar'); rerender(); });
  view.querySelector('#titleSel').addEventListener('change', e => { d.title = e.target.value || null; commit('title'); rerender(); });
  view.querySelector('#pName').addEventListener('change', e => { const v = e.target.value.trim(); if (v) { renameProfile(prof.id, v); toast('Nombre actualizado', { type: 'success' }); } else e.target.value = prof.name; });
  view.querySelector('#pRegion').addEventListener('change', e => { d.profile.region = e.target.value || null; commit('profile-data'); });
  view.querySelector('#pStart').addEventListener('change', e => { d.game.startDate = e.target.value || null; commit('profile-data'); });
  view.querySelector('#pBio').addEventListener('change', e => { d.profile.bio = e.target.value.replace(/[\u0000-\u001f]/g, '').slice(0, 80); commit('profile-data'); });
  view.querySelector('#catChips').addEventListener('click', e => { const b = e.target.closest('[data-cat]'); if (!b) return; achCat = b.dataset.cat; rerender(); });
  view.querySelector('#achGrid').addEventListener('click', e => {
    const b = e.target.closest('[data-show]'); if (!b) return;
    const id = b.dataset.show; const i = d.showcase.indexOf(id);
    if (i >= 0) d.showcase.splice(i, 1);
    else if (d.showcase.length >= SHOWCASE_MAX) { toast(`La vitrina admite ${SHOWCASE_MAX} insignias. Quita una antes.`, { type: 'warn' }); return; }
    else d.showcase.push(id);
    commit('showcase'); rerender();
  });
  view.querySelector('#pCard').addEventListener('click', () => import('./games.js').then(m => m.shareCard()));
  view.querySelector('#prestige')?.addEventListener('click', async () => {
    if (!await confirmDialog('Volverás al nivel 1 y ganarás una estrella de prestigio. Tus insignias, títulos y todo tu registro se conservan. ¿Activar el prestigio?', { title: 'Prestigio', okText: 'Activar' })) return;
    if (doPrestige()) { toast('¡Prestigio activado!', { type: 'achievement', icon: '✦' }); rerender(); }
  });
  if (prevUnlock) window.removeEventListener('achievements', prevUnlock);
  const onUnlock = prevUnlock = e => e.detail.forEach(a => { const el = view.querySelector('#ach-' + a.id); if (el) { el.classList.add('unlocked', 'just-unlocked'); } });
  window.addEventListener('achievements', onUnlock);
  return () => { window.removeEventListener('achievements', onUnlock); prevUnlock = null; };
}let prevUnlock = null;
let achCat = 'all';
