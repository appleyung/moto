// ======== [1/4] 全域狀態、防 504 超時抓取與本地快取機制 ========
const state = {
  op: 'KMB',
  typed: '',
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
  CTB: { title: '城巴 CTB 交通查詢', color: '#d97706' },
  MTR: { title: '港鐵巴士 交通查詢', color: '#1d4ed8' }
};

async function safeFetch(url, opt = {}, retries = 2) {
  for (let i = 0; i <= retries; i++) {
    const ctrl = new AbortController();
    const tid = setTimeout(() => ctrl.abort(), 5000);
    try {
      const res = await fetch(url, { ...opt, signal: ctrl.signal });
      clearTimeout(tid);
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const text = await res.text();
      if (!text || text.trim() === '') throw new Error('空白回應');
      return { json: async () => JSON.parse(text) };
    } catch (err) {
      clearTimeout(tid);
      if (i === retries) throw err;
      await new Promise(r => setTimeout(r, 400));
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


// ======== [2/4] 巴士路線載入（含 504 容錯快取）與智能鍵盤 ========
async function ensureKmbStops() {
  if (state.kmbStopsList.length > 0) return;
  try {
    const res = await safeFetch(`${API.KMB}/stop`);
    state.kmbStopsList = (await res.json()).data || [];
    localStorage.setItem('cache_kmb_stops', JSON.stringify(state.kmbStopsList));
  } catch (e) {
    const saved = localStorage.getItem('cache_kmb_stops');
    state.kmbStopsList = saved ? JSON.parse(saved) : [
      { stop: 'ST01', name_tc: '沙田市中心總站 (伺服器504離線備援)', lat: '22.3822', long: '114.1884' }
    ];
  }
  state.kmbStopsList.forEach(s => { state.kmbStopsMap[s.stop] = s.name_tc; });
}

async function loadRoutes(op) {
  if (op === 'KMB') {
    try {
      const res = await safeFetch(`${API.KMB}/route/`);
      state.routes = (await res.json()).data || [];
      localStorage.setItem('cache_kmb_routes', JSON.stringify(state.routes));
    } catch (e) {
      const saved = localStorage.getItem('cache_kmb_routes');
      state.routes = saved ? JSON.parse(saved) : ['1A','40X','49X','72','80','81','81C','85','86','88','89','170','182','281A','284','299X','968'].map(r => ({ route: r, bound: 'O', service_type: '1', dest_tc: '九巴504超時備援' }));
    }
    await ensureKmbStops();
  } else if (op === 'CTB') {
    const res = await safeFetch(`${API.CTB}/route/ctb`);
    state.routes = (await res.json()).data || [];
  } else if (op === 'MTR') {
    const list = ['506','K12','K14','K17','K18','K51','K51A','K52','K52A','K53','K54','K58','K65','K66','K68','K73','K74','K75A','K76'];
    state.routes = list.map(r => ({ route: r, orig_tc: '港鐵巴士', dest_tc: '' }));
  }
}

function getAllowedNextChars() {
  const prefix = state.typed;
  const allowed = new Set();
  state.routes.forEach(r => {
    if (r.route.startsWith(prefix) && r.route.length > prefix.length) allowed.add(r.route[prefix.length]);
  });
  return allowed;
}

function renderKeypad() {
  const allowed = getAllowedNextChars();
  const nums = ['1','2','3','4','5','6','7','8','9','0'];
  const alphas = ['A','B','C','D','E','F','H','K','M','N','P','R','S','T','W','X'];
  document.getElementById('num-pad').innerHTML = nums.map(k => `<button class="key-btn" ${allowed.has(k) ? '' : 'disabled'} onclick="pressKey('${k}')">${k}</button>`).join('');
  document.getElementById('alpha-pad').innerHTML = alphas.map(k => `<button class="key-btn" ${allowed.has(k) ? '' : 'disabled'} onclick="pressKey('${k}')">${k}</button>`).join('');
  const disp = document.getElementById('typed-route');
  disp.textContent = state.typed || '輸入路線號碼';
  disp.style.color = state.typed ? '#1f2937' : '#9ca3af';
}
// ======== [2/4] END ========



// ======== [3/4] 附近巴士站定位、SVG 迷你雷達與全站到站時間 ========
function calcDist(lat1, lon1, lat2, lon2) {
  const rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad, dLon = (lon2 - lon1) * rad;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) ** 2;
  return 6371000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function renderRadar(lat, lng, stops) {
  let html = `<circle cx="0" cy="0" r="108" fill="none" stroke="#cbd5e1" stroke-width="3"/><circle cx="0" cy="0" r="54" fill="none" stroke="#cbd5e1" stroke-dasharray="6"/><circle cx="0" cy="0" r="10" fill="#2563eb"/>`;
  stops.forEach((s, i) => {
    const dy = (parseFloat(s.lat) - lat) * 111000;
    const dx = (parseFloat(s.long) - lng) * 111000 * Math.cos(lat * Math.PI / 180);
    const x = Math.max(-100, Math.min(100, (dx / 350) * 108));
    const y = Math.max(-100, Math.min(100, -(dy / 350) * 108));
    html += `<circle cx="${x}" cy="${y}" r="12" fill="#e31937" onclick="pickNearbyStop(${i})"/>`;
  });
  document.getElementById('radar-svg').innerHTML = html;
}

window.pickNearbyStop = async idx => {
  const s = state.nearStops[idx];
  if (!s) return;
  document.getElementById('nearby-stop-select').value = s.stop;
  const mapHost = 'maps.apple' + '.com';
  document.getElementById('apple-map-link').href = `https://${mapHost}/?daddr=${s.lat},${s.long}&dirflg=w`;
  const res = await safeFetch(`${API.KMB}/stop-eta/${s.stop}`);
  const list = ((await res.json()).data || []).filter(x => x.eta);
  const now = Date.now();
  document.getElementById('nearby-eta-list').innerHTML = list.slice(0, 10).map(x => {
    const mins = Math.max(0, Math.round((new Date(x.eta) - now) / 60000));
    return `<div style="padding:7px 0;border-bottom:1px solid #f3f4f6;display:flex;justify-content:space-between;font-size:0.9rem;"><span><strong>${x.route}</strong> 往 ${x.dest_tc}</span><strong style="color:#e31937;">${mins === 0 ? '即將抵達' : mins + ' 分鐘'}</strong></div>`;
  }).join('') || '<p style="color:#6b7280;font-size:0.85rem;padding:6px 0;">此站暫無即將到站班次</p>';
};

async function updateNearby(lat, lng) {
  await ensureKmbStops();
  state.nearStops = state.kmbStopsList
    .map(s => ({ ...s, dist: Math.round(calcDist(lat, lng, parseFloat(s.lat), parseFloat(s.long))) }))
    .filter(s => s.dist <= 350).sort((a, b) => a.dist - b.dist);
  renderRadar(lat, lng, state.nearStops);
  const sel = document.getElementById('nearby-stop-select');
  sel.innerHTML = state.nearStops.map((s, i) => `<option value="${s.stop}">${i + 1}. ${s.name_tc} (${s.dist}米)</option>`).join('') || '<option>350米內無九巴站</option>';
  if (state.nearStops.length > 0) window.pickNearbyStop(0);
}
// ======== [3/4] END ========


// ======== [4/4] 鍵盤互動、路線班次查詢與自動啟動 ========
const $ = id => document.getElementById(id);

window.pressKey = async ch => {
  state.typed += ch;
  renderKeypad();
  const exact = state.routes.some(r => r.route === state.typed);
  if (exact) await selectRoute(state.typed);
  else { $('dir-select').classList.add('hidden'); $('stop-select').classList.add('hidden'); $('route-eta-box').classList.add('hidden'); }
};

async function selectRoute(rt) {
  const dirEl = $('dir-select');
  dirEl.classList.remove('hidden');
  if (state.op === 'KMB') {
    dirEl.innerHTML = state.routes.filter(r => r.route === rt && r.service_type === '1').map(r => `<option value="${r.bound}">往 ${r.dest_tc}</option>`).join('');
  } else if (state.op === 'CTB') {
    const i = state.routes.find(r => r.route === rt);
    dirEl.innerHTML = `<option value="outbound">往 ${i.dest_tc}</option><option value="inbound">往 ${i.orig_tc}</option>`;
  } else { dirEl.classList.add('hidden'); }
  await loadRouteStops();
}

async function loadRouteStops() {
  const rt = state.typed, dirVal = $('dir-select').value;
  let stops = [];
  if (state.op === 'KMB') {
    const res = await safeFetch(`${API.KMB}/route-stop/${rt}/${dirVal === 'O' ? 'outbound' : 'inbound'}/1`);
    stops = ((await res.json()).data || []).map(s => ({ id: s.stop, name: `${s.seq}. ${state.kmbStopsMap[s.stop] || s.stop}` }));
  } else if (state.op === 'CTB') {
    const res = await safeFetch(`${API.CTB}/route-stop/ctb/${rt}/${dirVal}`);
    stops = await Promise.all(((await res.json()).data || []).map(async s => {
      if (!state.ctbStops[s.stop]) { const sr = await safeFetch(`${API.CTB}/stop/${s.stop}`); state.ctbStops[s.stop] = (await sr.json()).data?.name_tc || s.stop; }
      return { id: s.stop, name: `${s.seq}. ${state.ctbStops[s.stop]}` };
    }));
  } else {
    const res = await safeFetch(API.MTR, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ language: 'zh', routeName: rt }) });
    state.mtrStops = (await res.json()).busStop || [];
    stops = state.mtrStops.map((s, i) => ({ id: s.busStopId, name: `${i + 1}. 站點 ${s.busStopId}` }));
  }
  $('stop-select').classList.remove('hidden');
  $('stop-select').innerHTML = stops.map(s => `<option value="${s.id}">${s.name}</option>`).join('');
  await loadRouteEta();
}

async function loadRouteEta() {
  const rt = state.typed, dir = $('dir-select').value, stopId = $('stop-select').value;
  if (!rt || !stopId) return;
  let items = [];
  if (state.op === 'KMB') {
    const r = await safeFetch(`${API.KMB}/eta/${stopId}/${rt}/1`);
    items = ((await r.json()).data || []).filter(x => x.dir === dir && x.eta).map(x => ({ t: x.eta, r: x.rmk_tc }));
  } else if (state.op === 'CTB') {
    const r = await safeFetch(`${API.CTB}/eta/ctb/${stopId}/${rt}`);
    items = ((await r.json()).data || []).filter(x => x.dir === (dir === 'outbound' ? 'O' : 'I') && x.eta).map(x => ({ t: x.eta, r: x.rmk_tc }));
  } else {
    const st = state.mtrStops.find(s => s.busStopId === stopId);
    items = (st?.bus || []).map(b => ({ m: Math.max(0, Math.floor(parseInt(b.departureTimeInSecond || 0, 10) / 60)), r: b.busRemark }));
  }
  const now = Date.now();
  $('route-eta-box').classList.remove('hidden');
  $('route-eta-box').innerHTML = items.slice(0, 3).map((x, i) => {
    const mins = x.m !== undefined ? x.m : Math.max(0, Math.round((new Date(x.t) - now) / 60000));
    return `<div style="padding:5px 0;display:flex;justify-content:space-between;"><span>第${i + 1}班 <small style="color:#6b7280">${x.r || ''}</small></span><strong style="color:var(--theme);">${mins === 0 ? '即將抵達' : mins + ' 分鐘'}</strong></div>`;
  }).join('') || '<p style="color:#6b7280;font-size:0.85rem;">暫無班次資料</p>';
}

async function boot() {
  initAppleIcon();
  $('back-btn').onclick = async () => { state.typed = state.typed.slice(0, -1); renderKeypad(); if (state.routes.some(r => r.route === state.typed)) await selectRoute(state.typed); };
  $('clear-btn').onclick = () => { state.typed = ''; renderKeypad(); $('dir-select').classList.add('hidden'); $('stop-select').classList.add('hidden'); $('route-eta-box').classList.add('hidden'); };
  $('op-tabs').onclick = async e => {
    if (!e.target.dataset.op) return;
    state.op = e.target.dataset.op; state.typed = '';
    document.documentElement.style.setProperty('--theme', OP_INFO[state.op].color);
    $('header-title').textContent = OP_INFO[state.op].title;
    document.querySelectorAll('.tab').forEach(b => b.classList.toggle('active', b.dataset.op === state.op));
    await loadRoutes(state.op); renderKeypad();
  };
  $('dir-select').onchange = loadRouteStops;
  $('stop-select').onchange = loadRouteEta;
  $('nearby-stop-select').onchange = e => window.pickNearbyStop(e.target.selectedIndex);
  $('locate-btn').onclick = () => navigator.geolocation.getCurrentPosition(
    p => { $('geo-status').textContent = '已定位！點擊紅點或選單切換站點'; updateNearby(p.coords.latitude, p.coords.longitude); },
    () => { $('geo-status').textContent = '未授權 GPS，顯示沙田預設位置'; updateNearby(22.3814, 114.1883); }
  );
  await loadRoutes('KMB');
  renderKeypad();
  $('locate-btn').click();
}

boot();
// ======== [4/4] END ========
