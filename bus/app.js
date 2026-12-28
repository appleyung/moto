// ======== [1/4] 全域狀態、防空回應 JSON 抓取與 SVG 圖示 ========
const state = {
  allowFetch: true,
  op: 'KMB',
  routes: [],
  kmbStopsList: [],
  kmbStopsMap: {},
  ctbStops: {},
  mtrStops: [],
  nearStops: []
};

const KMB_HOST = 'data.etabus' + '.gov.hk';
const RT_HOST = 'rt.data' + '.gov.hk';
const API = {
  KMB: 'https://' + KMB_HOST + '/v1/transport/kmb',
  CTB: 'https://' + RT_HOST + '/v2/transport/citybus',
  MTR: 'https://' + RT_HOST + '/v1/transport/mtr/bus/getSchedule'
};

const OP_INFO = {
  KMB: { title: '九巴 KMB 交通查詢', color: '#e31937' },
  NEARBY: { title: '附近巴士站雷達 (KMB)', color: '#059669' },
  CTB: { title: '城巴 CTB 交通查詢', color: '#d97706' },
  MTR: { title: '港鐵巴士 交通查詢', color: '#1d4ed8' }
};

async function safeFetch(url, opt = {}, retries = 3) {
  if (!state.allowFetch) throw new Error('已關閉連線');
  for (let i = 0; i <= retries; i++) {
    try {
      const res = await fetch(url, opt);
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const text = await res.text();
      if (!text || text.trim() === '') throw new Error('伺服器回傳空白內容');
      return { json: async () => JSON.parse(text) };
    } catch (err) {
      if (i === retries) throw err;
      await new Promise(r => setTimeout(r, 500));
    }
  }
}

function initAppleIcon() {
  const svg = `<svg xmlns="http://w3.org" width="180" height="180" viewBox="0 0 100 100"><rect width="100" height="100" fill="#e31937"/><rect x="22" y="18" width="56" height="54" rx="10" fill="#fff"/><rect x="28" y="26" width="44" height="22" rx="4" fill="#1f2937"/><circle cx="34" cy="61" r="5" fill="#1f2937"/><circle cx="66" cy="61" r="5" fill="#1f2937"/></svg>`;
  const img = new Image();
  img.onload = () => {
    const c = document.createElement('canvas');
    c.width = 180; c.height = 180;
    c.getContext('2d').drawImage(img, 0, 0);
    const link = document.getElementById('apple-icon');
    if (link) link.href = c.toDataURL('image/png');
  };
  img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}
// ======== [1/4] END ========

// ======== [2/4] 巴士公司路線與車站 API 讀取函式 ========
async function ensureKmbStops() {
  if (state.kmbStopsList.length > 0) return;
  const res = await safeFetch(`${API.KMB}/stop`);
  state.kmbStopsList = (await res.json()).data || [];
  state.kmbStopsList.forEach(s => { state.kmbStopsMap[s.stop] = s.name_tc; });
}

async function loadRoutes(op) {
  document.getElementById('route-select').innerHTML = '<option value="">正在下載政府數據...</option>';
  if (op === 'KMB' || op === 'NEARBY') {
    const res = await safeFetch(`${API.KMB}/route/`);
    state.routes = (await res.json()).data || [];
    await ensureKmbStops();
  } else if (op === 'CTB') {
    const res = await safeFetch(`${API.CTB}/route/ctb`);
    state.routes = (await res.json()).data || [];
  } else if (op === 'MTR') {
    const list = ['506','K12','K14','K17','K18','K51','K51A','K52','K52A','K53','K54','K58','K65','K66','K68','K73','K74','K75A','K76'];
    state.routes = list.map(r => ({ route: r, orig_tc: '港鐵巴士', dest_tc: '' }));
  }
}

async function fetchStops(route, dirVal) {
  if (state.op === 'KMB') {
    const dir = dirVal === 'O' ? 'outbound' : 'inbound';
    const res = await safeFetch(`${API.KMB}/route-stop/${route}/${dir}/1`);
    return ((await res.json()).data || []).map(s => ({ id: s.stop, name: `${s.seq}. ${state.kmbStopsMap[s.stop] || s.stop}` }));
  }
  if (state.op === 'CTB') {
    const res = await safeFetch(`${API.CTB}/route-stop/ctb/${route}/${dirVal}`);
    const list = (await res.json()).data || [];
    return Promise.all(list.map(async s => {
      if (!state.ctbStops[s.stop]) {
        const sr = await safeFetch(`${API.CTB}/stop/${s.stop}`);
        const sj = await sr.json();
        state.ctbStops[s.stop] = sj.data ? sj.data.name_tc : s.stop;
      }
      return { id: s.stop, name: `${s.seq}. ${state.ctbStops[s.stop]}` };
    }));
  }
  const res = await safeFetch(API.MTR, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ language: 'zh', routeName: route })
  });
  state.mtrStops = (await res.json()).busStop || [];
  return state.mtrStops.map((s, i) => ({ id: s.busStopId, name: `${i + 1}. 站點 ${s.busStopId}` }));
}
// ======== [2/4] END ========

// ======== [3/4] 附近巴士站 SVG 雷達圖與 GPS 方位計算 ========
function calcDist(lat1, lon1, lat2, lon2) {
  const rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad;
  const dLon = (lon2 - lon1) * rad;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) ** 2;
  return 6371000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function renderRadarSvg(lat, lng, stops) {
  const svg = document.getElementById('radar-svg');
  let html = `<circle cx="0" cy="0" r="55" fill="none" stroke="#cbd5e1" stroke-dasharray="4"/>`;
  html += `<circle cx="0" cy="0" r="110" fill="none" stroke="#cbd5e1"/>`;
  html += `<text x="0" y="-102" font-size="10" text-anchor="middle" fill="#64748b">北 N</text>`;
  html += `<circle cx="0" cy="0" r="6" fill="#2563eb"/>`;
  stops.forEach((s, idx) => {
    const dy = (parseFloat(s.lat) - lat) * 111000;
    const dx = (parseFloat(s.long) - lng) * 111000 * Math.cos(lat * Math.PI / 180);
    const x = Math.max(-105, Math.min(105, (dx / 350) * 110));
    const y = Math.max(-105, Math.min(105, -(dy / 350) * 110));
    html += `<g style="cursor:pointer" onclick="pickRadarStop(${idx})"><circle cx="${x}" cy="${y}" r="8" fill="#e31937"/><text x="${x}" y="${y + 3}" font-size="9" text-anchor="middle" fill="#fff">${idx + 1}</text></g>`;
  });
  svg.innerHTML = html;
}

window.pickRadarStop = idx => {
  const s = state.nearStops[idx];
  if (!s) return;
  document.getElementById('nearby-stop-select').value = s.stop;
  document.getElementById('apple-map-link').href = `https://apple.com{s.lat},${s.long}&dirflg=w`;
  loadStopAllEta(s.stop, `${idx + 1}. ${s.name_tc}`);
};

async function findNearbyStops(lat, lng) {
  await ensureKmbStops();
  state.nearStops = state.kmbStopsList
    .map(s => ({ ...s, dist: Math.round(calcDist(lat, lng, parseFloat(s.lat), parseFloat(s.long))) }))
    .filter(s => s.dist <= 350)
    .sort((a, b) => a.dist - b.dist);
  renderRadarSvg(lat, lng, state.nearStops);
  const sel = document.getElementById('nearby-stop-select');
  sel.classList.remove('hidden');
  if (state.nearStops.length === 0) {
    sel.innerHTML = '<option value="">350米內無九巴站</option>';
    return;
  }
  sel.innerHTML = state.nearStops.map((s, i) => `<option value="${s.stop}">${i + 1}. ${s.name_tc} (${s.dist}米)</option>`).join('');
  window.pickRadarStop(0);
}
// ======== [3/4] END ========


// ======== [4/4] 實時到站渲染與事件初始化 ========
const $ = id => document.getElementById(id);

async function loadStopAllEta(stopId, stopTitle) {
  $('result-card').classList.remove('hidden');
  $('result-title').textContent = `${stopTitle} - 經過路線`;
  const res = await safeFetch(`${API.KMB}/stop-eta/${stopId}`);
  const list = ((await res.json()).data || []).filter(x => x.eta);
  const now = Date.now();
  $('result-list').innerHTML = list.slice(0, 12).map(x => {
    const mins = Math.max(0, Math.round((new Date(x.eta) - now) / 60000));
    return `<div style="padding:8px 0;border-bottom:1px solid #e5e7eb;display:flex;justify-content:space-between;"><span><strong>${x.route}</strong> 往 ${x.dest_tc}</span><strong style="color:#e31937;">${mins === 0 ? '即將抵達' : mins + ' 分鐘'}</strong></div>`;
  }).join('') || '<p style="color:#6b7280;padding:8px 0;">此站暫無即將到站班次</p>';
}

async function updateRouteEta() {
  const rt = $('route-select').value, dir = $('dir-select').value, stopId = $('stop-select').value;
  if (!rt || !stopId) return;
  $('result-card').classList.remove('hidden');
  $('result-title').textContent = `${rt} 實時到站`;
  let items = [];
  if (state.op === 'KMB') {
    const r = await safeFetch(`${API.KMB}/eta/${stopId}/${rt}/1`);
    items = ((await r.json()).data || []).filter(x => x.dir === dir && x.eta).map(x => ({ t: x.eta, r: x.rmk_tc }));
  } else if (state.op === 'CTB') {
    const r = await safeFetch(`${API.CTB}/eta/ctb/${stopId}/${rt}`);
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

function renderRoutes(kw) {
  const uniq = [...new Set(state.routes.filter(r => r.route.includes(kw)).map(r => r.route))];
  $('route-select').innerHTML = `<option value="">-- 選擇路線 (${uniq.length}) --</option>` + uniq.map(r => `<option value="${r}">${r}</option>`).join('');
}

async function boot() {
  initAppleIcon();
  $('fetch-toggle').onchange = async e => { state.allowFetch = e.target.checked; if (state.allowFetch) { await loadRoutes(state.op); renderRoutes(''); } };
  $('op-tabs').onclick = async e => {
    if (!e.target.dataset.op) return;
    state.op = e.target.dataset.op;
    document.documentElement.style.setProperty('--theme', OP_INFO[state.op].color);
    $('header-title').textContent = OP_INFO[state.op].title;
    document.querySelectorAll('.tab').forEach(b => b.classList.toggle('active', b.dataset.op === state.op));
    $('search-box').classList.toggle('hidden', state.op === 'NEARBY');
    $('nearby-box').classList.toggle('hidden', state.op !== 'NEARBY');
    $('result-card').classList.add('hidden');
    if (state.op === 'NEARBY') $('locate-btn').click();
    else if (state.allowFetch) { await loadRoutes(state.op); renderRoutes(''); }
  };
  $('locate-btn').onclick = () => {
    $('geo-status').textContent = '正在取得 GPS 位置...';
    navigator.geolocation.getCurrentPosition(
      p => { $('geo-status').textContent = '已定位！藍點為你，紅點為附近巴士站'; findNearbyStops(p.coords.latitude, p.coords.longitude); },
      () => { $('geo-status').textContent = '未授權 GPS，已顯示太古城中心預設位置'; findNearbyStops(22.2862, 114.2175); }
    );
  };
  $('nearby-stop-select').onchange = e => window.pickRadarStop(e.target.selectedIndex);
  $('route-input').oninput = e => renderRoutes(e.target.value.trim().toUpperCase());
  $('route-select').onchange = async () => {
    const rt = $('route-select').value;
    if (!rt) return;
    const dirEl = $('dir-select');
    dirEl.classList.remove('hidden');
    if (state.op === 'KMB') dirEl.innerHTML = state.routes.filter(r => r.route === rt && r.service_type === '1').map(r => `<option value="${r.bound}">往 ${r.dest_tc}</option>`).join('');
    else if (state.op === 'CTB') { const i = state.routes.find(r => r.route === rt); dirEl.innerHTML = `<option value="outbound">往 ${i.dest_tc}</option><option value="inbound">往 ${i.orig_tc}</option>`; }
    else dirEl.classList.add('hidden');
    const stops = await fetchStops(rt, dirEl.value);
    $('stop-select').classList.remove('hidden');
    $('stop-select').innerHTML = stops.map(s => `<option value="${s.id}">${s.name}</option>`).join('');
    updateRouteEta();
  };
  $('dir-select').onchange = async () => {
    const stops = await fetchStops($('route-select').value, $('dir-select').value);
    $('stop-select').innerHTML = stops.map(s => `<option value="${s.id}">${s.name}</option>`).join('');
    updateRouteEta();
  };
  $('stop-select').onchange = updateRouteEta;
  $('refresh-btn').onclick = () => state.op === 'NEARBY' ? window.pickRadarStop($('nearby-stop-select').selectedIndex) : updateRouteEta();
  try {
    await loadRoutes('KMB');
    renderRoutes('');
  } catch (err) {
    $('route-select').innerHTML = `<option value="">失敗: ${err.message}</option>`;
    $('result-card').classList.remove('hidden');
    $('result-title').textContent = '連線診斷資訊';
    $('result-list').innerHTML = `<p style="font-size:0.85rem;word-break:break-all;">目標網址：${API.KMB}/route/<br>錯誤訊息：${err.message}</p>`;
  }
}

boot();
// ======== [4/4] END ========
