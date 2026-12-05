if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch(console.error);
}

const DAY_MS = 86400000;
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
  leaf: '<svg class="ico-svg ico-lg" viewBox="0 0 24 24"><path d="M12 21V11" /><path d="M12 13C7 13 4 9.5 4 5c4.5 0 8 3 8 8Z" /><path d="M12 15c5 0 8-3 8-7-4.5 0-8 3-8 7Z" /></svg>'
};

document.getElementById('today-label').textContent = new Date().toLocaleDateString('hu-HU', {
  month: 'short', day: 'numeric', weekday: 'short'
});

// Pasztell hangulat-színprofilok mentése
const themeSwitcher = document.getElementById('theme-switcher');
const savedTheme = localStorage.getItem('plantlover_theme') || 'sage';
document.body.dataset.theme = savedTheme;
themeSwitcher.value = savedTheme;

themeSwitcher.addEventListener('change', () => {
  const nextTheme = themeSwitcher.value;
  document.body.dataset.theme = nextTheme;
  localStorage.setItem('plantlover_theme', nextTheme);
});

// Navigáció
document.querySelectorAll('nav button').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('nav button').forEach(b => b.classList.remove('active'));
    document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
    btn.classList.add('active');
    document.getElementById(btn.dataset.view).classList.add('active');
    renderAll();
    if (btn.dataset.view === 'view-camera') startCamera();
  });
});

function loadPlants() {
  return JSON.parse(localStorage.getItem('plantapulse_plants') || '[]');
}

function savePlants(plants) {
  localStorage.setItem('plantapulse_plants', JSON.stringify(plants));
}

function daysLeft(lastTs, intervalDays) {
  const nextTs = Number(lastTs) + Number(intervalDays) * DAY_MS;
  return Math.ceil((nextTs - Date.now()) / DAY_MS);
}

function formatDate(ts) {
  return new Date(ts).toLocaleDateString('hu-HU', { month: 'short', day: 'numeric' });
}

document.getElementById('btn-add-plant').addEventListener('click', () => {
  const name = document.getElementById('p-name').value.trim();
  if (!name) return alert('Kérlek, add meg a növény nevét!');

  const health = document.getElementById('p-health').value;
  const notes = document.getElementById('p-notes').value.trim();
  const routineName = document.getElementById('p-routine-name').value.trim();
  const routineDays = Math.max(1, Number(document.getElementById('p-routine-days').value) || 7);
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
    lastWatered: now,
    lastFertilized: now,
    health,
    photo: lastCapturedDataUrl || '',
    notes,
    routines,
    healthLogs: notes ? [{ date: now, status: health, note: notes }] : []
  });

  savePlants(plants);
  lastCapturedDataUrl = '';
  document.getElementById('p-name').value = '';
  document.getElementById('p-location').value = '';
  document.getElementById('p-routine-name').value = '';
  document.getElementById('p-notes').value = '';
  renderAll();
  alert(`${name} hozzáadva a gyűjteményhez!`);
});

window.doCare = (id, type) => {
  const plants = loadPlants().map(p => {
    if (p.id === id) {
      if (type === 'water') p.lastWatered = Date.now();
      if (type === 'fert') p.lastFertilized = Date.now();
    }
    return p;
  });
  savePlants(plants);
  renderAll();
};

window.addRoutine = (plantId) => {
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
};

window.doRoutine = (plantId, routineId) => {
  const plants = loadPlants().map(p => {
    if (p.id === plantId) {
      p.routines = (p.routines || []).map(r => r.id === routineId ? { ...r, lastDone: Date.now() } : r);
    }
    return p;
  });
  savePlants(plants);
  renderAll();
};

window.deleteRoutine = (plantId, routineId) => {
  const plants = loadPlants().map(p => {
    if (p.id === plantId) {
      p.routines = (p.routines || []).filter(r => r.id !== routineId);
    }
    return p;
  });
  savePlants(plants);
  renderAll();
};

window.updateHealth = (id, newStatus) => {
  const note = prompt('Egészségügyi megjegyzés (pl. új hajtás, sárga levél levágva, atka ellen fújva):') || '';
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
};

window.deletePlant = (id) => {
  if (!confirm('Biztosan törlöd ezt a növényt a gyűjteményből?')) return;
  savePlants(loadPlants().filter(p => p.id !== id));
  renderAll();
};

document.getElementById('btn-export-json').addEventListener('click', () => {
  const payload = {
    app: 'PlantLover',
    version: 3,
    exportedAt: new Date().toISOString(),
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

function renderAll() {
  const plants = loadPlants();
  const dueTasks = [];

  plants.forEach(p => {
    const w = daysLeft(p.lastWatered, p.waterDays);
    const f = daysLeft(p.lastFertilized, p.fertDays);
    if (w <= 0) dueTasks.push({ id: p.id, kind: 'water', name: p.name, label: `${SVG_ICONS.drop} Locsolás esedékes`, badge: 'due' });
    else if (w <= 1) dueTasks.push({ id: p.id, kind: 'water', name: p.name, label: `${SVG_ICONS.drop} Holnap locsolandó`, badge: 'soon' });

    if (f <= 0) dueTasks.push({ id: p.id, kind: 'fert', name: p.name, label: `${SVG_ICONS.fert} Tápozás esedékes`, badge: 'due' });
    else if (f <= 2) dueTasks.push({ id: p.id, kind: 'fert', name: p.name, label: `${SVG_ICONS.fert} Tápozás ${f} nap múlva`, badge: 'soon' });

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
    ? dueTasks.map(t => {
      const actionCall = t.kind === 'routine'
        ? `doRoutine(${t.id}, ${t.routineId})`
        : `doCare(${t.id}, '${t.kind}')`;
      return `
        <div class="card" style="display:flex; justify-content:space-between; align-items:center; gap:10px;">
          <div>
            <strong>${t.name}</strong><br>
            <span class="badge ${t.badge}" style="margin-top:6px;">${t.label}</span>
          </div>
          <button class="small" onclick="${actionCall}">${SVG_ICONS.check}<span>Kész</span></button>
        </div>
      `;
    }).join('')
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
            <button class="small secondary" onclick="updateHealth(${p.id}, 'healthy')">Egészségesre állít</button>
          </div>
        </div>
      `;
    }).join('')
    : '<div class="card"><span class="badge ok">Nincs aktív egészségügyi riasztás</span></div>';

  const listEl = document.getElementById('plants-list');
  listEl.innerHTML = plants.length
    ? plants.map(p => {
      const w = daysLeft(p.lastWatered, p.waterDays);
      const f = daysLeft(p.lastFertilized, p.fertDays);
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
              <button class="small secondary" onclick="doRoutine(${p.id}, ${r.id})">${SVG_ICONS.check}</button>
              <button class="small outline" onclick="deleteRoutine(${p.id}, ${r.id})">${SVG_ICONS.trash}</button>
            </div>
          </div>
        `;
      }).join('');

      const logsHtml = (p.healthLogs || []).slice(0, 3).map(l => `
        <div class="health-log-item">
          <div class="health-date">${formatDate(l.date)} • ${HEALTH_META[l.status]?.label || ''}</div>
          <div>${l.note}</div>
        </div>
      `).join('');

      return `
        <div class="card">
          <div class="plant-row">
            ${p.photo ? `<img class="plant-thumb" src="${p.photo}" alt="${p.name}" />` : `<div class="plant-thumb">${SVG_ICONS.leaf}</div>`}
            <div class="plant-info">
              <div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
                <h4 class="plant-name">${p.name}</h4>
                <span class="badge ${hm.badge}">${hm.label}</span>
              </div>
              <p class="plant-sub">${p.location} • Locsolás: ${p.waterDays} naponta • Tápozás: ${p.fertDays} naponta</p>
            </div>
          </div>

          <div class="actions">
            <span class="badge ${w <= 0 ? 'due' : 'ok'}">${SVG_ICONS.drop}<span>${w <= 0 ? 'Ma locsolandó' : `${w} nap múlva`}</span></span>
            <span class="badge ${f <= 0 ? 'soon' : 'ok'}">${SVG_ICONS.fert}<span>${f <= 0 ? 'Ma tápozandó' : `${f} nap múlva`}</span></span>
          </div>

          <div class="actions">
            <button class="small" onclick="doCare(${p.id}, 'water')">${SVG_ICONS.drop}<span>Locsolva</span></button>
            <button class="small secondary" onclick="doCare(${p.id}, 'fert')">${SVG_ICONS.fert}<span>Tápozva</span></button>
            <button class="small outline" onclick="addRoutine(${p.id})">${SVG_ICONS.plus}<span>Rutin</span></button>
            <select class="small" style="width:auto; margin:0; padding:7px 11px;" onchange="if(this.value){ updateHealth(${p.id}, this.value); this.value=''; }">
              <option value="">Állapot...</option>
              <option value="healthy">Egészséges</option>
              <option value="watch">Figyelmet igényel</option>
              <option value="sick">Beteg / Kártevős</option>
              <option value="recovering">Lábadozik</option>
            </select>
            <button class="small outline" onclick="deletePlant(${p.id})">${SVG_ICONS.trash}</button>
          </div>

          ${routinesHtml ? `<div class="routine-box">${routinesHtml}</div>` : ''}
          ${logsHtml ? `<div class="health-log">${logsHtml}</div>` : ''}
        </div>
      `;
    }).join('')
    : '<div class="card">Még nincs saját növényed. Adj hozzá egyet fent, vagy fotózd le a Kamera fülön.</div>';

  const calEl = document.getElementById('calendar-list');
  const events = [];
  for (let offset = 0; offset <= 14; offset++) {
    const dayStart = Date.now() + offset * DAY_MS;
    plants.forEach(p => {
      if (daysLeft(p.lastWatered, p.waterDays) === offset) {
        events.push({ offset, dateStr: formatDate(dayStart), text: `${SVG_ICONS.drop} ${p.name} – Locsolás` });
      }
      if (daysLeft(p.lastFertilized, p.fertDays) === offset) {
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

// Kamera + AI felismerés / egészségvizsgálat
const video = document.getElementById('video');
const canvas = document.getElementById('canvas');
let cameraStarted = false;
let lastCapturedDataUrl = '';
let pendingPlantDraft = null;

async function startCamera() {
  if (cameraStarted || !navigator.mediaDevices?.getUserMedia) return;
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: 'environment' } },
      audio: false
    });
    video.srcObject = stream;
    cameraStarted = true;
  } catch (err) {
    console.warn('Kamera nem érhető el:', err);
  }
}

document.getElementById('key-plantnet').value = localStorage.getItem('plantnet_key') || '';
document.getElementById('key-gemini').value = localStorage.getItem('gemini_key') || '';

document.getElementById('btn-save-keys').addEventListener('click', () => {
  localStorage.setItem('plantnet_key', document.getElementById('key-plantnet').value.trim());
  localStorage.setItem('gemini_key', document.getElementById('key-gemini').value.trim());
  alert('API kulcsok elmentve a telefonodra!');
});

function captureFrame() {
  if (!video.videoWidth) throw new Error('A kamera képe még nem töltődött be.');
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  canvas.getContext('2d').drawImage(video, 0, 0);
  lastCapturedDataUrl = canvas.toDataURL('image/jpeg', 0.75);
  return new Promise(res => canvas.toBlob(res, 'image/jpeg', 0.85));
}

document.getElementById('btn-save-photo-only').addEventListener('click', () => {
  try {
    captureFrame();
    const name = prompt('Mi legyen a növény neve?')?.trim();
    if (!name) return;
    const now = Date.now();
    const plants = loadPlants();
    plants.unshift({
      id: now, name, location: 'Otthon', waterDays: 7, fertDays: 21,
      lastWatered: now, lastFertilized: now, health: 'healthy',
      photo: lastCapturedDataUrl, notes: '', routines: [], healthLogs: []
    });
    savePlants(plants);
    lastCapturedDataUrl = '';
    renderAll();
    alert(`${name} elmentve fotóval együtt!`);
  } catch (e) {
    alert(e.message);
  }
});

document.getElementById('btn-snap').addEventListener('click', async () => {
  const mode = document.getElementById('cam-mode').value;
  const pnKey = localStorage.getItem('plantnet_key');
  const gemKey = localStorage.getItem('gemini_key');
  const btn = document.getElementById('btn-snap');

  try {
    const blob = await captureFrame();
    btn.disabled = true;
    btn.innerHTML = '<span>Elemzés...</span>';

    let title = '';
    let subtitle = '';
    let html = '';
    let waterDays = 7;
    let fertDays = 21;

    if (mode === 'identify') {
      if (!pnKey) throw new Error('Add meg a PlantNet API kulcsot a kamera fül alján!');
      const fd = new FormData();
      fd.append('images', blob, 'plant.jpg');
      fd.append('organs', 'auto');
      const pnRes = await fetch(`https://my-api.plantnet.org/v2/identify/all?api-key=${encodeURIComponent(pnKey)}&lang=hu`, {
        method: 'POST', body: fd
      });
      const pnData = await pnRes.json();
      const best = pnData.results?.[0];
      if (!best) throw new Error('Nem sikerült beazonosítani a növényt.');

      const latin = best.species.scientificNameWithoutAuthor;
      title = best.species.commonNames?.[0] || latin;
      subtitle = `${latin} • ${Math.round(best.score * 100)}% egyezés`;
      html = `<p>Sikeres felismerés.</p>`;

      if (gemKey) {
        const prompt = `Adj tömör, magyar nyelvű gondozási útmutatót ehhez a növényhez: ${title} (${latin}). Fény, locsolás (naponta), tápozás (naponta). A végén írd le: JAVASOLT_NAPOK: locsolas=X, tapozas=Y`;
        const gRes = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(gemKey)}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] })
        });
        const gData = await gRes.json();
        const txt = gData.candidates?.[0]?.content?.parts?.[0]?.text || '';
        const m = txt.match(/locsolas=(\d+).*tapozas=(\d+)/i);
        if (m) { waterDays = Number(m[1]); fertDays = Number(m[2]); }
        html += txt.replace(/JAVASOLT_NAPOK:.*/i, '').replace(/\n/g, '<br>');
      }
      pendingPlantDraft = { name: title, waterDays, fertDays, notes: `${subtitle} – Ajánlott locsolás: ${waterDays} naponta, tápozás: ${fertDays} naponta.` };
    } else {
      if (!gemKey) throw new Error('Az egészségvizsgálathoz add meg a Gemini API kulcsot!');
      const base64 = lastCapturedDataUrl.split(',')[1];
      const prompt = 'Vizsgáld meg ezt a növényfotót magyarul: látszik-e rajta tápanyaghiány, túlöntözés, kártevő, gomba vagy levélfolt? Adj konkrét, gyakorlatias teendőket.';
      const gRes = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(gemKey)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{
            parts: [
              { text: prompt },
              { inline_data: { mime_type: 'image/jpeg', data: base64 } }
            ]
          }]
        })
      });
      const gData = await gRes.json();
      const txt = gData.candidates?.[0]?.content?.parts?.[0]?.text || 'Nem érkezett válasz.';
      title = 'Egészségügyi állapotfelmérés';
      subtitle = 'AI levél- és növényvizsgálat';
      html = txt.replace(/\n/g, '<br>');
      pendingPlantDraft = { name: 'Vizsgált növény', waterDays: 7, fertDays: 21, notes: txt.slice(0, 220) };
    }

    document.getElementById('ai-title').textContent = title;
    document.getElementById('ai-subtitle').textContent = subtitle;
    document.getElementById('ai-body').innerHTML = html;
    document.getElementById('ai-result').style.display = 'block';
  } catch (e) {
    alert('Hiba: ' + e.message);
  } finally {
    btn.disabled = false;
    btn.innerHTML = '<svg class="ico-svg" viewBox="0 0 24 24"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" /><circle cx="12" cy="13" r="4" /></svg><span>Fotózás & elemzés</span>';
  }
});

document.getElementById('btn-adopt-ai').addEventListener('click', () => {
  if (!pendingPlantDraft) return;
  const now = Date.now();
  const plants = loadPlants();
  plants.unshift({
    id: now,
    name: pendingPlantDraft.name,
    location: 'Otthon',
    waterDays: pendingPlantDraft.waterDays,
    fertDays: pendingPlantDraft.fertDays,
    lastWatered: now,
    lastFertilized: now,
    health: 'healthy',
    photo: lastCapturedDataUrl || '',
    notes: pendingPlantDraft.notes,
    routines: [],
    healthLogs: pendingPlantDraft.notes ? [{ date: now, status: 'healthy', note: pendingPlantDraft.notes }] : []
  });
  savePlants(plants);
  renderAll();
  alert(`${pendingPlantDraft.name} hozzáadva a saját növényeidhez!`);
});

renderAll();