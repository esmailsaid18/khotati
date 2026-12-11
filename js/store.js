// store.js — الحفظ على الموبايل (IndexedDB)، والتحويل بين الإصدارات، والنسخ الاحتياطي.
import { defaultState } from './model.js';

export const SCHEMA_VERSION = 1;
const DB_NAME = 'khotati', STORE = 'kv', KEY = 'state';

// كل تحويل بياخد البيانات بالشكل القديم ويرجّعها بالشكل الجديد من غير ما يمسح حاجة.
// مثال لما نحتاج إصدار 2:  2: (s) => { s.newField = []; return s; },
const MIGRATIONS = {};

function openDB() {
  return new Promise((resolve, reject) => {
    if (!('indexedDB' in self)) return reject(new Error('no idb'));
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function idb(mode, fn) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const req = fn(tx.objectStore(STORE));
    tx.oncomplete = () => resolve(req && req.result);
    tx.onerror = () => reject(tx.error);
  });
}
async function rawGet(key) {
  try { return await idb('readonly', (s) => s.get(key)); }
  catch { const v = localStorage.getItem(DB_NAME + ':' + key); return v ? JSON.parse(v) : undefined; }
}
async function rawPut(key, value) {
  try { await idb('readwrite', (s) => s.put(value, key)); }
  catch { localStorage.setItem(DB_NAME + ':' + key, JSON.stringify(value)); }
}

/** يكمّل أي حقل ناقص من الشكل الافتراضي من غير ما يلمس الموجود */
function fillDefaults(target, defaults) {
  for (const k of Object.keys(defaults)) {
    if (target[k] === undefined) target[k] = structuredClone(defaults[k]);
    else if (defaults[k] && typeof defaults[k] === 'object' && !Array.isArray(defaults[k]) && target[k] && typeof target[k] === 'object')
      fillDefaults(target[k], defaults[k]);
  }
  return target;
}

export async function migrate(s, { backup = true } = {}) {
  let v = Number(s.schemaVersion) || 1;
  if (v > SCHEMA_VERSION) throw new Error('النسخة دي من إصدار أحدث من البرنامج');
  if (v < SCHEMA_VERSION && backup) await rawPut(`backup-before-v${SCHEMA_VERSION}`, structuredClone(s));
  while (v < SCHEMA_VERSION) { v++; if (MIGRATIONS[v]) s = MIGRATIONS[v](s); s.schemaVersion = v; }
  return fillDefaults(s, defaultState());
}

export async function load() {
  const s = await rawGet(KEY);
  if (!s) return { state: defaultState(), fresh: true };
  return { state: await migrate(s), fresh: false };
}

let timer = null;
export function save(state) {
  clearTimeout(timer);
  return new Promise((resolve) => { timer = setTimeout(async () => { await rawPut(KEY, state); resolve(); }, 150); });
}
export async function saveNow(state) { clearTimeout(timer); await rawPut(KEY, state); }

export async function requestPersistence() {
  try { return navigator.storage && navigator.storage.persist ? await navigator.storage.persist() : false; } catch { return false; }
}

/** تصدير نسخة احتياطية: على الآيفون بتفتح المشاركة (حفظ في الملفات)، وغير كده بتنزل كملف */
export async function exportBackup(state, dateStr) {
  const name = `khotati-backup-${dateStr}.json`;
  const blob = new Blob([JSON.stringify(state, null, 1)], { type: 'application/json' });
  const file = new File([blob], name, { type: 'application/json' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title: name }); return true; }
    catch (e) { if (e.name === 'AbortError') return false; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  return true;
}

/** قراءة ملف نسخة احتياطية والتأكد إنه سليم */
export async function readBackup(file) {
  const text = await file.text();
  let data;
  try { data = JSON.parse(text); } catch { throw new Error('الملف ده مش نسخة احتياطية صالحة'); }
  if (!data || typeof data !== 'object' || !data.settings || !Array.isArray(data.transactions)) throw new Error('الملف ده مش نسخة احتياطية من البرنامج');
  return migrate(data, { backup: false });
}
