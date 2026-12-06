if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch(console.error);
}

const DAY_MS = 86400000;
const STORAGE_KEY = 'plantlover_plants';
const SEASON_MODE_KEY = 'plantlover_season_mode';
const OPEN_PLANTS_KEY = 'plantlover_open_plants';
const GEMINI_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-2.5-flash-lite',
  'gemini-2.5-flash'
];

const HEALTH_META = {
  healthy: { label: 'Egészséges', badge: 'ok' },
  watch: { label: 'Figyelmet igényel', badge: 'soon' },
  sick: { label: 'Beteg / Kártevős', badge: 'due' },
  recovering: { label: 'Lábadozik', badge: 'soon' }
};

const SVG_ICONS = {
  drop: '<svg class="ico-svg" viewBox="0 0 24 24"><path d="M12 3l6 7.5a6 6 0 1 1-12 0L12 3z" /></svg>',
  fert: '<svg class="ico-svg" viewBox="0 0 24 24"><path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 1.8 3h10.4a2 2 0 0 0 1.8-3l-5-9V3" /></svg>',
  routine: '<svg class="ico-svg" viewBox="0 0 24 24"><path d="M21 12a9 9 0 1 1-2.64-6.36" /><path d="M21 3v6h-6" /></svg>',
  check: '<svg class="ico-svg" viewBox="0 0 24 24"><path d="M20 6L9 17l-5-5" /></svg>',
  plus: '<svg class="ico-svg" viewBox="0 0 24 24"><path d="M12 5v14M5 12h14" /></svg>',
  trash: '<svg class="ico-svg" viewBox="0 0 24 24"><path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6" /></svg>',
  leaf: '<svg class="ico-svg ico-lg" viewBox="0 0 24 24"><path d="M12 21V11" /><path d="M12 13C7 13 4 9.5 4 5c4.5 0 8 3 8 8Z" /><path d="M12 15c5 0 8-3 8-7-4.5 0-8 3-8 7Z" /></svg>',
  camera: '<svg class="ico-svg" viewBox="0 0 24 24"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" /><circle cx="12" cy="13" r="4" /></svg>',
  chevron: '<svg class="ico-svg chevron" viewBox="0 0 24 24"><path d="M6 9l6 6 6-6" /></svg>'
};

let activePlantFilter = 'all';
let plantSearchQuery = '';

document.getElementById('today-label').textContent = new Date().toLocaleDateString('hu-HU', {
  month: 'short', day: 'numeric', weekday: 'short'
});

const themeSwitcher = document.getElementById('theme-switcher');
const savedTheme = localStorage.getItem('plantlover_theme') || 'slate-blue';
document.body.dataset.theme = savedTheme;
themeSwitcher.value = savedTheme;

themeSwitcher.addEventListener('change', () => {
  const nextTheme = themeSwitcher.value;
  document.body.dataset.theme = nextTheme;
  localStorage.setItem('plantlover_theme', nextTheme);
});

document.querySelectorAll('[data-toggle-panel]').forEach(headerEl => {
  headerEl.addEventListener('click', () => {
    const card = document.getElementById(headerEl.dataset.togglePanel);
    if (card) card.classList.toggle('open');
  });
});

function loadOpenPlantIds() {
  try {
    return JSON.parse(localStorage.getItem(OPEN_PLANTS_KEY) || '[]');
  } catch (_) {
    return [];
  }
}

function saveOpenPlantIds(ids) {
  localStorage.setItem(OPEN_PLANTS_KEY, JSON.stringify([...new Set(ids.map(String))]));
}

function togglePlantCardOpen(plantId) {
  const key = String(plantId);
  const current = loadOpenPlantIds();
  if (current.includes(key)) {
    saveOpenPlantIds(current.filter(id => id !== key));
  } else {
    current.push(key);
    saveOpenPlantIds(current);
  }
  renderAll();
}

document.getElementById('btn-expand-all').addEventListener('click', () => {
  const allIds = loadPlants().map(p => String(p.id));
  saveOpenPlantIds(allIds);
  renderAll();
});

document.getElementById('btn-collapse-all').addEventListener('click', () => {
  saveOpenPlantIds([]);
  renderAll();
});

document.getElementById('plant-search').addEventListener('input', (e) => {
  plantSearchQuery = (e.target.value || '').trim().toLowerCase();
  renderAll();
});

document.getElementById('plant-filter-bar').addEventListener('click', (e) => {
  const chip = e.target.closest('button[data-filter]');
  if (!chip) return;
  activePlantFilter = chip.dataset.filter;
  document.querySelectorAll('#plant-filter-bar .filter-chip').forEach(b => {
    b.classList.toggle('active', b === chip);
  });
  renderAll();
});

const seasonSelect = document.getElementById('season-mode');
seasonSelect.value = localStorage.getItem(SEASON_MODE_KEY) || 'auto';
seasonSelect.addEventListener('change', () => {
  localStorage.setItem(SEASON_MODE_KEY, seasonSelect.value);
  renderAll();
});

function getSeasonConfig() {
  const mode = localStorage.getItem(SEASON_MODE_KEY) || 'auto';
  const month = new Date().getMonth() + 1;
  const effective = mode === 'auto'
    ? ((month >= 5 && month <= 9) ? 'spring-summer' : 'autumn-winter')
    : mode;

  if (effective === 'autumn-winter') {
    return {
      mode,
      key: 'autumn-winter',
      label: 'Ősz / Tél',
      waterFactor: 1.35,
      fertFactor: 1.5,
      waterVolumeFactor: 0.75,
      summary: 'Ősz / Tél mód: +35% locsolási időköz, +50% tápozási időköz és ~75%-os vízmennyiség a lassabb párolgás miatt.'
    };
  }
  return {
    mode,
    key: 'spring-summer',
    label: 'Tavasz / Nyár',
    waterFactor: 1.0,
    fertFactor: 1.0,
    waterVolumeFactor: 1.0,
    summary: 'Tavasz / Nyár mód: alap locsolási és tápozási ciklus (100% vízmennyiség) az aktív növekedéshez.'
  };
}

function getEffectiveWaterDays(plant, seasonCfg = getSeasonConfig()) {
  return Math.max(1, Math.round(Number(plant.waterDays || 7) * seasonCfg.waterFactor));
}

function getEffectiveFertDays(plant, seasonCfg = getSeasonConfig()) {
  return Math.max(1, Math.round(Number(plant.fertDays || 21) * seasonCfg.fertFactor));
}

function getEffectiveWaterMl(plant, seasonCfg = getSeasonConfig()) {
  const baseMl = Number(plant.waterMl || 250);
  return Math.max(20, Math.round((baseMl * seasonCfg.waterVolumeFactor) / 10) * 10);
}

function switchView(targetId) {
  const targetView = document.getElementById(targetId);
  if (!targetView) return;

  const isBottomTab = ['view-home', 'view-plants', 'view-calendar', 'view-camera'].includes(targetId);
  document.querySelectorAll('nav button').forEach(b => {
    b.classList.toggle('active', isBottomTab && b.dataset.view === targetId);
  });
  document.getElementById('btn-open-settings').classList.toggle('active', targetId === 'view-settings');

  document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
  targetView.classList.add('active');

  try {
    renderAll();
  } catch (err) {
    console.error('renderAll hiba:', err);
  }

  if (targetId === 'view-camera') {
    startCamera(false).catch(err => console.error('startCamera hiba:', err));
  }
}

document.querySelectorAll('nav button').forEach(btn => {
  btn.addEventListener('click', (e) => {
    e.preventDefault();
    switchView(btn.dataset.view);
  });
});

document.getElementById('btn-open-settings').addEventListener('click', (e) => {
  e.preventDefault();
  switchView('view-settings');
});

const IDB_NAME = 'PlantLoverDB';
const IDB_VERSION = 1;
const IDB_STORE = 'plants';

let plantsCache = [];
let dbPromise = null;

function openPlantsDB() {
  if (dbPromise) return dbPromise;
  if (!('indexedDB' in window)) {
    return Promise.resolve(null);
  }

  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, IDB_VERSION);

    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE, { keyPath: 'id' });
      }
    };

    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('IndexedDB megnyitási hiba'));
  });

  return dbPromise;
}

async function readAllPlantsFromIDB() {
  const db = await openPlantsDB();
  if (!db) return null;

  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readonly');
    const store = tx.objectStore(IDB_STORE);
    const req = store.getAll();
    req.onsuccess = () => {
      const items = Array.isArray(req.result) ? req.result : [];
      items.sort((a, b) => Number(b.id || 0) - Number(a.id || 0));
      resolve(items);
    };
    req.onerror = () => reject(req.error || new Error('IndexedDB olvasási hiba'));
  });
}

async function writeAllPlantsToIDB(plants) {
  const db = await openPlantsDB();
  if (!db) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(plants));
    return true;
  }

  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readwrite');
    const store = tx.objectStore(IDB_STORE);
    store.clear();
    for (const p of plants) {
      store.put(p);
    }
    tx.oncomplete = () => resolve(true);
    tx.onerror = () => reject(tx.error || new Error('IndexedDB írási hiba'));
    tx.onabort = () => reject(tx.error || new Error('IndexedDB művelet megszakítva'));
  });
}

async function initPlantsStorage() {
  try {
    const fromIdb = await readAllPlantsFromIDB();
    if (fromIdb && fromIdb.length > 0) {
      plantsCache = fromIdb;
      renderAll();
      return;
    }

    const rawLs = localStorage.getItem(STORAGE_KEY) || localStorage.getItem('plantapulse_plants') || '[]';
    const legacyPlants = JSON.parse(rawLs);
    if (Array.isArray(legacyPlants) && legacyPlants.length > 0) {
      plantsCache = legacyPlants;
      await writeAllPlantsToIDB(legacyPlants);
      renderAll();
    }
  } catch (err) {
    console.warn('IndexedDB inicializálási hiba, fallback localStorage:', err);
    try {
      const rawLs = localStorage.getItem(STORAGE_KEY) || localStorage.getItem('plantapulse_plants') || '[]';
      plantsCache = JSON.parse(rawLs);
      renderAll();
    } catch (_) {}
  }
}

function loadPlants() {
  return plantsCache;
}

function savePlants(plants) {
  plantsCache = Array.isArray(plants) ? plants : [];
  writeAllPlantsToIDB(plantsCache).catch((err) => {
    console.error('savePlants IndexedDB hiba:', err);
    const msg = err?.name === 'QuotaExceededError' || /quota/i.test(err?.message || '')
      ? 'Megtelt a böngésző IndexedDB tárhelye. Készíts JSON biztonsági mentést a Beállításokban.'
      : 'Hiba történt az IndexedDB mentés során: ' + (err?.message || 'ismeretlen hiba');
    alert(msg);
  });
  return true;
}

function daysLeft(lastTs, intervalDays) {
  const nextTs = Number(lastTs) + Number(intervalDays) * DAY_MS;
  return Math.ceil((nextTs - Date.now()) / DAY_MS);
}

function formatDate(ts) {
  return new Date(ts).toLocaleDateString('hu-HU', { month: 'short', day: 'numeric' });
}

function summarizeTextCleanly(text, maxSentences = 2, fallbackMaxChars = 220) {
  const cleaned = (text || '').replace(/\s+/g, ' ').trim();
  if (!cleaned) return '';

  const sentences = cleaned.match(/[^.!?]+[.!?]+(?:\s|$)/g);
  if (sentences && sentences.length > 0) {
    return sentences.slice(0, maxSentences).join(' ').trim();
  }

  if (cleaned.length <= fallbackMaxChars) return cleaned;
  const cut = cleaned.slice(0, fallbackMaxChars);
  const lastSpace = cut.lastIndexOf(' ');
  return (lastSpace > 40 ? cut.slice(0, lastSpace) : cut).trim() + '…';
}

function extractVisualFingerprint(sourceCanvas) {
  const w = 16;
  const h = 16;
  const tmp = document.createElement('canvas');
  tmp.width = w;
  tmp.height = h;
  const ctx = tmp.getContext('2d');
  ctx.drawImage(sourceCanvas, 0, 0, w, h);
  const data = ctx.getImageData(0, 0, w, h).data;

  const vec = [];
  for (let i = 0; i < data.length; i += 4) {
    vec.push(data[i] / 255, data[i + 1] / 255, data[i + 2] / 255);
  }
  return vec;
}

function cosineSimilarity(a, b) {
  if (!a || !b || a.length !== b.length) return 0;
  let dot = 0, normA = 0, normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (!normA || !normB) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

function findLearnedMatch(queryVec, threshold = 0.94) {
  const plants = loadPlants();
  let bestMatch = null;
  let bestScore = 0;

  for (const p of plants) {
    const samples = p.fingerprints || (p.fingerprint ? [p.fingerprint] : []);
    for (const sample of samples) {
      const score = cosineSimilarity(queryVec, sample);
      if (score > bestScore) {
        bestScore = score;
        bestMatch = p;
      }
    }
  }
  return bestScore >= threshold ? { plant: bestMatch, score: bestScore } : null;
}

const video = document.getElementById('video');
const canvas = document.getElementById('canvas');
let cameraStarted = false;
let lastCapturedDataUrl = '';
let lastFingerprint = null;
let pendingPlantDraft = null;
let matchedExistingPlantId = null;

async function startCamera(forceRestart = false) {
  if (!navigator.mediaDevices?.getUserMedia) return;

  const existingStream = video.srcObject;
  const hasLiveTrack = existingStream &&
    typeof existingStream.getVideoTracks === 'function' &&
    existingStream.getVideoTracks().some(t => t.readyState === 'live' && t.enabled);

  if (!forceRestart && cameraStarted && hasLiveTrack && video.srcObject === existingStream) {
    if (video.paused && typeof video.play === 'function') {
      video.play().catch(() => {});
    }
    return;
  }

  try {
    if (existingStream && typeof existingStream.getTracks === 'function') {
      existingStream.getTracks().forEach(t => t.stop());
    }
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: 'environment' } },
      audio: false
    });
    video.srcObject = stream;
    cameraStarted = true;
    if (typeof video.play === 'function') {
      await video.play().catch(() => {});
    }
  } catch (err) {
    cameraStarted = false;
    console.warn('Kamera nem érhető el:', err);
  }
}

function ensureLiveCameraIfActive(forceRestart = false) {
  const cameraView = document.getElementById('view-camera');
  if (!cameraView?.classList.contains('active')) return;
  startCamera(forceRestart).catch(err => console.warn('Kamera újraindítás hiba:', err));
}

video.addEventListener('ended', () => {
  cameraStarted = false;
  ensureLiveCameraIfActive(true);
});

video.addEventListener('pause', () => {
  if (document.getElementById('view-camera')?.classList.contains('active')) {
    video.play().catch(() => {
      cameraStarted = false;
      ensureLiveCameraIfActive(true);
    });
  }
});

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && document.getElementById('view-camera')?.classList.contains('active')) {
    startCamera(false).catch(err => console.error('visibilitychange kamera hiba:', err));
  }
});

document.getElementById('btn-add-plant').addEventListener('click', () => {
  const name = document.getElementById('p-name').value.trim();
  if (!name) return alert('Kérlek, add meg a növény nevét!');

  const health = document.getElementById('p-health').value;
  const notes = document.getElementById('p-notes').value.trim();
  const routineName = document.getElementById('p-routine-name').value.trim();
  const routineDays = Math.max(1, Number(document.getElementById('p-routine-days').value) || 7);
  const waterMl = Math.max(20, Number(document.getElementById('p-water-ml').value) || 250);
  const now = Date.now();

  const routines = routineName
    ? [{ id: now + 1, name: routineName, everyDays: routineDays, lastDone: now }]
    : [];

  const plants = loadPlants();
  plants.unshift({
    id: now,
    name,
    location: document.getElementById('p-location').value.trim() || 'Otthon',
    waterDays: Math.max(1, Number(document.getElementById('p-water').value) || 7),
    fertDays: Math.max(1, Number(document.getElementById('p-fert').value) || 21),
    waterMl,
    lastWatered: now,
    lastFertilized: now,
    health,
    photo: lastCapturedDataUrl || '',
    fingerprints: lastFingerprint ? [lastFingerprint] : [],
    notes,
    routines,
    healthLogs: notes ? [{ date: now, status: health, note: notes }] : []
  });

  savePlants(plants);
  lastCapturedDataUrl = '';
  lastFingerprint = null;
  document.getElementById('p-name').value = '';
  document.getElementById('p-location').value = '';
  document.getElementById('p-routine-name').value = '';
  document.getElementById('p-notes').value = '';
  document.getElementById('panel-add-plant').classList.remove('open');
  renderAll();
  alert(`${name} hozzáadva a gyűjteményhez!`);
});

function doCare(id, type) {
  const plants = loadPlants().map(p => {
    if (p.id === id) {
      if (type === 'water') p.lastWatered = Date.now();
      if (type === 'fert') p.lastFertilized = Date.now();
    }
    return p;
  });
  savePlants(plants);
  renderAll();
}

function addRoutine(plantId) {
  const name = prompt('Új rutin neve (pl. Párásítás, Levéltörlés, Forgatás, Átültetés):')?.trim();
  if (!name) return;
  const daysRaw = prompt('Hány naponta ismétlődjön? (pl. 3, 7, 14, 180):', '7');
  const everyDays = Math.max(1, Number(daysRaw) || 7);

  const plants = loadPlants().map(p => {
    if (p.id === plantId) {
      p.routines = p.routines || [];
      p.routines.push({ id: Date.now(), name, everyDays, lastDone: Date.now() });
    }
    return p;
  });
  savePlants(plants);
  renderAll();
}

function doRoutine(plantId, routineId) {
  const plants = loadPlants().map(p => {
    if (p.id === plantId) {
      p.routines = (p.routines || []).map(r => r.id === routineId ? { ...r, lastDone: Date.now() } : r);
    }
    return p;
  });
  savePlants(plants);
  renderAll();
}

function deleteRoutine(plantId, routineId) {
  const plants = loadPlants().map(p => {
    if (p.id === plantId) {
      p.routines = (p.routines || []).filter(r => r.id !== routineId);
    }
    return p;
  });
  savePlants(plants);
  renderAll();
}

function updateHealth(id, newStatus, customNote = '') {
  const note = customNote || (prompt('Egészségügyi megjegyzés (pl. új hajtás, sárga levél levágva, atka ellen fújva):') || '');
  const plants = loadPlants().map(p => {
    if (p.id === id) {
      p.health = newStatus;
      p.healthLogs = p.healthLogs || [];
      p.healthLogs.unshift({
        date: Date.now(),
        status: newStatus,
        note: note.trim() || `Állapot frissítve: ${HEALTH_META[newStatus].label}`
      });
    }
    return p;
  });
  savePlants(plants);
  renderAll();
}

function deletePlant(id) {
  if (!confirm('Biztosan törlöd ezt a növényt a gyűjteményből?')) return;
  savePlants(loadPlants().filter(p => p.id !== id));
  saveOpenPlantIds(loadOpenPlantIds().filter(x => x !== String(id)));
  renderAll();
}

document.getElementById('due-tasks-list').addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-action="done-task"]');
  if (!btn) return;
  const plantId = Number(btn.dataset.id);
  const kind = btn.dataset.kind;
  if (kind === 'routine') doRoutine(plantId, Number(btn.dataset.routineId));
  else doCare(plantId, kind);
});

document.getElementById('health-alerts-list').addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-action="mark-healthy"]');
  if (!btn) return;
  updateHealth(Number(btn.dataset.id), 'healthy', 'Állapot egészségesre állítva.');
});

document.getElementById('plants-list').addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-action]');
  if (btn) {
    const plantId = Number(btn.dataset.id);
    const act = btn.dataset.action;
    if (act === 'toggle-card') togglePlantCardOpen(plantId);
    if (act === 'toggle-log') {
      const logEl = document.getElementById(btn.dataset.logId);
      if (logEl) {
        const isOpen = logEl.classList.toggle('open');
        btn.textContent = isOpen ? 'Kevesebb' : 'Teljes leírás';
      }
      return;
    }
    else if (act === 'water') doCare(plantId, 'water');
    else if (act === 'fert') doCare(plantId, 'fert');
    else if (act === 'add-routine') addRoutine(plantId);
    else if (act === 'do-routine') doRoutine(plantId, Number(btn.dataset.routineId));
    else if (act === 'del-routine') deleteRoutine(plantId, Number(btn.dataset.routineId));
    else if (act === 'del-plant') deletePlant(plantId);
    return;
  }

  const header = e.target.closest('[data-toggle-card]');
  if (header) {
    togglePlantCardOpen(Number(header.dataset.toggleCard));
  }
});

document.getElementById('plants-list').addEventListener('change', (e) => {
  const sel = e.target.closest('select[data-action="health-status"]');
  if (!sel || !sel.value) return;
  updateHealth(Number(sel.dataset.id), sel.value);
  sel.value = '';
});

document.getElementById('btn-export-json').addEventListener('click', () => {
  const payload = {
    app: 'PlantLover',
    version: 7,
    exportedAt: new Date().toISOString(),
    seasonMode: localStorage.getItem(SEASON_MODE_KEY) || 'auto',
    plants: loadPlants()
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const stamp = new Date().toISOString().slice(0, 10);
  a.href = url;
  a.download = `plantlover-mentes-${stamp}.json`;
  a.click();
  URL.revokeObjectURL(url);
});

const fileInput = document.getElementById('import-file-input');
document.getElementById('btn-import-json').addEventListener('click', () => fileInput.click());

fileInput.addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  try {
    const text = await file.text();
    const parsed = JSON.parse(text);
    const importedPlants = Array.isArray(parsed) ? parsed : parsed.plants;
    if (!Array.isArray(importedPlants)) throw new Error('Érvénytelen mentésfájl formátum.');

    const mode = confirm('OK = Felülírja a jelenlegi növényeket a mentéssel.\nMégse = Hozzáfűzi a meglévőkhöz.');
    const finalPlants = mode ? importedPlants : [...importedPlants, ...loadPlants()];
    savePlants(finalPlants);
    renderAll();
    alert(`Sikeresen visszatöltve ${importedPlants.length} növény!`);
  } catch (err) {
    alert('Hiba a fájl beolvasásakor: ' + err.message);
  } finally {
    fileInput.value = '';
  }
});

function populatePlantSelects(plants) {
  const lightSel = document.getElementById('light-target-plant');
  const prevLight = lightSel.value;
  lightSel.innerHTML = '<option value="">Általános szobai fényértékelés</option>' +
    plants.map(p => `<option value="${p.id}">${p.name} (${p.location})</option>`).join('');
  if (prevLight && plants.some(p => String(p.id) === prevLight)) {
    lightSel.value = prevLight;
  }

  const updSel = document.getElementById('update-target-plant');
  const prevUpd = updSel.value;
  updSel.innerHTML = '<option value="">Automatikus felismerés / új növényprofil</option>' +
    plants.map(p => `<option value="${p.id}">Frissítés: ${p.name}</option>`).join('');
  if (prevUpd && plants.some(p => String(p.id) === prevUpd)) {
    updSel.value = prevUpd;
  }
}

function matchesPlantFilter(plant, seasonCfg) {
  const effWaterDays = getEffectiveWaterDays(plant, seasonCfg);
  const effFertDays = getEffectiveFertDays(plant, seasonCfg);
  const w = daysLeft(plant.lastWatered, effWaterDays);
  const f = daysLeft(plant.lastFertilized, effFertDays);

  if (activePlantFilter === 'water-due' && w > 0) return false;
  if (activePlantFilter === 'fert-due' && f > 0) return false;
  if (activePlantFilter === 'issues' && (!plant.health || plant.health === 'healthy')) return false;

  if (plantSearchQuery) {
    const hay = `${plant.name || ''} ${plant.location || ''} ${plant.notes || ''}`.toLowerCase();
    if (!hay.includes(plantSearchQuery)) return false;
  }

  return true;
}

function renderAll() {
  const plants = loadPlants();
  const seasonCfg = getSeasonConfig();
  const openIds = loadOpenPlantIds();

  document.getElementById('season-header-badge').textContent = `Aktív: ${seasonCfg.label} • Kattints a módosításhoz`;
  document.getElementById('active-season-info').textContent = seasonCfg.summary;
  document.getElementById('season-banner-text').textContent =
    `${seasonCfg.label} ütemezés aktív • Locsolás/tápanyag naptár, rutinok és egészségkövetés.`;
  document.getElementById('calendar-season-note').textContent = seasonCfg.summary;

  populatePlantSelects(plants);

  const dueTasks = [];

  plants.forEach(p => {
    const effWaterDays = getEffectiveWaterDays(p, seasonCfg);
    const effFertDays = getEffectiveFertDays(p, seasonCfg);
    const effMl = getEffectiveWaterMl(p, seasonCfg);

    const w = daysLeft(p.lastWatered, effWaterDays);
    const f = daysLeft(p.lastFertilized, effFertDays);

    if (w <= 0) {
      dueTasks.push({ id: p.id, kind: 'water', name: p.name, label: `${SVG_ICONS.drop} Locsolás esedékes (~${effMl} ml)`, badge: 'due' });
    } else if (w <= 1) {
      dueTasks.push({ id: p.id, kind: 'water', name: p.name, label: `${SVG_ICONS.drop} Holnap locsolandó (~${effMl} ml)`, badge: 'soon' });
    }

    if (f <= 0) {
      dueTasks.push({ id: p.id, kind: 'fert', name: p.name, label: `${SVG_ICONS.fert} Tápozás esedékes (${seasonCfg.label})`, badge: 'due' });
    } else if (f <= 2) {
      dueTasks.push({ id: p.id, kind: 'fert', name: p.name, label: `${SVG_ICONS.fert} Tápozás ${f} nap múlva`, badge: 'soon' });
    }

    (p.routines || []).forEach(r => {
      const rLeft = daysLeft(r.lastDone, r.everyDays);
      if (rLeft <= 0) {
        dueTasks.push({ id: p.id, routineId: r.id, kind: 'routine', name: p.name, label: `${SVG_ICONS.routine} ${r.name} esedékes`, badge: 'due' });
      } else if (rLeft <= 1) {
        dueTasks.push({ id: p.id, routineId: r.id, kind: 'routine', name: p.name, label: `${SVG_ICONS.routine} ${r.name} (${rLeft} nap)`, badge: 'soon' });
      }
    });
  });

  const alerts = plants.filter(p => p.health && p.health !== 'healthy');
  document.getElementById('stat-due').textContent = dueTasks.filter(t => t.badge === 'due').length;
  document.getElementById('stat-plants').textContent = plants.length;
  document.getElementById('stat-alerts').textContent = alerts.length;

  const dueEl = document.getElementById('due-tasks-list');
  dueEl.innerHTML = dueTasks.length
    ? dueTasks.map(t => `
      <div class="card" style="display:flex; justify-content:space-between; align-items:center; gap:10px;">
        <div>
          <strong>${t.name}</strong><br>
          <span class="badge ${t.badge}" style="margin-top:6px;">${t.label}</span>
        </div>
        <button type="button" class="small" data-action="done-task" data-id="${t.id}" data-kind="${t.kind}" data-routine-id="${t.routineId || ''}">${SVG_ICONS.check}<span>Kész</span></button>
      </div>
    `).join('')
    : '<div class="card"><span class="badge ok">Ma minden növény rendben van</span></div>';

  const alertsEl = document.getElementById('health-alerts-list');
  alertsEl.innerHTML = alerts.length
    ? alerts.map(p => {
      const hm = HEALTH_META[p.health] || HEALTH_META.watch;
      const lastLog = p.healthLogs?.[0]?.note || p.notes || 'Nincs részletes megjegyzés.';
      return `
        <div class="card">
          <div style="display:flex; justify-content:space-between; align-items:center;">
            <strong>${p.name}</strong>
            <span class="badge ${hm.badge}">${hm.label}</span>
          </div>
          <p class="plant-sub" style="margin-top:6px;">${lastLog}</p>
          <div class="actions">
            <button type="button" class="small secondary" data-action="mark-healthy" data-id="${p.id}">Egészségesre állít</button>
          </div>
        </div>
      `;
    }).join('')
    : '<div class="card"><span class="badge ok">Nincs aktív egészségügyi riasztás</span></div>';

  const filteredPlants = plants.filter(p => matchesPlantFilter(p, seasonCfg));
  document.getElementById('plant-filter-count').textContent = `${filteredPlants.length} / ${plants.length}`;

  const listEl = document.getElementById('plants-list');
  listEl.innerHTML = filteredPlants.length
    ? filteredPlants.map(p => {
      const isOpen = openIds.includes(String(p.id));
      const effWaterDays = getEffectiveWaterDays(p, seasonCfg);
      const effFertDays = getEffectiveFertDays(p, seasonCfg);
      const effMl = getEffectiveWaterMl(p, seasonCfg);
      const w = daysLeft(p.lastWatered, effWaterDays);
      const f = daysLeft(p.lastFertilized, effFertDays);
      const hm = HEALTH_META[p.health] || HEALTH_META.healthy;

      const routinesHtml = (p.routines || []).map(r => {
        const left = daysLeft(r.lastDone, r.everyDays);
        return `
          <div class="routine-row">
            <div>
              <strong style="display:inline-flex;align-items:center;gap:5px;">${SVG_ICONS.routine}<span>${r.name}</span></strong>
              <span class="plant-sub">(minden ${r.everyDays}. nap)</span><br>
              <span class="badge ${left <= 0 ? 'due' : 'ok'}" style="margin-top:4px;">
                ${left <= 0 ? 'Ma esedékes' : `${left} nap múlva`}
              </span>
            </div>
            <div style="display:flex; gap:6px;">
              <button type="button" class="small secondary" data-action="do-routine" data-id="${p.id}" data-routine-id="${r.id}">${SVG_ICONS.check}</button>
              <button type="button" class="small outline" data-action="del-routine" data-id="${p.id}" data-routine-id="${r.id}">${SVG_ICONS.trash}</button>
            </div>
          </div>
        `;
      }).join('');

      const logsHtml = (p.healthLogs || []).slice(0, 3).map((l, idx) => {
        const fullText = (l.fullNote || l.note || '').trim();
        const shortText = summarizeTextCleanly(l.note || fullText, 2, 180);
        const hasMore = fullText && fullText !== shortText;
        return `
          <div class="health-log-item" id="log-${p.id}-${idx}">
            <div class="health-date">${formatDate(l.date)} • ${HEALTH_META[l.status]?.label || ''}</div>
            <div class="log-short">${shortText}</div>
            ${hasMore ? `<div class="log-full">${fullText.replace(/\n/g, '<br>')}</div>` : ''}
            ${hasMore ? `<button type="button" class="small outline" style="margin-top:6px;" data-action="toggle-log" data-log-id="log-${p.id}-${idx}">Teljes leírás</button>` : ''}
          </div>
        `;
      }).join('');

      return `
        <div class="card ${isOpen ? 'open' : ''}">
          <div class="collapse-header" data-toggle-card="${p.id}">
            <div class="plant-row" style="flex:1; min-width:0;">
              ${p.photo ? `<img class="plant-thumb" src="${p.photo}" alt="${p.name}" />` : `<div class="plant-thumb">${SVG_ICONS.leaf}</div>`}
              <div class="plant-info">
                <div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
                  <h4 class="plant-name">${p.name}</h4>
                  <span class="badge ${hm.badge}">${hm.label}</span>
                </div>
                <p class="plant-sub">${w <= 0 ? `Ma locsol (~${effMl} ml)` : `${w} nap (~${effMl} ml)`} • ${f <= 0 ? 'Ma táp' : `Táp: ${f} nap`}</p>
              </div>
            </div>
            ${SVG_ICONS.chevron}
          </div>

          <div class="collapse-body">
            <p class="plant-sub" style="margin-top:0;">${p.location} • Szezon: ${effWaterDays} nap / ~${effMl} ml • Táp: ${effFertDays} nap</p>

            <div class="actions">
              <button type="button" class="small" data-action="water" data-id="${p.id}">${SVG_ICONS.drop}<span>Locsolva</span></button>
              <button type="button" class="small secondary" data-action="fert" data-id="${p.id}">${SVG_ICONS.fert}<span>Tápozva</span></button>
              <button type="button" class="small outline" data-action="add-routine" data-id="${p.id}">${SVG_ICONS.plus}<span>Rutin</span></button>
              <select class="small" style="width:auto; margin:0; padding:7px 11px;" data-action="health-status" data-id="${p.id}">
                <option value="">Állapot...</option>
                <option value="healthy">Egészséges</option>
                <option value="watch">Figyelmet igényel</option>
                <option value="sick">Beteg / Kártevős</option>
                <option value="recovering">Lábadozik</option>
              </select>
              <button type="button" class="small outline" data-action="del-plant" data-id="${p.id}">${SVG_ICONS.trash}</button>
            </div>

            ${routinesHtml ? `<div class="routine-box">${routinesHtml}</div>` : ''}
            ${logsHtml ? `<div class="health-log">${logsHtml}</div>` : ''}
          </div>
        </div>
      `;
    }).join('')
    : `<div class="card">${plants.length ? 'Nincs a szűrésnek megfelelő növény.' : 'Még nincs saját növényed. Nyisd meg a „Saját növény hozzáadása” panelt fent, vagy fotózd le a Kamera fülön.'}</div>`;

  const calEl = document.getElementById('calendar-list');
  const events = [];
  for (let offset = 0; offset <= 14; offset++) {
    const dayStart = Date.now() + offset * DAY_MS;
    plants.forEach(p => {
      const effWaterDays = getEffectiveWaterDays(p, seasonCfg);
      const effFertDays = getEffectiveFertDays(p, seasonCfg);
      const effMl = getEffectiveWaterMl(p, seasonCfg);

      if (daysLeft(p.lastWatered, effWaterDays) === offset) {
        events.push({ offset, dateStr: formatDate(dayStart), text: `${SVG_ICONS.drop} ${p.name} – Locsolás (~${effMl} ml)` });
      }
      if (daysLeft(p.lastFertilized, effFertDays) === offset) {
        events.push({ offset, dateStr: formatDate(dayStart), text: `${SVG_ICONS.fert} ${p.name} – Tápozás` });
      }
      (p.routines || []).forEach(r => {
        if (daysLeft(r.lastDone, r.everyDays) === offset) {
          events.push({ offset, dateStr: formatDate(dayStart), text: `${SVG_ICONS.routine} ${p.name} – ${r.name}` });
        }
      });
    });
  }
  events.sort((a, b) => a.offset - b.offset);
  calEl.innerHTML = events.length
    ? events.map(e => `
      <div class="cal-item">
        <span style="display:inline-flex;align-items:center;gap:6px;"><strong>${e.dateStr}</strong> • ${e.text}</span>
        <span class="badge ${e.offset <= 0 ? 'due' : 'ok'}">${e.offset <= 0 ? 'Ma' : `${e.offset} nap`}</span>
      </div>
    `).join('')
    : '<p class="plant-sub">A következő 14 napban nincs ütemezett esemény.</p>';
}

document.getElementById('key-plantnet').value = localStorage.getItem('plantnet_key') || '';
document.getElementById('key-gemini').value = localStorage.getItem('gemini_key') || '';

document.getElementById('btn-save-keys').addEventListener('click', () => {
  localStorage.setItem('plantnet_key', document.getElementById('key-plantnet').value.trim());
  localStorage.setItem('gemini_key', document.getElementById('key-gemini').value.trim());
  alert('API kulcsok elmentve a telefonodra!');
});

async function callGeminiWithFallback(gemKey, parts) {
  let lastError = null;

  for (const model of GEMINI_MODELS) {
    for (let attempt = 0; attempt < 2; attempt++) {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(gemKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ contents: [{ parts }] })
        }
      );

      const rawText = await res.text();
      let data = {};
      try {
        data = JSON.parse(rawText);
      } catch (_) {
        data = { error: { message: rawText } };
      }

      if (res.ok) {
        const text = data.candidates?.[0]?.content?.parts?.[0]?.text || '';
        return { text, model };
      }

      const msg = data.error?.message || rawText || `HTTP ${res.status}`;
      lastError = new Error(`${model}: ${msg}`);

      const isOverloaded =
        res.status === 503 ||
        res.status === 429 ||
        /high demand|overloaded|temporarily unavailable|try again later/i.test(msg);

      if (!isOverloaded) {
        throw lastError;
      }

      if (attempt === 0) {
        await new Promise(r => setTimeout(r, 900));
      }
    }
  }

  throw lastError || new Error('A Gemini modellek jelenleg túlterheltek.');
}

function measureOnceFromVideo() {
  if (!video.videoWidth || !video.videoHeight) {
    throw new Error('A kamera képe még nem töltődött be.');
  }
  const tmp = document.createElement('canvas');
  tmp.width = 64;
  tmp.height = 64;
  const ctx = tmp.getContext('2d');
  ctx.drawImage(video, 0, 0, 64, 64);
  const px = ctx.getImageData(0, 0, 64, 64).data;

  let sum = 0;
  let count = 0;
  for (let i = 0; i < px.length; i += 4) {
    const lum = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
    sum += lum;
    count++;
  }
  const avg = Math.round(sum / Math.max(1, count));
  let level = 'Közepes / szórt fény';
  let tip = 'A legtöbb szobanövénynek (pl. Monstera, Pothos) jó kiindulási pont.';
  if (avg < 65) {
    level = 'Alacsony fény (árnyékosabb sarok)';
    tip = 'Inkább árnyéktűrő növényeknek (pl. Zamioculcas, Szobafikusz/árnyékosabb hely) javasolt.';
  } else if (avg > 165) {
    level = 'Erős fény (ablakhoz közeli hely)';
    tip = 'Fénykedvelő növényeknek jó; érzékeny levelű fajoknál figyeld, ne süsse meg a közvetlen tűző nap.';
  }
  return { avg, level, tip };
}

document.getElementById('btn-measure-light').addEventListener('click', async () => {
  const box = document.getElementById('light-result');
  const btn = document.getElementById('btn-measure-light');
  const selectedPlantId = document.getElementById('light-target-plant').value;
  const plant = loadPlants().find(p => String(p.id) === selectedPlantId);
  const gemKey = (localStorage.getItem('gemini_key') || '').trim();

  try {
    btn.disabled = true;
    const { avg, level, tip } = measureOnceFromVideo();
    let aiAdvice = '';

    if (gemKey && plant) {
      const prompt = `Egy szobanövény (${plant.name}, beállított helye: ${plant.location}) jelenlegi helyén a kamerás fénymérés eredménye: ${level} (átlagfényesség: ${avg}/255). Írj 2 tömör magyar mondatot, hogy ez a hely valószínűleg jó-e neki és mire érdemes figyelni!`;
      const { text } = await callGeminiWithFallback(gemKey, [{ text: prompt }]);
      aiAdvice = text;
    }

    box.style.display = 'block';
    box.innerHTML = `
      <div><strong>Mért fényszint:</strong> ${level} <span class="plant-sub">(${avg}/255, tájékoztató)</span></div>
      <div style="margin-top:4px;">${tip}</div>
      ${plant ? `<div style="margin-top:6px;"><strong>Kiválasztott növény:</strong> ${plant.name} (${plant.location})</div>` : ''}
      ${aiAdvice ? `<div style="margin-top:6px;">${aiAdvice.replace(/\n/g, '<br>')}</div>` : ''}
    `;
  } catch (e) {
    alert('Fénymérés hiba: ' + e.message);
  } finally {
    btn.disabled = false;
  }
});

function captureFrame() {
  if (!video.videoWidth || !video.videoHeight) {
    throw new Error('A kamera képe még nem töltődött be.');
  }
  const maxWidth = 960;
  const scale = Math.min(1, maxWidth / video.videoWidth);
  canvas.width = Math.round(video.videoWidth * scale);
  canvas.height = Math.round(video.videoHeight * scale);

  const ctx = canvas.getContext('2d');
  ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

  lastCapturedDataUrl = canvas.toDataURL('image/jpeg', 0.72);
  lastFingerprint = extractVisualFingerprint(canvas);

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) reject(new Error('Nem sikerült képfájlt létrehozni a fotóból.'));
      else resolve(blob);
    }, 'image/jpeg', 0.8);
  });
}

document.getElementById('btn-save-photo-only').addEventListener('click', () => {
  try {
    captureFrame();
    const name = prompt('Mi legyen a növény neve?')?.trim();
    if (!name) return;
    const now = Date.now();
    const plants = loadPlants();
    plants.unshift({
      id: now,
      name,
      location: 'Otthon',
      waterDays: 7,
      fertDays: 21,
      waterMl: 250,
      lastWatered: now,
      lastFertilized: now,
      health: 'healthy',
      photo: lastCapturedDataUrl,
      fingerprints: lastFingerprint ? [lastFingerprint] : [],
      notes: '',
      routines: [],
      healthLogs: []
    });
    savePlants(plants);
    lastCapturedDataUrl = '';
    lastFingerprint = null;
    renderAll();
    alert(`${name} elmentve fotóval együtt!`);
  } catch (e) {
    alert(e.message);
  }
});

function inferHealthStatusFromText(text) {
  const low = (text || '').toLowerCase();
  if (low.includes('kártevő') || low.includes('atka') || low.includes('tetű') || low.includes('gomba') || low.includes('penész') || low.includes('rothad')) {
    return 'sick';
  }
  if (low.includes('sárg') || low.includes('folt') || low.includes('hiány') || low.includes('száraz') || low.includes('túlöntöz') || low.includes('figyel')) {
    return 'watch';
  }
  return 'healthy';
}

async function identifyWithPlantNet(blob) {
  const pnKey = (localStorage.getItem('plantnet_key') || '').trim();
  if (!pnKey) return null;

  const fd = new FormData();
  fd.append('images', blob, 'plant.jpg');
  fd.append('organs', 'auto');

  const pnRes = await fetch(`https://my-api.plantnet.org/v2/identify/all?api-key=${encodeURIComponent(pnKey)}&lang=hu`, {
    method: 'POST',
    body: fd
  });

  const rawText = await pnRes.text();
  let pnData = {};
  try {
    pnData = JSON.parse(rawText);
  } catch (_) {
    pnData = { message: rawText };
  }

  if (!pnRes.ok) {
    const detail = pnData.message || pnData.error || rawText || 'Ismeretlen szerverhiba';
    throw new Error(`PlantNet HTTP ${pnRes.status}: ${detail}`);
  }

  const best = pnData.results?.[0];
  if (!best) return null;

  const latin = best.species.scientificNameWithoutAuthor;
  const common = best.species.commonNames?.[0] || latin;
  const scorePct = Math.round(best.score * 100);
  return {
    common,
    latin,
    scorePct,
    subtitle: `${latin} • ${scorePct}% PlantNet egyezés`
  };
}

async function buildCombinedPlantProfile(blob, gemKey, explicitTargetPlant) {
  const localMatch = !explicitTargetPlant ? findLearnedMatch(lastFingerprint, 0.94) : null;
  let identified = null;

  if (explicitTargetPlant) {
    identified = {
      common: explicitTargetPlant.name,
      latin: '',
      scorePct: 100,
      subtitle: `Meglévő növényprofil frissítése • ${explicitTargetPlant.location}`
    };
  } else if (localMatch) {
    identified = {
      common: localMatch.plant.name,
      latin: '',
      scorePct: Math.round(localMatch.score * 100),
      subtitle: `Helyi memória • ${Math.round(localMatch.score * 100)}% hasonlóság`
    };
  } else {
    identified = await identifyWithPlantNet(blob);
  }

  const plantLabel = identified
    ? (identified.latin ? `${identified.common} (${identified.latin})` : identified.common)
    : 'Ismeretlen növény';

  let waterDays = explicitTargetPlant?.waterDays || 7;
  let fertDays = explicitTargetPlant?.fertDays || 21;
  let waterMl = explicitTargetPlant?.waterMl || 250;
  let healthStatus = explicitTargetPlant?.health || 'healthy';
  let careHtml = '';
  let healthSummary = '';

  if (gemKey) {
    const base64 = (lastCapturedDataUrl || '').split(',')[1];
    const prompt = `Elemezd ezt a növényfotót egyetlen átfogó növényprofilhoz magyarul. Növény: ${plantLabel}.
1) Röviden írd le a levél- és egészségi állapotot (tápanyaghiány, túlöntözés, kártevő, gomba vagy levélfolt, illetve ha egészséges).
2) Adj tömör gondozási javaslatot (fény, locsolás, tápanyag).
3) A legvégén pontosan ebben a formátumban írd le a számokat:
PROFIL_ADATOK: locsolas=X, tapozas=Y, viz_ml=Z, allapot=healthy|watch|sick|recovering`;

    const parts = [
      { text: prompt },
      ...(base64 ? [{ inline_data: { mime_type: 'image/jpeg', data: base64 } }] : [])
    ];

    const { text: txt } = await callGeminiWithFallback(gemKey, parts);
    const m = txt.match(/locsolas=(\d+).*tapozas=(\d+).*viz_ml=(\d+).*allapot=(healthy|watch|sick|recovering)/i);
    if (m) {
      waterDays = Math.max(1, Number(m[1]));
      fertDays = Math.max(1, Number(m[2]));
      waterMl = Math.max(20, Number(m[3]));
      healthStatus = m[4].toLowerCase();
    } else {
      healthStatus = inferHealthStatusFromText(txt);
    }

    const cleanTxt = txt.replace(/PROFIL_ADATOK:.*/is, '').trim();
    healthSummary = summarizeTextCleanly(cleanTxt, 2, 220);
    careHtml = cleanTxt.replace(/\n/g, '<br>');
  } else {
    careHtml = `<p>Ajánlott alap ütem: locsolás ${waterDays} naponta (~${waterMl} ml), tápozás ${fertDays} naponta.</p>`;
    healthSummary = `${identified?.subtitle || 'Fotós profil'} – locsolás ${waterDays} naponta, tápozás ${fertDays} naponta.`;
  }

  const title = identified ? identified.common : 'Vizsgált növény';
  const subtitle = identified ? identified.subtitle : 'Állapot- és gondozási profil';

  const html = `
    <p><strong>Javasolt ciklus:</strong> locsolás ${waterDays} naponta (~${waterMl} ml), tápozás ${fertDays} naponta.</p>
    <div>${careHtml}</div>
  `;

  return {
    title,
    subtitle,
    html,
    healthStatus,
    matchedExistingId: explicitTargetPlant?.id || localMatch?.plant?.id || null,
    draft: {
      name: title,
      location: explicitTargetPlant?.location || 'Otthon',
      waterDays,
      fertDays,
      waterMl,
      health: healthStatus,
      fingerprint: lastFingerprint,
      notes: healthSummary
    }
  };
}

document.getElementById('btn-snap').addEventListener('click', async () => {
  const gemKey = (localStorage.getItem('gemini_key') || '').trim();
  const pnKey = (localStorage.getItem('plantnet_key') || '').trim();
  const targetId = document.getElementById('update-target-plant').value;
  const explicitTargetPlant = targetId ? loadPlants().find(p => String(p.id) === targetId) : null;
  const btn = document.getElementById('btn-snap');

  if (!pnKey && !gemKey && !explicitTargetPlant) {
    return alert('Add meg legalább a PlantNet vagy a Gemini API kulcsot a Beállítások fülön!');
  }

  try {
    const blob = await captureFrame();
    btn.disabled = true;
    btn.innerHTML = '<span>Profil készítése...</span>';

    const result = await buildCombinedPlantProfile(blob, gemKey, explicitTargetPlant);
    const hm = HEALTH_META[result.healthStatus] || HEALTH_META.healthy;

    document.getElementById('ai-title').textContent = result.title;
    document.getElementById('ai-subtitle').textContent = result.subtitle;
    document.getElementById('ai-body').innerHTML = result.html;

    const badgeEl = document.getElementById('ai-health-badge');
    badgeEl.className = `badge ${hm.badge}`;
    badgeEl.textContent = hm.label;

    document.getElementById('ai-result').style.display = 'block';
    pendingPlantDraft = result.draft;
    matchedExistingPlantId = result.matchedExistingId;

    const adoptBtn = document.getElementById('btn-adopt-ai');
    const updateBtn = document.getElementById('btn-update-existing-ai');

    if (matchedExistingPlantId) {
      updateBtn.style.display = 'inline-flex';
      adoptBtn.style.display = 'inline-flex';
      adoptBtn.textContent = 'Inkább külön új növényként mentem';
    } else {
      updateBtn.style.display = 'none';
      adoptBtn.style.display = 'inline-flex';
      adoptBtn.textContent = 'Hozzáadás a saját növényeimhez';
    }
  } catch (e) {
    alert('Hiba: ' + e.message);
  } finally {
    btn.disabled = false;
    btn.innerHTML = `${SVG_ICONS.camera}<span>Fotózás & teljes profil</span>`;
  }
});

document.getElementById('btn-adopt-ai').addEventListener('click', () => {
  if (!pendingPlantDraft) return;
  const now = Date.now();
  const plants = loadPlants();
  plants.unshift({
    id: now,
    name: pendingPlantDraft.name,
    location: pendingPlantDraft.location || 'Otthon',
    waterDays: pendingPlantDraft.waterDays,
    fertDays: pendingPlantDraft.fertDays,
    waterMl: pendingPlantDraft.waterMl || 250,
    lastWatered: now,
    lastFertilized: now,
    health: pendingPlantDraft.health || 'healthy',
    photo: lastCapturedDataUrl || '',
    fingerprints: pendingPlantDraft.fingerprint ? [pendingPlantDraft.fingerprint] : [],
    notes: pendingPlantDraft.notes,
    routines: [],
    healthLogs: pendingPlantDraft.notes ? [{ date: now, status: pendingPlantDraft.health || 'healthy', note: pendingPlantDraft.notes }] : []
  });
  savePlants(plants);
  pendingPlantDraft = null;
  matchedExistingPlantId = null;
  document.getElementById('ai-result').style.display = 'none';
  renderAll();
  ensureLiveCameraIfActive(true);
  alert('Növényprofil elmentve a saját növényeidhez!');
});

document.getElementById('btn-update-existing-ai').addEventListener('click', () => {
  if (!pendingPlantDraft || !matchedExistingPlantId) return;
  const now = Date.now();
  let updatedName = '';

  const plants = loadPlants().map(p => {
    if (p.id === matchedExistingPlantId) {
      updatedName = p.name;
      p.health = pendingPlantDraft.health || p.health || 'healthy';
      p.waterDays = pendingPlantDraft.waterDays || p.waterDays;
      p.fertDays = pendingPlantDraft.fertDays || p.fertDays;
      p.waterMl = pendingPlantDraft.waterMl || p.waterMl || 250;
      if (lastCapturedDataUrl) p.photo = lastCapturedDataUrl;
      if (lastFingerprint) {
        const list = p.fingerprints || (p.fingerprint ? [p.fingerprint] : []);
        list.unshift(lastFingerprint);
        p.fingerprints = list.slice(0, 5);
      }
      if (pendingPlantDraft.notes) {
        p.notes = pendingPlantDraft.notes;
        p.healthLogs = p.healthLogs || [];
        p.healthLogs.unshift({
          date: now,
          status: p.health,
          note: pendingPlantDraft.notes
        });
      }
    }
    return p;
  });

  savePlants(plants);
  pendingPlantDraft = null;
  matchedExistingPlantId = null;
  document.getElementById('update-target-plant').value = '';
  document.getElementById('ai-result').style.display = 'none';
  renderAll();
  ensureLiveCameraIfActive(true);
  alert(`${updatedName || 'Növény'} profilja és állapota frissítve!`);
});

renderAll();
initPlantsStorage();
