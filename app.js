const API_URL = 'https://script.google.com/macros/s/AKfycby1N8L2L8VCHC6UEyiHlyf74kb0W4p_7v8GK-w248mr_vg9QqRxYTvfi32mAqHCpYqo/exec';
const CACHE_KEY = 'tabungan_islami_gsheet_cache_v7';
const SESSION_KEY = 'tabungan_islami_unlocked_v7';

const state = { data: null, queue: Promise.resolve() };

function rp(n) { return 'Rp' + Number(n || 0).toLocaleString('id-ID'); }

function esc(val) {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function setStatus(msg, isError = false) {
  const el = document.getElementById('statusText');
  if (!el) return;
  el.textContent = msg;
  el.className = 'status-pill ' + (isError ? 'is-error' : 'is-ok');
}

function enqueue(fn) {
  const run = state.queue.then(fn, fn);
  state.queue = run.catch(() => {});
  return run;
}

async function callApi(payload) {
  const res = await fetch(API_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(payload)
  });
  const text = await res.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch (_) {
    throw new Error('Respons Apps Script bukan JSON (cek Deploy > Who has access: Anyone).');
  }
  if (!json.ok) throw new Error(json.error || 'Terjadi kesalahan.');
  return json.data;
}

function showUnlockedUI() {
  document.getElementById('lockScreen').style.display = 'none';
  document.getElementById('appContent').style.display = 'block';
}

function lockApp() {
  sessionStorage.removeItem(SESSION_KEY);
  document.getElementById('pinGateInput').value = '';
  document.getElementById('pinGateError').textContent = '';
  document.getElementById('appContent').style.display = 'none';
  document.getElementById('lockScreen').style.display = 'flex';
}

async function unlockApp() {
  const pinEl = document.getElementById('pinGateInput');
  const errEl = document.getElementById('pinGateError');
  const btn = document.getElementById('btnUnlock');
  const pin = pinEl.value.trim();

  if (!pin) {
    errEl.textContent = 'Masukkan PIN dulu ya.';
    return;
  }

  errEl.textContent = '';
  btn.disabled = true;
  btn.textContent = 'Memeriksa PIN...';
  try {
    await callApi({ action: 'verifyPin', pin });
    sessionStorage.setItem(SESSION_KEY, '1');
    showUnlockedUI();
    try {
      const raw = localStorage.getItem(CACHE_KEY);
      if (raw) renderAll(JSON.parse(raw));
    } catch (_) {}
    loadData();
  } catch (e) {
    errEl.textContent = e.message;
  } finally {
    btn.disabled = false;
    btn.textContent = 'Masuk ke Web 🌿';
  }
}

function switchPage(pageKey) {
  document.querySelectorAll('.nav-tab').forEach(btn => btn.classList.toggle('active', btn.dataset.page === pageKey));
  document.querySelectorAll('.page').forEach(pg => pg.classList.toggle('active', pg.id === `page-${pageKey}`));
}

function renderBoxes(containerId, items, emptyText) {
  const el = document.getElementById(containerId);
  if (!el) return;
  if (!items || !items.length) {
    el.innerHTML = `<div class="info-box"><div class="info-note">${esc(emptyText)}</div></div>`;
    return;
  }
  el.innerHTML = items.map(x => `
    <div class="info-box">
      <div class="info-label">${esc(x.label || x.pos || '-')}</div>
      <div class="info-val">${esc(x.value || x.total || '-')}</div>
      ${x.note ? `<div class="info-note">${esc(x.note)}</div>` : ''}
    </div>
  `).join('');
}

function renderExtraTable(containerId, rows, title) {
  const wrap = document.getElementById(containerId);
  if (!wrap) return;
  if (!rows || !rows.length) {
    wrap.innerHTML = '';
    return;
  }
  const bodyHtml = rows.map(row => {
    const filled = row.filter(c => String(c || '').trim() !== '').length;
    const isHdr = filled >= 2 && row.some(c => /skenario|tahap|kategori|opsi|tenor|bunga|simulasi|roadmap|total|cicilan|komponen/i.test(String(c || '')));
    return `<tr class="${isHdr ? 'is-hdr' : ''}">${row.map(c => `<td>${esc(c)}</td>`).join('')}</tr>`;
  }).join('');
  wrap.innerHTML = `
    <div class="card">
      <h2 class="section-title">${esc(title)}</h2>
      <div class="table-wrap"><table class="extra-table"><tbody>${bodyHtml}</tbody></table></div>
    </div>
  `;
}

function renderAll(data) {
  state.data = data;
  try { localStorage.setItem(CACHE_KEY, JSON.stringify(data)); } catch (_) {}

  renderBoxes('dashSummaryGrid', data.dashboard?.summary, 'Belum ada ringkasan di Dashboard & Simulasi.');
  renderBoxes('dashParamsGrid', data.dashboard?.params, 'Belum ada parameter di Dashboard & Simulasi.');
  renderExtraTable('dashExtraWrap', data.dashboard?.extraRows, '📊 Tabel Simulasi & Roadmap (Dashboard)');

  const pctItem = (data.dashboard?.summary || []).find(x => String(x.label).toLowerCase().includes('progress'));
  const pctNum = pctItem ? parseFloat(String(pctItem.value).replace(',', '.').replace(/[^0-9.]/g, '')) || 0 : 0;
  document.getElementById('progressPct').textContent = pctItem ? pctItem.value : '0%';
  document.getElementById('progressFill').style.width = Math.min(100, Math.max(pctNum, 2)) + '%';

  const penyetorOpts = data.master?.penyetor?.length ? data.master.penyetor : ['Lagsya', 'Alisya', 'Barengan / Bonus'];
  const posOpts = data.master?.alokasiPos?.length ? data.master.alokasiPos : ['Celengan Utama (Bebas / Umum)'];
  document.getElementById('depPerson').innerHTML = penyetorOpts.map(p => `<option value="${esc(p)}">${esc(p)}</option>`).join('');
  document.getElementById('depPos').innerHTML = posOpts.map(p => `<option value="${esc(p)}">${esc(p)}</option>`).join('');

  const kpi = data.tracker?.kpi || { total: 0, lagsya: 0, alisya: 0, bareng: 0 };
  document.getElementById('kpiTotal').textContent = rp(kpi.total);
  document.getElementById('kpiLagsya').textContent = rp(kpi.lagsya);
  document.getElementById('kpiAlisya').textContent = rp(kpi.alisya);
  document.getElementById('kpiBareng').textContent = rp(kpi.bareng);

  renderBoxes('posSummaryGrid', data.tracker?.posSummary, 'Belum ada rekap pos.');

  const depList = data.tracker?.deposits || [];
  document.getElementById('depositRows').innerHTML = !depList.length
    ? '<tr><td colspan="8" class="empty-row">Belum ada setoran di Tracker Nabung Bulanan.</td></tr>'
    : depList.map(d => {
        const cls = d.penyetor === 'Lagsya' ? 'lagsya' : (d.penyetor === 'Alisya' ? 'alisya' : 'bareng');
        return `<tr>
          <td>${esc(d.tanggal || '-')}</td><td>${esc(d.periode || '-')}</td>
          <td><span class="pill ${cls}">${esc(d.penyetor)}</span></td><td>${esc(d.pos || '-')}</td>
          <td class="right"><b>${esc(d.nominalDisplay || rp(d.nominal))}</b></td>
          <td class="right">${esc(d.saldoKumulatif || '-')}</td><td>${esc(d.catatan || '-')}</td>
          <td class="right"><button class="btn-del" onclick="removeDeposit(${d.rowIndex})">🗑️</button></td>
        </tr>`;
      }).join('');

  const statusOpts = data.master?.status?.length ? data.master.status : ['Belum', 'Cicil / DP', 'Aman / Lunas', 'Skip / Gak Jadi'];
  const chkList = data.checklist || [];
  document.getElementById('checklistRows').innerHTML = !chkList.length
    ? '<tr><td colspan="8" class="empty-row">Belum ada data checklist di Google Sheet.</td></tr>'
    : chkList.map(item => `<tr>
        <td>${esc(item.no)}</td>
        <td><b>${esc(item.nama)}</b><br><small style="color:#6c827c;">${esc(item.kategori)}</small></td>
        <td>${esc(item.prioritas)}</td>
        <td class="right">${esc(item.budgetHemat)}</td><td class="right">${esc(item.budgetIdeal)}</td>
        <td class="right"><input class="mini-input" type="number" id="real-${item.rowIndex}" value="${item.realisasi}" /></td>
        <td><select class="mini-input" id="stat-${item.rowIndex}">${statusOpts.map(s => `<option value="${esc(s)}" ${s === item.status ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select></td>
        <td class="right"><button class="btn-save-mini" onclick="saveChecklist(${item.rowIndex})">Simpan</button></td>
      </tr>`).join('');

  renderBoxes('rumahOpsiGrid', data.rumah?.opsi, 'Belum ada data opsi rumah.');
  renderBoxes('rumahParamsGrid', data.rumah?.params, 'Belum ada parameter rumah.');

  const nonDp = data.rumah?.nonDp || [];
  document.getElementById('rumahNonDpRows').innerHTML = !nonDp.length
    ? '<tr><td colspan="3" class="empty-row">Belum ada estimasi biaya awal Non-DP.</td></tr>'
    : nonDp.map(x => `<tr><td>${esc(x.label)}</td><td class="right">${esc(x.pct)}</td><td class="right"><b>${esc(x.nominal)}</b></td></tr>`).join('');

  renderBoxes('rumahGabunganGrid', data.rumah?.gabungan, 'Belum ada ringkasan beban gabungan.');
  renderExtraTable('rumahExtraWrap', data.rumah?.extraRows, '🏡 Simulasi Lanjutan Rumah & KPR');

  setStatus(`Tersinkron ke: ${data.spreadsheetTitle} ✨`, false);
}

// Semua fungsi sinkronisasi & simpan di bawah ini TANPA PIN
function loadData() {
  return enqueue(async () => {
    try {
      setStatus('Menyinkronkan data dari Google Sheets... ☁️', false);
      const data = await callApi({ action: 'getAll' });
      renderAll(data);
    } catch (e) {
      setStatus('Gagal: ' + e.message, true);
    }
  });
}

function addDeposit() {
  const tanggal = document.getElementById('depDate').value;
  const penyetor = document.getElementById('depPerson').value;
  const pos = document.getElementById('depPos').value;
  const nominal = Number(document.getElementById('depAmount').value);
  const catatan = document.getElementById('depNote').value.trim();
  if (!(nominal > 0)) return setStatus('Nominal harus lebih dari 0 ya.', true);

  return enqueue(async () => {
    try {
      setStatus('Menyimpan ke Tracker Nabung Bulanan... ✨', false);
      const data = await callApi({ action: 'addDeposit', tanggal, penyetor, pos, nominal, catatan });
      document.getElementById('depAmount').value = '';
      document.getElementById('depNote').value = '';
      renderAll(data);
    } catch (e) {
      setStatus('Gagal menyimpan: ' + e.message, true);
    }
  });
}

function removeDeposit(rowIndex) {
  if (!confirm('Hapus setoran ini dari Tracker Nabung Bulanan?')) return;
  return enqueue(async () => {
    try {
      setStatus('Menghapus baris setoran...', false);
      const data = await callApi({ action: 'deleteDeposit', rowIndex });
      renderAll(data);
    } catch (e) {
      setStatus('Gagal menghapus: ' + e.message, true);
    }
  });
}

function saveChecklist(rowIndex) {
  const realisasi = Number(document.getElementById(`real-${rowIndex}`).value || 0);
  const status = document.getElementById(`stat-${rowIndex}`).value;
  return enqueue(async () => {
    try {
      setStatus('Memperbarui checklist di Google Sheets...', false);
      const data = await callApi({ action: 'updateChecklist', rowIndex, realisasi, status });
      renderAll(data);
    } catch (e) {
      setStatus('Gagal update checklist: ' + e.message, true);
    }
  });
}

document.addEventListener('DOMContentLoaded', () => {
  const dateEl = document.getElementById('depDate');
  if (dateEl) {
    const now = new Date();
    const pad = n => String(n).padStart(2, '0');
    dateEl.value = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  }

  document.getElementById('pinGateInput').addEventListener('keydown', e => {
    if (e.key === 'Enter') unlockApp();
  });

  document.querySelectorAll('.nav-tab').forEach(btn => btn.addEventListener('click', () => switchPage(btn.dataset.page)));

  if (sessionStorage.getItem(SESSION_KEY) === '1') {
    showUnlockedUI();
    try {
      const raw = localStorage.getItem(CACHE_KEY);
      if (raw) renderAll(JSON.parse(raw));
    } catch (_) {}
    loadData();
  }
});
