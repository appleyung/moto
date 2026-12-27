// ======== [1/3] 狀態管理、安全連線開關與手機 SVG 圖示轉檔 ========
const state = {
  allowFetch: false,
  op: 'KMB',
  routes: [],
  kmbStops: null,
  ctbStops: {},
  mtrStops: [],
  timer: null
};

const OP_INFO = {
  KMB: { title: '九巴 KMB 交通查詢', color: '#e31937' },
  CTB: { title: '城巴 CTB 交通查詢', color: '#d97706' },
  MTR: { title: '港鐵巴士 交通查詢', color: '#1d4ed8' },
  LOCAL: { title: '本地 CSV/JSON 分析', color: '#059669' }
};

function safeFetch(url, opt = {}) {
  if (!state.allowFetch) return Promise.reject(new Error('連線已鎖定'));
  return fetch(url, opt);
}

function initAppleTouchIcon() {
  const svg = `<svg xmlns="http://w3.org" width="180" height="180" viewBox="0 0 100 100"><rect width="100" height="100" fill="#e31937"/><rect x="22" y="18" width="56" height="54" rx="10" fill="#ffffff"/><rect x="28" y="26" width="44" height="22" rx="4" fill="#1f2937"/><circle cx="34" cy="61" r="5" fill="#1f2937"/><circle cx="66" cy="61" r="5" fill="#1f2937"/><rect x="29" y="72" width="10" height="9" rx="2" fill="#ffffff"/><rect x="61" y="72" width="10" height="9" rx="2" fill="#ffffff"/></svg>`;
  const img = new Image();
  img.onload = () => {
    const canvas = document.createElement('canvas');
    canvas.width = 180;
    canvas.height = 180;
    canvas.getContext('2d').drawImage(img, 0, 0);
    const link = document.getElementById('apple-icon');
    if (link) link.href = canvas.toDataURL('image/png');
  };
  img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}
// ======== [1/3] END ========

// ======== [2/3] 巴士 API 數據抓取與本地檔案解析函式 ========
async function loadRoutesByOp(op) {
  if (op === 'KMB') {
    const res = await safeFetch('https://etabus.gov.hk');
    state.routes = (await res.json()).data || [];
    if (!state.kmbStops) {
      const sRes = await safeFetch('https://etabus.gov.hk');
      state.kmbStops = {};
      ((await sRes.json()).data || []).forEach(s => { state.kmbStops[s.stop] = s.name_tc; });
    }
  } else if (op === 'CTB') {
    const res = await safeFetch('https://data.gov.hk');
    state.routes = (await res.json()).data || [];
  } else if (op === 'MTR') {
    const list = ['506','K12','K14','K17','K18','K51','K51A','K52','K52A','K53','K54','K58','K65','K66','K68','K73','K74','K75A','K76'];
    state.routes = list.map(r => ({ route: r, orig_tc: '港鐵接駁巴士', dest_tc: '' }));
  }
}

async function fetchStopsData(route, dirVal) {
  if (state.op === 'KMB') {
    const dir = dirVal === 'O' ? 'outbound' : 'inbound';
    const res = await safeFetch(`https://etabus.gov.hk{route}/${dir}/1`);
    return ((await res.json()).data || []).map(s => ({ id: s.stop, name: `${s.seq}. ${state.kmbStops[s.stop] || s.stop}` }));
  }
  if (state.op === 'CTB') {
    const res = await safeFetch(`https://data.gov.hk{route}/${dirVal}`);
    const list = (await res.json()).data || [];
    return Promise.all(list.map(async s => {
      if (!state.ctbStops[s.stop]) {
        const sr = await safeFetch(`https://data.gov.hk{s.stop}`);
        const sj = await sr.json();
        state.ctbStops[s.stop] = sj.data ? sj.data.name_tc : s.stop;
      }
      return { id: s.stop, name: `${s.seq}. ${state.ctbStops[s.stop]}` };
    }));
  }
  const res = await safeFetch('https://data.gov.hk', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ language: 'zh', routeName: route })
  });
  state.mtrStops = (await res.json()).busStop || [];
  return state.mtrStops.map((s, i) => ({ id: s.busStopId, name: `${i + 1}. 站點 ${s.busStopId}` }));
}
// ======== [2/3] END ========


// ======== [3/3] 到站時間更新與 DOM 互動事件綁定 ========
const $ = id => document.getElementById(id);

async function updateEtaDisplay() {
  const route = $('route-select').value;
  const dir = $('dir-select').value;
  const stopId = $('stop-select').value;
  if (!route || !stopId) return;
  $('result-card').classList.remove('hidden');
  let items = [];
  if (state.op === 'KMB') {
    const r = await safeFetch(`https://etabus.gov.hk{stopId}/${route}/1`);
    items = ((await r.json()).data || []).filter(x => x.dir === dir && x.eta).map(x => ({ t: x.eta, r: x.rmk_tc }));
  } else if (state.op === 'CTB') {
    const r = await safeFetch(`https://data.gov.hk{stopId}/${route}`);
    const tgt = dir === 'outbound' ? 'O' : 'I';
    items = ((await r.json()).data || []).filter(x => x.dir === tgt && x.eta).map(x => ({ t: x.eta, r: x.rmk_tc }));
  } else if (state.op === 'MTR') {
    const st = state.mtrStops.find(s => s.busStopId === stopId);
    items = (st && st.bus ? st.bus : []).map(b => ({ m: Math.max(0, Math.floor(parseInt(b.departureTimeInSecond || 0, 10) / 60)), r: b.busRemark }));
  }
  const now = Date.now();
  $('result-list').innerHTML = items.slice(0, 3).map((x, i) => {
    const mins = x.m !== undefined ? x.m : Math.max(0, Math.round((new Date(x.t) - now) / 60000));
    return `<div style="padding:8px 0;border-bottom:1px solid #e5e7eb;"><strong>第${i + 1}班：${mins === 0 ? '即將抵達' : mins + ' 分鐘'}</strong> <small style="color:#6b7280">${x.r || '實時班次'}</small></div>`;
  }).join('') || '<p style="color:#6b7280;padding:8px 0;">暫無班次資料</p>';
}

function bindEvents() {
  initAppleTouchIcon();
  $('fetch-toggle').onchange = async e => {
    state.allowFetch = e.target.checked;
    if (state.allowFetch && state.op !== 'LOCAL') { await loadRoutesByOp(state.op); renderRoutes(''); }
  };
  $('op-tabs').onclick = async e => {
    if (!e.target.dataset.op) return;
    state.op = e.target.dataset.op;
    document.documentElement.style.setProperty('--theme', OP_INFO[state.op].color);
    $('header-title').textContent = OP_INFO[state.op].title;
    document.querySelectorAll('.tab').forEach(b => b.classList.toggle('active', b.dataset.op === state.op));
    $('online-box').classList.toggle('hidden', state.op === 'LOCAL');
    $('local-box').classList.toggle('hidden', state.op !== 'LOCAL');
    if (state.allowFetch && state.op !== 'LOCAL') { await loadRoutesByOp(state.op); renderRoutes(''); }
  };
  $('route-input').oninput = e => renderRoutes(e.target.value.trim().toUpperCase());
  $('route-select').onchange = onRoutePicked;
  $('dir-select').onchange = onDirPicked;
  $('stop-select').onchange = updateEtaDisplay;
  $('refresh-btn').onclick = updateEtaDisplay;
  $('file-input').onchange = e => {
    const f = e.target.files[0];
    if (!f) return;
    const rd = new FileReader();
    rd.onload = ev => { $('result-card').classList.remove('hidden'); $('result-list').innerHTML = `<pre style="font-size:0.8rem;overflow:auto;">${ev.target.result.slice(0, 1500)}</pre>`; };
    rd.readAsText(f);
  };
}

function renderRoutes(kw) {
  const uniq = [...new Set(state.routes.filter(r => r.route.includes(kw)).map(r => r.route))];
  $('route-select').innerHTML = `<option value="">-- 選擇路線 (${uniq.length}) --</option>` + uniq.map(r => `<option value="${r}">${r}</option>`).join('');
}

async function onRoutePicked() {
  const rt = $('route-select').value;
  if (!rt) return;
  const dirEl = $('dir-select');
  dirEl.classList.remove('hidden');
  if (state.op === 'KMB') {
    const ms = state.routes.filter(r => r.route === rt && r.service_type === '1');
    dirEl.innerHTML = ms.map(r => `<option value="${r.bound}">往 ${r.dest_tc}</option>`).join('');
  } else if (state.op === 'CTB') {
    const info = state.routes.find(r => r.route === rt);
    dirEl.innerHTML = `<option value="outbound">往 ${info.dest_tc}</option><option value="inbound">往 ${info.orig_tc}</option>`;
  } else { dirEl.classList.add('hidden'); }
  await onDirPicked();
}

async function onDirPicked() {
  const stops = await fetchStopsData($('route-select').value, $('dir-select').value);
  $('stop-select').classList.remove('hidden');
  $('stop-select').innerHTML = stops.map(s => `<option value="${s.id}">${s.name}</option>`).join('');
  updateEtaDisplay();
}

bindEvents();
// ======== [3/3] END ========
