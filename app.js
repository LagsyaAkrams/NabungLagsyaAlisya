// Ganti dengan URL Web App dari Apps Script yang di-deploy langsung dari Google Sheet kalian:
const API_URL = 'https://script.google.com/macros/s/AKfycbxjYG0u5cCXmF2r6gtBcePL__0W20ZNYhWrC2NMDIevKTINNQMO4DMY22Lkvw9RV9xj/exec';
const TARGET_NIKAH = 96000000;
const CACHE_KEY = 'tabungan_lagsya_alisya_cache_v1';

const state = {
  pin: '',
  data: { spreadsheetTitle: 'Google Sheet', deposits: [] },
  busy: false,
  queue: Promise.resolve(),
  pollTimer: null
};

function rp(n) {
  return 'Rp' + Number(n || 0).toLocaleString('id-ID');
}

function setStatus(msg, isError = false) {
  const el = document.getElementById('statusText');
  if (!el) return;
  el.textContent = msg;
  el.className = 'status-pill ' + (isError ? 'is-error' : 'is-ok');
}

function setBusy(flag) {
  state.busy = flag;
  document.querySelectorAll('button').forEach((btn) => {
    if (btn.dataset.keepEnabled === '1') return;
    btn.disabled = flag;
  });
}

function saveCache(data) {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify({ savedAt: Date.now(), data }));
  } catch (_) {}
}

function readCache() {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    return JSON.parse(raw).data || null;
  } catch (_) {
    return null;
  }
}

function enqueue(fn) {
  const run = state.queue.then(fn, fn);
  state.queue = run.catch(() => {});
  return run;
}

async function callApi(payload) {
  if (!API_URL || API_URL.includes('GANTI_DENGAN')) {
    throw new Error('Isi API_URL di app.js terlebih dahulu.');
  }
  const ctrl = new AbortController();
  const timeout = setTimeout(() => ctrl.abort(), 15000);
  try {
    const res = await fetch(API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload),
      signal: ctrl.signal
    });
    const json = await res.json();
    if (!json.ok) throw new Error(json.error || 'Terjadi kesalahan.');
    return json.data;
  } finally {
    clearTimeout(timeout);
  }
}

function animateNumber(el, target) {
  if (!el) return;
  const start = Number(el.dataset.val || 0);
  const end = Number(target || 0);
  el.dataset.val = String(end);
  if (start === end) {
    el.textContent = rp(end);
    return;
  }
  const t0 = performance.now();
  const dur = 360;
  function step(now) {
    const p = Math.min(1, (now - t0) / dur);
    const eased = 1 - Math.pow(1 - p, 3);
    el.textContent = rp(Math.round(start + (end - start) * eased));
    if (p < 1) requestAnimationFrame(step);
  }
  requestAnimationFrame(step);
}

function render(data) {
  state.data = data;
  saveCache(data);

  const list = Array.isArray(data.deposits) ? data.deposits : [];
  let total = 0;
  let lagsya = 0;
  let alisya = 0;

  const tbody = document.getElementById('depositRows');
  if (!list.length) {
    tbody.innerHTML = '<tr><td colspan="6" class="empty-row">Belum ada setoran di tab Tracker_Setoran_App. Yuk isi yang pertama! 🌱</td></tr>';
  } else {
    const frag = document.createDocumentFragment();
    list.forEach((d) => {
      const nom = Number(d.nominal || 0);
      total += nom;
      if (d.penyetor === 'Lagsya') lagsya += nom;
      if (d.penyetor === 'Alisya') alisya += nom;

      const cls = d.penyetor === 'Lagsya' ? 'lagsya' : d.penyetor === 'Alisya' ? 'alisya' : 'bareng';
      const emo = d.penyetor === 'Lagsya' ? '👨🏻' : d.penyetor === 'Alisya' ? '👩🏻' : '✨';

      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td>${d.tanggal || '-'}</td>
        <td><span class="pill ${cls}">${emo} ${d.penyetor}</span></td>
        <td>${d.pos || '-'}</td>
        <td>${d.catatan || '-'}</td>
        <td class="right"><b class="amt">${rp(nom)}</b></td>
        <td class="right"><button class="btn-del" data-id="${d.id}">🗑️</button></td>
      `;
      frag.appendChild(tr);
    });
    tbody.replaceChildren(frag);
  }

  animateNumber(document.getElementById('kpiTotal'), total);
  animateNumber(document.getElementById('kpiLagsya'), lagsya);
  animateNumber(document.getElementById('kpiAlisya'), alisya);
  animateNumber(document.getElementById('kpiGap'), Math.max(0, TARGET_NIKAH - total));

  const pct = Math.min(100, Math.round((total / TARGET_NIKAH) * 100));
  document.getElementById('progressPct').textContent = pct + '%';
  document.getElementById('progressFill').style.width = Math.max(pct, 2) + '%';

  const note = document.getElementById('progressNote');
  if (pct >= 100) note.textContent = 'Yeay!! Target Rp96 jt sudah tercapai 🎉💍';
  else if (pct >= 50) note.textContent = 'Sudah lewat setengah jalan, semangat terus berdua! 🌷✨';
  else if (pct > 0) note.textContent = 'Langkah awal yang manis! Terus konsisten ya 💕';
  else note.textContent = 'Yuk mulai nabung bareng, sedikit-sedikit jadi bukit! 🌱';

  setStatus(`Tersinkron ke: ${data.spreadsheetTitle || 'Google Sheet'} (${list.length} catatan) ✨`, false);
}

function loadData(silent = false) {
  const pinInput = document.getElementById('pinInput');
  const pin = (pinInput ? pinInput.value.trim() : '') || state.pin;
  state.pin = pin;

  return enqueue(async () => {
    try {
      if (!silent) {
        setBusy(true);
        setStatus('Memuat data dari Google Sheets... ☁️', false);
      }
      const data = await callApi({ action: 'getAll', pin });
      render(data);
    } catch (e) {
      if (!silent) setStatus('Gagal: ' + e.message, true);
    } finally {
      if (!silent) setBusy(false);
    }
  });
}

function addDeposit() {
  const pin = (document.getElementById('pinInput').value.trim()) || state.pin;
  const tanggal = document.getElementById('depDate').value;
  const penyetor = document.getElementById('depPerson').value;
  const nominal = Number(document.getElementById('depAmount').value);
  const pos = document.getElementById('depPos').value;
  const catatan = document.getElementById('depNote').value.trim();

  if (!(nominal > 0)) {
    setStatus('Nominal harus lebih dari 0 ya 🥺', true);
    return;
  }

  state.pin = pin;

  // Optimistic update: tampilkan dulu di layar biar terasa instan
  const tempId = 'TMP-' + Date.now();
  const optimistic = {
    ...state.data,
    deposits: [{ id: tempId, tanggal, penyetor, nominal, pos, catatan }, ...(state.data.deposits || [])]
  };
  render(optimistic);

  return enqueue(async () => {
    try {
      setBusy(true);
      setStatus('Menyimpan ke Google Sheets... ✨', false);
      const data = await callApi({ action: 'addDeposit', pin, tanggal, penyetor, nominal, pos, catatan });
      document.getElementById('depAmount').value = '';
      document.getElementById('depNote').value = '';
      render(data);
    } catch (e) {
      setStatus('Gagal menyimpan: ' + e.message, true);
      await loadData(true);
    } finally {
      setBusy(false);
    }
  });
}

function removeDeposit(id) {
  const pin = (document.getElementById('pinInput').value.trim()) || state.pin;
  if (!confirm('Yakin mau hapus setoran ini dari Google Sheets?')) return;

  const prev = state.data;
  render({ ...prev, deposits: (prev.deposits || []).filter((d) => d.id !== id) });

  return enqueue(async () => {
    try {
      setBusy(true);
      setStatus('Menghapus catatan... 🫧', false);
      const data = await callApi({ action: 'deleteDeposit', pin, id });
      render(data);
    } catch (e) {
      setStatus('Gagal menghapus: ' + e.message, true);
      render(prev);
    } finally {
      setBusy(false);
    }
  });
}

function startPolling() {
  if (state.pollTimer) clearInterval(state.pollTimer);
  state.pollTimer = setInterval(() => {
    if (!state.pin || state.busy || document.hidden) return;
    loadData(true);
  }, 15000);
}

document.addEventListener('DOMContentLoaded', () => {
  const dateEl = document.getElementById('depDate');
  if (dateEl && !dateEl.value) dateEl.value = new Date().toISOString().slice(0, 10);

  const cached = readCache();
  if (cached) render(cached);

  document.getElementById('depositRows')?.addEventListener('click', (e) => {
    const btn = e.target.closest('.btn-del');
    if (btn && btn.dataset.id) removeDeposit(btn.dataset.id);
  });

  startPolling();
});
