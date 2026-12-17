/**
 * data.js — Carga de las bases de datos JSON.
 * Si el panel de administración local ha guardado una versión editada en
 * IndexedDB, se usa esa en lugar del archivo original.
 */
import { getAllOverrides, MERGED_IDS } from './storage.js';

/** Conjuntos de datos disponibles: nombre -> archivo. */
export const DATASETS = {
  meta: 'data/meta.json',
  sources: 'data/sources.json',
  vehicles: 'data/vehicles.json',
  weapons: 'data/weapons.json',
  missions: 'data/missions.json',
  characters: 'data/characters.json',
  collectibles: 'data/collectibles.json',
  completion: 'data/completion.json',
  trophies: 'data/trophies.json',
  locations: 'data/locations.json',
  news: 'data/news.json',
  secrets: 'data/secrets.json',
  guide: 'data/guide.json'
};

/** Objeto con todos los datos cargados (DB.vehicles, DB.guide, …). */
export const DB = {};
/** Copia de los datos originales, para poder restaurarlos desde el panel. */
export const ORIGINAL = {};
/** Nombres de los conjuntos que están usando una edición local. */
export const OVERRIDDEN = new Set();

export async function loadAll() {
  const entries = Object.entries(DATASETS);
  const results = await Promise.all(entries.map(([, url]) => fetch(url, { cache: 'no-cache' }).then(r => {
    if (!r.ok) throw new Error(`No se pudo cargar ${url} (${r.status})`);
    return r.json();
  })));
  entries.forEach(([name], i) => { ORIGINAL[name] = results[i]; DB[name] = structuredClone(results[i]); });
  await applyOverrides();
  return DB;
}

export async function applyOverrides() {
  OVERRIDDEN.clear();
  const overrides = await getAllOverrides();
  for (const o of overrides) {
    if (o && o.name in DATASETS && o.data) { DB[o.name] = o.data; OVERRIDDEN.add(o.name); }
  }
}

/** Busca un elemento por id en un conjunto de datos tipo lista. */
export function byId(name, id) {
  const list = DB[name];
  if (!Array.isArray(list)) return undefined;
  const target = MERGED_IDS[name]?.[id]; // enlaces antiguos a registros unidos (T-015)
  return list.find(x => x.id === id) || (target ? list.find(x => x.id === target) : undefined);
}

/** Atajos de uso frecuente. */
export const places = () => DB.locations.filter(l => l.kind === 'place');
export const regions = () => DB.locations.filter(l => l.kind === 'region');
