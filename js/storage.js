/**
 * storage.js — Persistencia local de Leonida Hub.
 *  - Ajustes globales y perfiles de jugador en LocalStorage (se guardan solos).
 *  - Ediciones del panel de administración en IndexedDB (pueden ser grandes).
 *  - Exportación / importación / restablecimiento del progreso en JSON.
 * Nada sale del navegador: no hay servidor ni conexión con Rockstar Games.
 */

const SETTINGS_KEY = 'leonidaHub.settings';
const PROFILES_KEY = 'leonidaHub.profiles';
const SCHEMA_VERSION = 1;

/* ---------------- Ajustes globales ---------------- */
const DEFAULT_SETTINGS = {
  theme: null,          // 'dark' | 'light' | null (sigue al sistema)
  palette: 'sunset',    // sunset · midnight · neon · ocean · classic · amoled · custom
  customColors: { a: '#ff2e88', b: '#19e6d4', bg: '#0b0614' },
  autoTheme: { on: false, day: 'light', night: 'midnight', dayFrom: 8, nightFrom: 20 },
  contrast: 'normal',      // normal · high
  notify: { updates: true, goals: true, badges: true, reminders: true, content: true, fixes: true, browser: false },
  navMode: 'menu',         // menu · phone (interfaz de teléfono como lanzador principal)
  companion: false,        // modo compañero (móvil junto a la consola)
  wakeLock: false,
  lastRoute: null,         // para «Continuar donde lo dejé»
  fontScale: 1,         // 0.9 · 1 · 1.1 · 1.25
  motion: 'full',       // full · soft · none
  background: 'scene',  // scene · gradient · plain
  density: 'comfortable', // comfortable · compact
  spoilerLevel: 0,      // 0 sin spoilers · 1 leves · 2 todo
  spoilerChapter: false, // true = «hasta mi capítulo actual»
  reduceMotion: false,
  platform: 'ps',       // 'ps' | 'xbox'
  seenSplash: false,
  homeLayout: null,     // { order: [...ids], hidden: {id: true} }
  searchHistory: [],
  phoneWallpaper: 'sunset'
};

export const settings = { ...DEFAULT_SETTINGS, ...readJSON(SETTINGS_KEY, {}) };

export function saveSettings(patch = {}) {
  Object.assign(settings, patch);
  writeJSON(SETTINGS_KEY, settings);
  emit('settings', settings);
}
/** Guarda ajustes sin avisar al resto de la app (para datos internos como la última página visitada). */
export function saveSettingsQuiet(patch = {}) { Object.assign(settings, patch); writeJSON(SETTINGS_KEY, settings); }

/* ---------------- Perfiles ---------------- */
export function emptyProfileData() {
  return {
    missions: {},                 // id -> fecha ISO de completado
    trophies: {},                 // id -> fecha ISO
    vehicles: { owned: {}, fav: {} },
    weapons: { owned: {}, fav: {} },
    collectibles: {},             // id -> cantidad encontrada
    completion: {},               // id del bloque del 100 % -> cantidad
    secrets: {},                  // id -> fecha
    places: { visited: {}, fav: {}, notes: {} }, // id -> fecha / nota
    markers: [],                  // marcadores personales del mapa
    chapterChecks: {},            // "c1-3" -> true (checklist de perdibles)
    customChecklist: [],          // {id, text, done}
    goals: [],                    // {id, text, done, created, source}
    shopping: [],                 // {id, name, price, bought}
    shoppingBudget: 0,
    notes: '',
    hours: [],                    // {id, date, hours, note}
    money: { cash: 0, bank: 0, family: 0 },
    officialPct: null,            // % oficial que el jugador ve en el juego (manual)
    savingsCalc: null,
    achievements: {},             // id -> fecha de desbloqueo
    stats: { searches: 0, compares: 0, exports: 0, calcUses: 0, quizzes: 0, assistant: 0 },
    /* ---- 2.0 ---- */
    game: { platform: null, startDate: null, chapter: null }, // chapter null = automático
    xp: {},                       // clave única -> XP (cada acción da XP una sola vez)
    activity: [],                 // {t, type, id, text}: historial (máx. 300)
    avatar: { emoji: '🌴', c1: '#ff2e88', c2: '#8b3dff' },
    title: null,                  // título elegido (id de logro desbloqueado)
    favs: {},                     // "categoria:id" -> fecha (enciclopedia)
    garage: { lists: [], wish: {}, paid: {}, notes: {}, photos: {}, rating: {} },
    customs: [],                  // configuraciones de Leonida Customs
    diary: [],                    // entradas del diario
    sessions: [],                 // listas del planificador de sesiones
    route: [],                    // planificador de rutas del mapa (ids)
    quiz: { best: {}, daily: {}, answered: {} },
    snapshots: [],                // {date, pct} evolución del progreso (1 por día)
    // --- Next Generation (3.0) ---
    showcase: [],                 // vitrina: ids de insignias elegidas (máx. 6)
    prestige: 0, prestigeBase: 0, // prestigio opcional al llegar al nivel 100
    profile: { region: null, bio: '' },
    cards: { unlocked: {}, fav: {} },          // cartas de Leonida: id -> fecha
    challenges: { done: {}, custom: [] },      // retos: clave periodo -> fecha
    board: { nodes: [], links: [] },           // tablero de investigación
    reminders: [],                              // recordatorios personales {id, text, at, done}
    // --- Ultimate Experience (4.0) ---
    fauna: { sightings: [], fav: {} },          // avistamientos registrados a mano {id, species, date, region, note}
    visit: { itineraries: [] },                 // itinerarios de Visit Leonida {id, name, stops: [placeId]}
    radio: { fav: {}, lists: [] },              // emisoras favoritas y listas {id, name, stations: []}
    decisions: { checks: {}, relation: null, profile: null } // registro personal del simulador de decisiones
  };
}

/** Formato aceptado para IDs de partida importados (los de newId(): «p-…-…»). */
const VALID_PROFILE_ID = /^[a-z0-9][a-z0-9-]{0,39}$/;
function newId(prefix = 'p') {
  return prefix + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7);
}

/**
 * Registros que se unieron en otro y dejaron de existir: id antiguo -> id que lo sustituye.
 * 12.0.0 (T-015): «Twist Wrist» y «Smash, Grab» son una sola misión, «Twist Wrist, Smash, Grab».
 */
export const MERGED_IDS = { missions: { 'c2-13-smash-grab': 'c2-12-twist-wrist' } };

function loadProfiles() {
  const stored = readJSON(PROFILES_KEY, null);
  if (stored && stored.list && Object.keys(stored.list).length) {
    // Rellena campos nuevos en perfiles antiguos (migración suave)
    for (const p of Object.values(stored.list)) p.data = migrateMergedIds(deepMerge(emptyProfileData(), p.data || {}));
    if (!stored.list[stored.active]) stored.active = Object.keys(stored.list)[0];
    return stored;
  }
  const id = newId();
  return { version: SCHEMA_VERSION, active: id, list: { [id]: { id, name: 'Jugador 1', created: new Date().toISOString(), data: emptyProfileData() } } };
}

export const store = loadProfiles();

export function activeProfile() { return store.list[store.active]; }
/** Datos del perfil activo (atajo muy usado). */
export function P() { return activeProfile().data; }

let saveTimer = null;
/** Marca cambios en el perfil activo y guarda con un pequeño retardo. */
export function commit(reason = 'change') {
  activeProfile().updated = new Date().toISOString();
  clearTimeout(saveTimer);
  saveTimer = setTimeout(flush, 250);
  emit('progress', reason);
}
/** Guardado inmediato (al cerrar la pestaña). */
let wiped = false; // tras «Borrar todo» no se vuelve a escribir nada antes de recargar
export function flush() { clearTimeout(saveTimer); if (!wiped) writeJSON(PROFILES_KEY, store); }
window.addEventListener('pagehide', flush);
window.addEventListener('beforeunload', flush);

export function listProfiles() { return Object.values(store.list).sort((a, b) => a.created.localeCompare(b.created)); }

export function createProfile(name) {
  const id = newId();
  store.list[id] = { id, name: (name || 'Jugador').slice(0, 40), created: new Date().toISOString(), data: emptyProfileData() };
  store.active = id;
  flush(); emit('profile', id);
  return id;
}
export function switchProfile(id) {
  if (!store.list[id]) return;
  store.active = id; flush(); emit('profile', id);
}
export function renameProfile(id, name) {
  if (!store.list[id] || !name) return;
  store.list[id].name = name.slice(0, 40); flush(); emit('profile', id);
}
export function deleteProfile(id) {
  if (!store.list[id]) return false;
  if (Object.keys(store.list).length === 1) return false;
  delete store.list[id];
  if (store.active === id) store.active = Object.keys(store.list)[0];
  flush(); emit('profile', store.active);
  return true;
}

/** Duplica una partida completa (útil para probar otra ruta sin perder la original). */
export function duplicateProfile(id) {
  const src = store.list[id]; if (!src) return null;
  const nid = newId();
  store.list[nid] = { id: nid, name: (src.name + ' (copia)').slice(0, 40), created: new Date().toISOString(), data: deepMerge(emptyProfileData(), structuredClone(src.data)) };
  flush(); emit('profile', store.active);
  return nid;
}
/** Exporta una sola partida. */
export function exportProfile(id) {
  const p = store.list[id];
  return { app: 'leonida-hub', kind: 'profile', schema: SCHEMA_VERSION, exported: new Date().toISOString(), profile: p };
}
/** Importa una partida suelta como perfil nuevo (nunca sobrescribe otra). */
export function importProfile(obj) {
  if (!obj || obj.app !== 'leonida-hub' || obj.kind !== 'profile' || !obj.profile || typeof obj.profile !== 'object') throw new Error('El archivo no es una partida de Leonida Hub.');
  const p = obj.profile;
  if (typeof p.name !== 'string' || !p.data || typeof p.data !== 'object') throw new Error('La partida está incompleta.');
  const id = newId();
  store.list[id] = { id, name: sanitizeText(p.name, 40) || 'Partida importada', created: new Date().toISOString(), data: migrateMergedIds(deepMerge(emptyProfileData(), sanitizeData(p.data))) };
  flush(); emit('profile', store.active);
  return id;
}
/** Limpia datos importados: solo objetos/arrays/valores simples y sin claves peligrosas. */
function sanitizeData(v, depth = 0) {
  if (depth > 8) return null;
  if (Array.isArray(v)) return v.slice(0, 5000).map(x => sanitizeData(x, depth + 1));
  if (v && typeof v === 'object') {
    const out = {};
    for (const [k, x] of Object.entries(v)) { if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue; out[k] = sanitizeData(x, depth + 1); }
    return out;
  }
  if (typeof v === 'string') return v.slice(0, 20000);
  if (typeof v === 'number') return isFinite(v) ? v : 0;
  if (typeof v === 'boolean' || v === null) return v;
  return null;
}
function sanitizeText(s, max) { return String(s ?? '').replace(/[\u0000-\u001f]/g, '').slice(0, max); }

/* ---------------- Exportar / importar / restablecer ---------------- */
export function exportAll() {
  return { app: 'leonida-hub', schema: SCHEMA_VERSION, exported: new Date().toISOString(), settings: { ...settings }, profiles: store };
}

/**
 * Importa un archivo de progreso. mode: 'replace' sustituye todo; 'merge' añade los perfiles importados.
 * Devuelve el número de perfiles importados o lanza un Error con el motivo.
 */
export function importAll(obj, mode = 'replace') {
  if (!obj || obj.app !== 'leonida-hub' || !obj.profiles || typeof obj.profiles.list !== 'object') {
    throw new Error('El archivo no es una copia de Leonida Hub válida.');
  }
  const incoming = Object.values(obj.profiles.list).filter(p => p && p.id && p.name);
  if (!incoming.length) throw new Error('La copia no contiene perfiles.');
  if (mode === 'replace') {
    for (const k of Object.keys(store.list)) delete store.list[k];
  }
  for (const p of incoming) {
    // El ID se usa como clave y se pinta en la página: solo se acepta el formato que genera newId() (auditoría 16/12, A2).
    const safeId = typeof p.id === 'string' && VALID_PROFILE_ID.test(p.id) ? p.id : null;
    const id = !safeId || Object.prototype.hasOwnProperty.call(store.list, safeId) ? newId() : safeId;
    store.list[id] = { id, name: sanitizeText(p.name, 40), created: typeof p.created === 'string' ? p.created.slice(0, 40) : new Date().toISOString(), updated: typeof p.updated === 'string' ? p.updated.slice(0, 40) : undefined, data: migrateMergedIds(deepMerge(emptyProfileData(), sanitizeData(p.data || {}))) };
  }
  const act = obj.profiles.active;
  store.active = (mode === 'replace' && typeof act === 'string' && Object.prototype.hasOwnProperty.call(store.list, act)) ? act : Object.keys(store.list)[0];
  if (obj.settings && typeof obj.settings === 'object' && mode === 'replace') {
    const safe = {};
    for (const k of Object.keys(DEFAULT_SETTINGS)) if (k in obj.settings) safe[k] = sanitizeData(obj.settings[k]);
    saveSettings({ ...DEFAULT_SETTINGS, ...safe });
  }
  flush(); emit('profile', store.active);
  return incoming.length;
}

export function resetActiveProfile() {
  activeProfile().data = emptyProfileData();
  flush(); emit('profile', store.active);
}
export function resetEverything() {
  wiped = true; clearTimeout(saveTimer);
  localStorage.removeItem(PROFILES_KEY);
  localStorage.removeItem(SETTINGS_KEY);
  return idbClear();
}

/* ---------------- Eventos simples ---------------- */
const listeners = {};
export function on(evt, fn) { (listeners[evt] ||= new Set()).add(fn); return () => listeners[evt].delete(fn); }
export function emit(evt, payload) { (listeners[evt] || []).forEach(fn => { try { fn(payload); } catch (e) { console.warn(e); } }); }

/* ---------------- IndexedDB (ediciones del panel local) ---------------- */
const DB_NAME = 'leonidaHub';
const DB_STORE = 'overrides';
let dbPromise = null;

function idb() {
  if (!('indexedDB' in window)) return Promise.reject(new Error('IndexedDB no disponible'));
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 2);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(DB_STORE)) db.createObjectStore(DB_STORE, { keyPath: 'name' });
        if (!db.objectStoreNames.contains('photos')) db.createObjectStore('photos', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('adminlog')) db.createObjectStore('adminlog', { keyPath: 'id', autoIncrement: true });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  return dbPromise;
}
function tx(mode, fn, storeName = DB_STORE) {
  return idb().then(db => new Promise((resolve, reject) => {
    const t = db.transaction(storeName, mode);
    const s = t.objectStore(storeName);
    const r = fn(s);
    t.oncomplete = () => resolve(r && 'result' in r ? r.result : undefined);
    t.onerror = () => reject(t.error);
  }));
}
export const getOverride = name => tx('readonly', s => s.get(name)).then(r => r ? r.data : null).catch(() => null);
export const getAllOverrides = () => tx('readonly', s => s.getAll()).catch(() => []);
export const setOverride = (name, data) => tx('readwrite', s => s.put({ name, data, updated: new Date().toISOString() }));
export const deleteOverride = name => tx('readwrite', s => s.delete(name));
function idbClear() {
  return Promise.all([DB_STORE, 'photos', 'adminlog'].map(n => tx('readwrite', s => s.clear(), n).catch(() => undefined)));
}
/* Fotos personales (garaje, diario, galería del teléfono): solo en este navegador */
export const putPhoto = rec => tx('readwrite', s => s.put(rec), 'photos');
export const getPhoto = id => tx('readonly', s => s.get(id), 'photos').catch(() => null);
export const deletePhoto = id => tx('readwrite', s => s.delete(id), 'photos').catch(() => undefined);
export const allPhotos = () => tx('readonly', s => s.getAll(), 'photos').catch(() => []);
/* Historial del editor local */
export const logAdmin = entry => tx('readwrite', s => s.add({ ...entry, date: new Date().toISOString() }), 'adminlog').catch(() => undefined);
export const adminLog = () => tx('readonly', s => s.getAll(), 'adminlog').catch(() => []);

/* ---------------- Utilidades internas ---------------- */
function readJSON(key, fallback) {
  try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; } catch { return fallback; }
}
function writeJSON(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); }
  catch (e) { console.warn('No se pudo guardar en LocalStorage', e); emit('storage-error', e); }
}
/** Pasa el progreso de los ids unidos a su sustituto (misiones completadas y favoritos). Si ya había dato en el sustituto, se conserva. */
function migrateMergedIds(d) {
  if (!d || typeof d !== 'object') return d;
  for (const [oldId, target] of Object.entries(MERGED_IDS.missions)) {
    if (d.missions && typeof d.missions === 'object' && Object.prototype.hasOwnProperty.call(d.missions, oldId)) {
      if (!d.missions[target]) d.missions[target] = d.missions[oldId];
      delete d.missions[oldId];
    }
    const oldKey = `misiones:${oldId}`, newKey = `misiones:${target}`;
    if (d.favs && typeof d.favs === 'object' && Object.prototype.hasOwnProperty.call(d.favs, oldKey)) {
      if (!d.favs[newKey]) d.favs[newKey] = d.favs[oldKey];
      delete d.favs[oldKey];
    }
  }
  return d;
}

function deepMerge(base, extra) {
  for (const [k, v] of Object.entries(extra)) {
    if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue; // defensa en profundidad (B2)
    if (v && typeof v === 'object' && !Array.isArray(v) && base[k] && typeof base[k] === 'object' && !Array.isArray(base[k])) base[k] = deepMerge(base[k], v);
    else base[k] = v;
  }
  return base;
}

/** Tamaño aproximado ocupado en LocalStorage por la app (en KB). */
export function storageUsageKB() {
  let n = 0;
  for (const k of [SETTINGS_KEY, PROFILES_KEY]) n += (localStorage.getItem(k) || '').length;
  return Math.round(n * 2 / 1024);
}
