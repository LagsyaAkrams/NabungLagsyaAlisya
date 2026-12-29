const API_URL = 'https://script.google.com/macros/s/AKfycbxjYG0u5cCXmF2r6gtBcePL__0W20ZNYhWrC2NMDIevKTINNQMO4DMY22Lkvw9RV9xj/exec';
const CACHE_KEY = 'tabungan_islami_gsheet_cache_v4';

const state = {
  pin: '',
  data: null,
  queue: Promise.resolve()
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
  const json = await res.json();
  if (!json.ok) throw new Error(json.error || 'Terjadi kesalahan.');
  return json.data;
}

function switchPage(pageKey) {
  document.querySelectorAll('.nav-tab').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.page === pageKey);
  });
  document.querySelectorAll('.page').forEach(pg => {
    pg.classList.toggle('active', pg.id === `page-${pageKey}`);
  });
}

function renderAll(data) {
  state.data = data;
  try { localStorage.setItem(CACHE_KEY, JSON.stringify(data)); } catch (_) {}

  document.getElementById('dashSummaryGrid').innerHTML = (data.dashboard?.summary || []).map(x => `
    <div class="info-box"><div class="info-label">${x.label}</div><div class="info-val">${x.value}</div></div>
  `).join('');

  document.getElementById('dashParamsGrid').innerHTML = (data.dashboard?.params || []).map(x => `
    <div class="info-box"><div class="info-label">${x.label}</div><div class="info-val">${x.value}</div></div>
  `).join('');

  const pctItem = (data.dashboard?.summary || []).find(x => x.label.toLowerCase().includes('progress'));
  const pctNum = pctItem ? parseFloat(String(pctItem.value).replace(',', '.').replace(/[^0-9.]/g, '')) || 0 : 0;
  document.getElementById('progressPct').textContent = pctItem ? pctItem.value : '0%';
  document.getElementById('progressFill').style.width = Math.min(100, Math.max(pctNum, 2)) + '%';

  if (data.master?.penyetor?.length) {
    document.getElementById('depPerson').innerHTML = data.master.penyetor.map(p => `<option value="${p}">${p}</option>`).join('');
  }
  if (data.master?.alokasiPos?.length) {
    document.getElementById('depPos').innerHTML = data.master.alokasiPos.map(p => `<option value="${p}">${p}</option>`).join('');
  }

  const kpi = data.tracker?.kpi || { total: 0, lagsya: 0, alisya: 0, bareng: 0 };
  document.getElementById('kpiTotal').textContent = rp(kpi.total);
  document.getElementById('kpiLagsya').textContent = rp(kpi.lagsya);
  document.getElementById('kpiAlisya').textContent = rp(kpi.alisya);
  document.getElementById('kpiBareng').textContent = rp(kpi.bareng);

  document.getElementById('posSummaryGrid').innerHTML = (data.tracker?.posSummary || []).map(p => `
    <div class="info-box"><div class="info-label">${p.pos}</div><div class="info-val">${p.total}</div></div>
  `).join('');

  const depList = data.tracker?.deposits || [];
  const depBody = document.getElementById('depositRows');
  if (!depList.length) {
    depBody.innerHTML = '<tr><td colspan="8" class="empty-row">Belum ada setoran di Tracker Nabung Bulanan.</td></tr>';
  } else {
    depBody.innerHTML = depList.map(d => {
      const cls = d.penyetor === 'Lagsya' ? 'lagsya' : (d.penyetor === 'Alisya' ? 'alisya' : 'bareng');
      return `
        <tr>
          <td>${d.tanggal || '-'}</td>
          <td>${d.periode || '-'}</td>
          <td><span class="pill ${cls}">${d.penyetor}</span></td>
          <td>${d.pos || '-'}</td>
          <td class="right"><b>${d.nominalDisplay || rp(d.nominal)}</b></td>
          <td class="right">${d.saldoKumulatif || '-'}</td>
          <td>${d.catatan || '-'}</td>
          <td class="right"><button class="btn-del" onclick="removeDeposit(${d.rowIndex})">🗑️</button></td>
        </tr>
      `;
    }).join('');
  }

  const statusOpts = data.master?.status || ['Belum', 'Cicil / DP', 'Aman / Lunas', 'Skip / Gak Jadi'];
  document.getElementById('checklistRows').innerHTML = (data.checklist || []).map(item => `
    <tr>
      <td>${item.no}</td>
      <td><b>${item.nama}</b><br><small style="color:#6c827c;">${item.kategori}</small></td>
      <td>${item.prioritas}</td>
      <td class="right">${item.budgetHemat}</td>
      <td class="right">${item.budgetIdeal}</td>
      <td class="right"><input class="mini-input" type="number" id="real-${item.rowIndex}" value="${item.realisasi}" /></td>
      <td>
        <select class="mini-input" id="stat-${item.rowIndex}">
          ${statusOpts.map(s => `<option value="${s}" ${s === item.status ? 'selected' : ''}>${s}</option>`).join('')}
        </select>
      </td>
      <td class="right"><button class="btn-save-mini" onclick="saveChecklist(${item.rowIndex})">Simpan</button></td>
    </tr>
  `).join('');

  document.getElementById('rumahOpsiGrid').innerHTML = (data.rumah?.opsi || []).map(x => `
    <div class="info-box"><div class="info-label">${x.label}</div><div class="info-val">${x.value}</div><div class="info-note">${x.note || ''}</div></div>
  `).join('');

  document.getElementById('rumahParamsGrid').innerHTML = (data.rumah?.params || []).map(x => `
    <div class="info-box"><div class="info-label">${x.label}</div><div class="info-val">${x.value}</div></div>
  `).join('');

  document.getElementById('rumahNonDpRows').innerHTML = (data.rumah?.nonDp || []).map(x => `
    <tr><td>${x.label}</td><td class="right">${x.pct}</td><td class="right"><b>${x.nominal}</b></td></tr>
  `).join('');

  document.getElementById('rumahGabunganGrid').innerHTML = (data.rumah?.gabungan || []).map(x => `
    <div class="info-box"><div class="info-label">${x.label}</div><div class="info-val">${x.value}</div><div class="info-note">${x.note || ''}</div></div>
  `).join('');

  setStatus(`Tersinkron ke: ${data.spreadsheetTitle} ✨`, false);
}

function loadData() {
  const pin = document.getElementById('pinInput').value.trim() || state.pin;
  state.pin = pin;
  return enqueue(async () => {
    try {
      setStatus('Memuat data dari Google Sheets... ☁️', false);
      const data = await callApi({ action: 'getAll', pin });
      renderAll(data);
    } catch (e) {
      setStatus('Gagal: ' + e.message, true);
    }
  });
}

function addDeposit() {
  const pin = document.getElementById('pinInput').value.trim() || state.pin;
  const tanggal = document.getElementById('depDate').value;
  const penyetor = document.getElementById('depPerson').value;
  const pos = document.getElementById('depPos').value;
  const nominal = Number(document.getElementById('depAmount').value);
  const catatan = document.getElementById('depNote').value.trim();

  if (!(nominal > 0)) {
    setStatus('Nominal harus lebih dari 0 ya.', true);
    return;
  }

  return enqueue(async () => {
    try {
      setStatus('Menyimpan ke Tracker Nabung Bulanan... ✨', false);
      const data = await callApi({ action: 'addDeposit', pin, tanggal, penyetor, pos, nominal, catatan });
      document.getElementById('depAmount').value = '';
      document.getElementById('depNote').value = '';
      renderAll(data);
    } catch (e) {
      setStatus('Gagal menyimpan: ' + e.message, true);
    }
  });
}

function removeDeposit(rowIndex) {
  const pin = document.getElementById('pinInput').value.trim() || state.pin;
  if (!confirm('Hapus setoran ini dari Tracker Nabung Bulanan?')) return;
  return enqueue(async () => {
    try {
      setStatus('Menghapus baris setoran...', false);
      const data = await callApi({ action: 'deleteDeposit', pin, rowIndex });
      renderAll(data);
    } catch (e) {
      setStatus('Gagal menghapus: ' + e.message, true);
    }
  });
}

function saveChecklist(rowIndex) {
  const pin = document.getElementById('pinInput').value.trim() || state.pin;
  const realisasi = Number(document.getElementById(`real-${rowIndex}`).value || 0);
  const status = document.getElementById(`stat-${rowIndex}`).value;

  return enqueue(async () => {
    try {
      setStatus('Memperbarui checklist di Google Sheets...', false);
      const data = await callApi({ action: 'updateChecklist', pin, rowIndex, realisasi, status });
      renderAll(data);
    } catch (e) {
      setStatus('Gagal update checklist: ' + e.message, true);
    }
  });
}

document.addEventListener('DOMContentLoaded', () => {
  const dateEl = document.getElementById('depDate');
  if (dateEl) dateEl.value = new Date().toISOString().slice(0, 10);

  document.querySelectorAll('.nav-tab').forEach(btn => {
    btn.addEventListener('click', () => switchPage(btn.dataset.page));
  });

  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (raw) renderAll(JSON.parse(raw));
  } catch (_) {}
});
