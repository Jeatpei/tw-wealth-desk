import {
  FUTURES_SPECS,
  POPULAR_TW_SECURITIES,
  PORTFOLIO_TEMPLATES,
  TRADINGVIEW_SYMBOLS,
  DISCIPLINE_RULES,
  STRESS_SCENARIOS,
  HISTORICAL_TW_CYCLES,
  BACKTEST_STRATEGIES
} from '../data/presets.js';
import {
  drawDonutChart,
  drawDividendBarChart,
  drawCompoundCurve,
  drawStressCurve,
  drawBacktestChart
} from './charts.js';
import {
  CORE_TW_SYMBOLS,
  twseCache,
  fetchTwseLiveQuotes,
  resolveSymbolQuote,
  buildSeriesForSymbol,
  drawTaiwanMarketChart,
  formatPrice,
  getTaiwanExternalLinks
} from './market.js';

const STORAGE_KEY = 'tw_wealth_desk_v1';

function cloneTpl(tpl, idOverride, nameOverride) {
  return {
    id: idOverride || `pf_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
    name: nameOverride || tpl.name,
    cash: tpl.cash,
    goalAmount: tpl.goalAmount,
    futuresAccountCash: tpl.futuresAccountCash,
    txSpot: tpl.txSpot,
    holdings: tpl.holdings.map((h) => ({ ...h, divMonths: [...(h.divMonths || [8])] })),
    futures: tpl.futures.map((f) => ({ ...f }))
  };
}

function createInitialState() {
  const p1 = cloneTpl(PORTFOLIO_TEMPLATES[0], 'pf_main', '💼 主力實戰：市值＋高息＋微台');
  const p2 = cloneTpl(PORTFOLIO_TEMPLATES[1], 'pf_div', '🧧 模擬倉：高股息月月配');
  const p3 = cloneTpl(PORTFOLIO_TEMPLATES[2], 'pf_growth', '🚀 模擬倉：台股市值成長');
  return {
    activePortfolioId: p1.id,
    portfolios: [p1, p2, p3],
    disciplineChecked: [],
    journal: [
      {
        id: 'j_demo',
        date: new Date().toISOString().slice(0, 10),
        ticker: '00878 / 微台指',
        pnl: '紀律建倉示範',
        note: '高股息核心持股領息當護城河，微台指波段嚴守停損點，絕不重倉凹單。'
      }
    ]
  };
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed.portfolios) && parsed.portfolios.length > 0) {
        return parsed;
      }
    }
  } catch {}
  return createInitialState();
}

const state = loadState();
const ui = {
  activeTab: 'overview',
  quickPriceMode: false,
  editingHoldingId: null,
  tvLoaded: false,
  activeTvSymbol: TRADINGVIEW_SYMBOLS[0].symbol,
  activeMarketCode: 'TAIEX',
  zzFilter: 'all',
  marketHoverIdx: -1,
  currentMarketQuote: null,
  currentMarketSeries: null,
  globalTickerMounted: false,
  twseAutoTried: false,
  pkA: state.portfolios[0]?.id || '',
  pkB: state.portfolios[1]?.id || state.portfolios[0]?.id || '',
  stressShock: -15,
  btStrategy: 'buyhold',
  btInitialTouched: false
};

function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {}
}

function getActivePortfolio() {
  return state.portfolios.find((p) => p.id === state.activePortfolioId) || state.portfolios[0];
}

// =========================================================
// Formatting & Financial Math Engine
// =========================================================
function fmtTWD(val, signed = false) {
  const n = Math.round(Number(val) || 0);
  const absStr = Math.abs(n).toLocaleString('zh-TW');
  if (signed) {
    if (n > 0) return `+NT$ ${absStr}`;
    if (n < 0) return `-NT$ ${absStr}`;
  }
  return `${n < 0 ? '-' : ''}NT$ ${absStr}`;
}

function fmtSignedNum(val) {
  const n = Math.round(Number(val) || 0);
  return `${n > 0 ? '+' : ''}${n.toLocaleString('zh-TW')}`;
}

function calcFuturesPosPnL(pos, txSpot) {
  const spec = FUTURES_SPECS[pos.contract] || FUTURES_SPECS.TMF;
  const diffPts = pos.dir === 'long' ? txSpot - pos.entry : pos.entry - txSpot;
  return {
    diffPts,
    pnl: diffPts * spec.pointValue * pos.qty,
    initMargin: spec.initMargin * pos.qty,
    maintMargin: spec.maintMargin * pos.qty,
    spec
  };
}

function computePortfolioMetrics(pf) {
  let stockValue = 0;
  let stockCost = 0;
  let etfValue = 0;
  let equityValue = 0;
  let bondValue = 0;
  let annualDiv = 0;
  const monthlyDiv = new Array(12).fill(0);

  (pf.holdings || []).forEach((h) => {
    const val = h.shares * h.price;
    const cost = h.shares * h.avgCost;
    stockValue += val;
    stockCost += cost;
    if (h.type === '債券ETF') bondValue += val;
    else if (h.type === 'ETF') etfValue += val;
    else equityValue += val;

    const divYr = val * ((Number(h.yieldPct) || 0) / 100);
    annualDiv += divYr;
    const months = Array.isArray(h.divMonths) && h.divMonths.length > 0 ? h.divMonths : [8];
    const perPay = divYr / months.length;
    months.forEach((m) => {
      if (m >= 1 && m <= 12) monthlyDiv[m - 1] += perPay;
    });
  });

  const stockPnl = stockValue - stockCost;

  let futPnl = 0;
  let futInitMargin = 0;
  let futMaintMargin = 0;
  (pf.futures || []).forEach((f) => {
    const res = calcFuturesPosPnL(f, pf.txSpot || 38040);
    futPnl += res.pnl;
    futInitMargin += res.initMargin;
    futMaintMargin += res.maintMargin;
  });

  const futCash = Number(pf.futuresAccountCash) || 0;
  const futEquity = futCash + futPnl;
  const maintRatio = futMaintMargin > 0 ? (futEquity / futMaintMargin) * 100 : null;
  const cash = Number(pf.cash) || 0;
  const netWorth = stockValue + cash + Math.max(0, futEquity);
  const totalPnl = stockPnl + futPnl;
  const totalCostBase = stockCost + futInitMargin;
  const totalPnlPct = totalCostBase > 0 ? (totalPnl / totalCostBase) * 100 : 0;
  const yieldPct = stockValue > 0 ? (annualDiv / stockValue) * 100 : 0;

  return {
    stockValue,
    stockCost,
    stockPnl,
    etfValue,
    equityValue,
    bondValue,
    annualDiv,
    monthlyDiv,
    yieldPct,
    futPnl,
    futInitMargin,
    futMaintMargin,
    futCash,
    futEquity,
    maintRatio,
    cash,
    netWorth,
    totalPnl,
    totalPnlPct
  };
}

// =========================================================
// Toast
// =========================================================
let toastTimer = null;
function showToast(msg) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2300);
}

// =========================================================
// Render Top Switcher & All Panels
// =========================================================
function renderPortfolioSwitcher() {
  const sel = document.getElementById('portfolio-select');
  sel.innerHTML = '';
  state.portfolios.forEach((p) => {
    const opt = document.createElement('option');
    opt.value = p.id;
    opt.textContent = p.name;
    sel.appendChild(opt);
  });
  sel.value = state.activePortfolioId;
}

function renderDataFreshness() {
  const el = document.getElementById('data-freshness');
  if (!el) return;
  const meta = state.dataMeta;
  if (!meta || !meta.asOf) {
    el.innerHTML = '⚠️ <strong>尚未匯入真真投資空間資料</strong>：目前價格可能是範本或手動輸入，沒有來源日期，不能當下單依據。請到「備份／匯入」匯入真真提供的資料檔。';
    return;
  }
  const ageDays = Math.floor((Date.now() - new Date(`${meta.asOf}T13:30:00+08:00`).getTime()) / 86400000);
  const stale = ageDays > 4;
  const plan = Array.isArray(meta.mondayPlan) && meta.mondayPlan.length
    ? `<div style="margin-top:6px;">${meta.mondayPlan.map((p) => `・${escapeHtml(p)}`).join('<br>')}</div>`
    : '';
  el.innerHTML = `${stale ? '🚨' : '🧠'} <strong>真真投資空間資料：${escapeHtml(meta.asOf)} 收盤</strong>（${escapeHtml(meta.source || '')}）${stale ? '——已過期，更新前不下買賣結論' : ''}` +
    (meta.focus ? `<div style="margin-top:4px;">${escapeHtml(meta.focus)}</div>` : '') + plan;
}

function renderOverview() {
  const pf = getActivePortfolio();
  const m = computePortfolioMetrics(pf);
  renderDataFreshness();

  document.getElementById('kpi-networth').textContent = fmtTWD(m.netWorth);
  document.getElementById('kpi-networth-sub').textContent =
    `股票市值 ${fmtTWD(m.stockValue)} ・ 現金 ${fmtTWD(m.cash)}`;

  const pnlEl = document.getElementById('kpi-pnl');
  pnlEl.textContent = fmtTWD(m.totalPnl, true);
  pnlEl.className = `kpi-val maskable ${m.totalPnl > 0 ? 'up' : m.totalPnl < 0 ? 'down' : ''}`;
  document.getElementById('kpi-pnl-pct').textContent =
    `綜合報酬率 ${m.totalPnlPct >= 0 ? '+' : ''}${m.totalPnlPct.toFixed(2)}%`;

  const futEl = document.getElementById('kpi-fut-pnl');
  futEl.textContent = fmtTWD(m.futPnl, true);
  futEl.className = `kpi-val maskable ${m.futPnl > 0 ? 'up' : m.futPnl < 0 ? 'down' : ''}`;
  document.getElementById('kpi-fut-meta').textContent =
    pf.futures.length > 0
      ? `未平倉 ${pf.futures.length} 筆｜台指模擬 ${pf.txSpot.toLocaleString('zh-TW')} 點`
      : '目前無未平倉期貨部位';

  document.getElementById('kpi-div-yr').textContent = fmtTWD(m.annualDiv);
  document.getElementById('kpi-div-mo').textContent =
    `平均月領 ${fmtTWD(m.annualDiv / 12)}（殖利率 ${m.yieldPct.toFixed(2)}%）`;

  // Donut Chart
  const segs = [
    { label: '台股 ETF', value: m.etfValue, color: '#E2B24E' },
    { label: '台股個股', value: m.equityValue, color: '#F05252' },
    { label: '債券 ETF', value: m.bondValue, color: '#55A6E6' },
    { label: '期貨帳戶權益', value: Math.max(0, m.futEquity), color: '#E07A38' },
    { label: '備用現金', value: m.cash, color: '#1EC281' }
  ];
  drawDonutChart(
    document.getElementById('alloc-canvas'),
    segs,
    '投資組合總覽',
    `${pf.holdings.length}股 / ${pf.futures.length}期`
  );

  const legend = document.getElementById('alloc-legend');
  legend.innerHTML = '';
  const total = Math.max(1, segs.reduce((s, x) => s + x.value, 0));
  segs.forEach((s) => {
    const pct = ((s.value / total) * 100).toFixed(1);
    const row = document.createElement('div');
    row.className = 'alloc-row';
    row.innerHTML = `
      <span class="alloc-left"><span class="alloc-dot" style="background:${s.color}"></span>${s.label}</span>
      <span class="num maskable">${pct}% <span style="color:var(--ink-muted);font-size:0.76rem;">(${fmtTWD(s.value)})</span></span>
    `;
    legend.appendChild(row);
  });

  // Goal progress
  const goal = Math.max(100000, Number(pf.goalAmount) || 5000000);
  const gPct = Math.min(100, (m.netWorth / goal) * 100);
  document.getElementById('goal-pct-text').textContent =
    `${gPct.toFixed(1)}%（目標 ${fmtTWD(goal)}）`;
  document.getElementById('goal-fill').style.width = `${gPct}%`;

  // Price & Risk Radar
  const radar = document.getElementById('radar-list');
  radar.innerHTML = '';
  const alerts = [];

  if (m.maintRatio !== null) {
    if (m.maintRatio < 130) {
      alerts.push({ badge: 'warn', tag: '🚨 追繳警戒', text: `台指期貨維持率僅 ${m.maintRatio.toFixed(0)}%，請立即補足保證金或減倉！` });
    } else if (m.maintRatio < 200) {
      alerts.push({ badge: 'warn', tag: '⚠️ 注意水位', text: `台指期貨維持率 ${m.maintRatio.toFixed(0)}%，建議保持 250% 以上較安穩。` });
    } else {
      alerts.push({ badge: 'ok', tag: '🛡️ 期貨安全', text: `台指期貨維持率 ${m.maintRatio.toFixed(0)}%，保證金防禦力充足。` });
    }
  }

  pf.holdings.forEach((h) => {
    if (h.buyPrice && h.price <= h.buyPrice) {
      alerts.push({ badge: 'buy', tag: '🟢 觸及便宜價', text: `${h.code} ${h.name} 現價 ${h.price} ≤ 加碼價 ${h.buyPrice}` });
    }
    if (h.sellPrice && h.price >= h.sellPrice) {
      alerts.push({ badge: 'sell', tag: '🔴 觸及停利價', text: `${h.code} ${h.name} 現價 ${h.price} ≥ 停利目標 ${h.sellPrice}` });
    }
    const weight = m.netWorth > 0 ? ((h.shares * h.price) / m.netWorth) * 100 : 0;
    if (weight >= 35) {
      alerts.push({ badge: 'warn', tag: '⚖️ 權重集中', text: `${h.code} ${h.name} 佔總資產 ${weight.toFixed(1)}%，可用「組合替換」試算分散風險。` });
    }
  });

  // 真真自選股雷達：距買進價排序；觀察／紅燈未清不亮買進燈
  (Array.isArray(state.watchlist) ? state.watchlist : [])
    .filter((w) => w.buyPrice && typeof w.distanceBuyPct === 'number' && w.distanceBuyPct <= 30)
    .sort((a, b) => a.distanceBuyPct - b.distanceBuyPct)
    .slice(0, 6)
    .forEach((w) => {
      const dist = `${w.distanceBuyPct >= 0 ? '+' : ''}${w.distanceBuyPct.toFixed(1)}%`;
      if (w.status === 'observe' || w.status === 'quality-red' || w.status === 'candidate') {
        alerts.push({ badge: 'warn', tag: '👀 觀察不進場', text: `${w.code} ${w.name} 現價 ${w.price}，距買進價 ${dist}；${w.note || '檢查清單未清，先觀察'}` });
      } else if (w.distanceBuyPct <= 0) {
        alerts.push({ badge: 'buy', tag: '🟢 進買進區', text: `${w.code} ${w.name} 現價 ${w.price} ≤ 買進價 ${w.buyPrice}（${dist}），買前先過檢查清單` });
      } else {
        alerts.push({ badge: 'ok', tag: '🎯 接近買進價', text: `${w.code} ${w.name} 現價 ${w.price}，距買進價 ${w.buyPrice} 還有 ${dist}` });
      }
    });

  if (alerts.length === 0) {
    alerts.push({ badge: 'ok', tag: '✅ 全部正常', text: '目前持股均在合理區間內，沒有觸發異常風險警報。' });
  }

  alerts.slice(0, 8).forEach((al) => {
    const item = document.createElement('div');
    item.className = 'radar-item';
    item.innerHTML = `<span>${escapeHtml(al.text)}</span><span class="radar-badge ${al.badge}">${al.tag}</span>`;
    radar.appendChild(item);
  });
}

function renderHoldings() {
  const pf = getActivePortfolio();
  const m = computePortfolioMetrics(pf);
  document.getElementById('input-cash').value = pf.cash || 0;
  document.getElementById('input-goal').value = pf.goalAmount || 5000000;
  document.getElementById('hold-count').textContent = String(pf.holdings.length);
  document.getElementById('hold-cost-sum').textContent = fmtTWD(m.stockCost);

  const tbody = document.getElementById('holdings-tbody');
  tbody.innerHTML = '';

  if (pf.holdings.length === 0) {
    tbody.innerHTML = `<tr><td colspan="9" style="text-align:center;padding:24px;color:var(--ink-muted);">目前尚未建立持股，請點右上角「＋ 新增台股／ETF」或到「⚖️ 組合替換PK」一鍵套用範本！</td></tr>`;
    return;
  }

  pf.holdings.forEach((h) => {
    const val = h.shares * h.price;
    const cost = h.shares * h.avgCost;
    const pnl = val - cost;
    const pnlPct = cost > 0 ? (pnl / cost) * 100 : 0;
    const lots = (h.shares / 1000).toFixed(h.shares % 1000 === 0 ? 0 : 2);
    const cls = pnl > 0 ? 'up' : pnl < 0 ? 'down' : '';

    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td>
        <div class="ticker-code">${escapeHtml(h.code)}</div>
        <div class="ticker-name">${escapeHtml(h.name)}</div>
      </td>
      <td><span class="cat-chip">${escapeHtml(h.type)}</span></td>
      <td class="num-col maskable">${h.shares.toLocaleString('zh-TW')} <span style="color:var(--ink-muted);font-size:0.74rem;">(${lots}張)</span></td>
      <td class="num-col">${Number(h.avgCost).toFixed(2)}</td>
      <td class="num-col">
        ${
          ui.quickPriceMode
            ? `<input type="number" class="quick-price-input" step="0.1" value="${h.price}" data-qprice="${h.id}" />`
            : `<strong>${Number(h.price).toFixed(2)}</strong>`
        }
      </td>
      <td class="num-col maskable">${fmtTWD(val)}</td>
      <td class="num-col ${cls} maskable">
        <strong>${fmtTWD(pnl, true)}</strong><br/>
        <span style="font-size:0.74rem;">(${pnlPct >= 0 ? '+' : ''}${pnlPct.toFixed(2)}%)</span>
      </td>
      <td class="num-col gold">${Number(h.yieldPct || 0).toFixed(1)}%</td>
      <td class="num-col">
        <button type="button" class="btn btn-sm" data-edit-h="${h.id}">✏️</button>
        <button type="button" class="btn btn-sm" data-del-h="${h.id}">✕</button>
      </td>
    `;
    tbody.appendChild(tr);
  });

  tbody.querySelectorAll('[data-qprice]').forEach((inp) => {
    inp.addEventListener('change', () => {
      const h = pf.holdings.find((x) => x.id === inp.dataset.qprice);
      if (!h) return;
      const v = Number(inp.value);
      if (v > 0) {
        h.price = v;
        saveState();
        renderAll();
      }
    });
  });

  tbody.querySelectorAll('[data-edit-h]').forEach((btn) => {
    btn.addEventListener('click', () => openHoldingModal(btn.dataset.editH));
  });

  tbody.querySelectorAll('[data-del-h]').forEach((btn) => {
    btn.addEventListener('click', () => {
      pf.holdings = pf.holdings.filter((x) => x.id !== btn.dataset.delH);
      saveState();
      renderAll();
      showToast('已移除該檔持股');
    });
  });
}

function renderFutures() {
  const pf = getActivePortfolio();
  const m = computePortfolioMetrics(pf);

  document.getElementById('tx-spot-display').textContent = (pf.txSpot || 38040).toLocaleString('zh-TW');
  document.getElementById('tx-spot-slider').value = pf.txSpot || 38040;
  document.getElementById('input-fut-cash').value = pf.futuresAccountCash || 0;
  document.getElementById('fut-equity-val').textContent = fmtTWD(m.futEquity);
  document.getElementById('fut-maint-val').textContent = fmtTWD(m.futMaintMargin);

  const mrEl = document.getElementById('tx-margin-ratio');
  if (m.maintRatio === null) {
    mrEl.className = 'radar-badge ok';
    mrEl.textContent = '無未平倉部位';
  } else if (m.maintRatio < 130) {
    mrEl.className = 'radar-badge sell';
    mrEl.textContent = `🚨 維持率 ${m.maintRatio.toFixed(0)}%（高風險）`;
  } else if (m.maintRatio < 220) {
    mrEl.className = 'radar-badge warn';
    mrEl.textContent = `⚠️ 維持率 ${m.maintRatio.toFixed(0)}%（留意水位）`;
  } else {
    mrEl.className = 'radar-badge buy';
    mrEl.textContent = `🛡️ 維持率 ${m.maintRatio.toFixed(0)}%（安全）`;
  }

  const list = document.getElementById('futures-pos-list');
  list.innerHTML = '';
  if (pf.futures.length === 0) {
    list.innerHTML = `<div class="pos-card" style="justify-content:center;color:var(--ink-muted);">目前無未平倉台指期貨部位，點右上角「＋ 新增期貨部位」即可建立大台／小台／微台模擬！</div>`;
  } else {
    pf.futures.forEach((f) => {
      const res = calcFuturesPosPnL(f, pf.txSpot || 38040);
      const cls = res.pnl > 0 ? 'up' : res.pnl < 0 ? 'down' : '';
      const card = document.createElement('div');
      card.className = 'pos-card';
      card.innerHTML = `
        <div>
          <div style="display:flex;align-items:center;gap:8px;margin-bottom:4px;flex-wrap:wrap;">
            <span class="dir-badge ${f.dir === 'long' ? 'dir-long' : 'dir-short'}">${f.dir === 'long' ? '🔴 做多' : '🟢 做空'} ${f.qty} 口</span>
            <strong class="gold">${res.spec.name}</strong>
            <span class="num" style="font-size:0.84rem;color:var(--ink-secondary);">進場 ${f.entry.toLocaleString('zh-TW')}</span>
          </div>
          <div style="font-size:0.78rem;color:var(--ink-muted);">
            ${f.stopLoss ? `停損 ${f.stopLoss} ・ ` : ''}${f.takeProfit ? `停利 ${f.takeProfit} ・ ` : ''}${escapeHtml(f.note || '無備註')}
          </div>
        </div>
        <div style="display:flex;align-items:center;gap:12px;">
          <div style="text-align:right;">
            <div class="num ${cls} maskable" style="font-size:1.1rem;font-weight:900;">${fmtTWD(res.pnl, true)}</div>
            <div class="num ${cls}" style="font-size:0.76rem;">${fmtSignedNum(res.diffPts)} 點</div>
          </div>
          <button type="button" class="btn btn-sm" data-del-f="${f.id}">平倉✕</button>
        </div>
      `;
      list.appendChild(card);
    });

    list.querySelectorAll('[data-del-f]').forEach((btn) => {
      btn.addEventListener('click', () => {
        pf.futures = pf.futures.filter((x) => x.id !== btn.dataset.delF);
        saveState();
        renderAll();
        showToast('已移除該筆台指期貨部位');
      });
    });
  }

  renderRiskCalc();
}

function renderRiskCalc() {
  const spec = FUTURES_SPECS[document.getElementById('rc-contract').value] || FUTURES_SPECS.MTX;
  const qty = Math.max(1, Number(document.getElementById('rc-qty').value) || 1);
  const entry = Number(document.getElementById('rc-entry').value) || 38040;
  const dir = document.getElementById('rc-dir').value;
  const sl = Number(document.getElementById('rc-sl').value) || 23050;
  const tp = Number(document.getElementById('rc-tp').value) || 23550;

  const riskPts = dir === 'long' ? entry - sl : sl - entry;
  const rewardPts = dir === 'long' ? tp - entry : entry - tp;
  const maxLoss = Math.max(0, riskPts) * spec.pointValue * qty;
  const maxGain = Math.max(0, rewardPts) * spec.pointValue * qty;
  const rr = riskPts > 0 && rewardPts > 0 ? (rewardPts / riskPts).toFixed(2) : '—';

  document.getElementById('rc-output').innerHTML = `
    <div class="swap-delta-row"><span>所需原始保證金</span><strong class="gold num">${fmtTWD(spec.initMargin * qty)}</strong></div>
    <div class="swap-delta-row"><span>停損最大虧損（${riskPts > 0 ? riskPts : 0} 點）</span><strong class="down num">-${fmtTWD(maxLoss)}</strong></div>
    <div class="swap-delta-row"><span>停利目標獲利（${rewardPts > 0 ? rewardPts : 0} 點）</span><strong class="up num">+${fmtTWD(maxGain)}</strong></div>
    <div class="swap-delta-row"><span>風險報酬比（R:R）</span><strong class="gold num">${rr === '—' ? '請檢查多空停損方向' : `1 : ${rr}`}</strong></div>
  `;
}

// =========================================================
// TAB 4: Portfolio Swap Simulator, PK Table & Templates
// =========================================================
function renderLab() {
  const pf = getActivePortfolio();
  const fromSel = document.getElementById('swap-from');
  const toSel = document.getElementById('swap-to');
  const prevFrom = fromSel.value;
  const prevTo = toSel.value;

  fromSel.innerHTML = '';
  if (pf.holdings.length === 0) {
    fromSel.innerHTML = '<option value="">目前組合沒有持股可替換</option>';
  } else {
    pf.holdings.forEach((h) => {
      const opt = document.createElement('option');
      opt.value = h.id;
      opt.textContent = `${h.code} ${h.name}（市值 ${fmtTWD(h.shares * h.price)}・殖利率 ${h.yieldPct}%）`;
      fromSel.appendChild(opt);
    });
    if (pf.holdings.some((h) => h.id === prevFrom)) fromSel.value = prevFrom;
  }

  toSel.innerHTML = '';
  POPULAR_TW_SECURITIES.forEach((sec) => {
    const opt = document.createElement('option');
    opt.value = sec.code;
    opt.textContent = `${sec.code} ${sec.name}（參考價 ${sec.price}・殖利率 ${sec.yieldPct}%）`;
    toSel.appendChild(opt);
  });
  if (POPULAR_TW_SECURITIES.some((s) => s.code === prevTo)) toSel.value = prevTo;
  else toSel.value = '00919';

  renderSwapPreview();
  renderPKTable();
  renderTemplates();
}

function getSwapCalculation() {
  const pf = getActivePortfolio();
  const fromH = pf.holdings.find((h) => h.id === document.getElementById('swap-from').value);
  const pct = Number(document.getElementById('swap-pct').value) || 100;
  const targetSec = POPULAR_TW_SECURITIES.find((s) => s.code === document.getElementById('swap-to').value);
  if (!fromH || !targetSec) return null;

  const sellShares = Math.round(fromH.shares * (pct / 100));
  const amount = sellShares * fromH.price;
  const buyShares = Math.max(1, Math.floor(amount / targetSec.price));
  const oldDiv = amount * ((Number(fromH.yieldPct) || 0) / 100);
  const newDiv = buyShares * targetSec.price * (targetSec.yieldPct / 100);
  const divDelta = newDiv - oldDiv;

  return { fromH, pct, targetSec, sellShares, amount, buyShares, oldDiv, newDiv, divDelta };
}

function renderSwapPreview() {
  const box = document.getElementById('swap-result');
  const calc = getSwapCalculation();
  if (!calc) {
    box.innerHTML = '<div style="color:var(--ink-muted);">請先在目前投資組合加入至少一檔持股，即可進行換股沙盤模擬。</div>';
    return;
  }
  const cls = calc.divDelta > 0 ? 'up' : calc.divDelta < 0 ? 'down' : '';
  box.innerHTML = `
    <div class="swap-delta-row"><span>賣出 ${calc.fromH.code}（${calc.sellShares.toLocaleString('zh-TW')} 股）</span><strong class="num maskable">${fmtTWD(calc.amount)}</strong></div>
    <div class="swap-delta-row"><span>可轉買 ${calc.targetSec.code} ${calc.targetSec.name}</span><strong class="gold num">${calc.buyShares.toLocaleString('zh-TW')} 股</strong></div>
    <div class="swap-delta-row"><span>年領股息變化</span><strong class="${cls} num maskable">${fmtTWD(calc.divDelta, true)} / 年</strong></div>
    <div class="swap-delta-row"><span>平均每月股息變化</span><strong class="${cls} num maskable">${fmtTWD(calc.divDelta / 12, true)} / 月</strong></div>
  `;
}

function renderPKTable() {
  const selA = document.getElementById('pk-select-a');
  const selB = document.getElementById('pk-select-b');
  selA.innerHTML = '';
  selB.innerHTML = '';
  state.portfolios.forEach((p) => {
    const o1 = document.createElement('option');
    o1.value = p.id;
    o1.textContent = p.name;
    selA.appendChild(o1);
    const o2 = document.createElement('option');
    o2.value = p.id;
    o2.textContent = p.name;
    selB.appendChild(o2);
  });

  if (!state.portfolios.some((p) => p.id === ui.pkA)) ui.pkA = state.portfolios[0].id;
  if (!state.portfolios.some((p) => p.id === ui.pkB)) ui.pkB = state.portfolios[1]?.id || state.portfolios[0].id;
  selA.value = ui.pkA;
  selB.value = ui.pkB;

  const pA = state.portfolios.find((p) => p.id === ui.pkA) || state.portfolios[0];
  const pB = state.portfolios.find((p) => p.id === ui.pkB) || state.portfolios[0];
  const mA = computePortfolioMetrics(pA);
  const mB = computePortfolioMetrics(pB);

  document.getElementById('pk-head-a').textContent = pA.name.slice(0, 10);
  document.getElementById('pk-head-b').textContent = pB.name.slice(0, 10);

  const rows = [
    ['總淨資產', fmtTWD(mA.netWorth), fmtTWD(mB.netWorth)],
    ['現股總市值', fmtTWD(mA.stockValue), fmtTWD(mB.stockValue)],
    ['綜合未實現損益', fmtTWD(mA.totalPnl, true), fmtTWD(mB.totalPnl, true)],
    ['預估年領股息', fmtTWD(mA.annualDiv), fmtTWD(mB.annualDiv)],
    ['平均月領被動息', fmtTWD(mA.annualDiv / 12), fmtTWD(mB.annualDiv / 12)],
    ['持股年殖利率', `${mA.yieldPct.toFixed(2)}%`, `${mB.yieldPct.toFixed(2)}%`],
    ['期貨未平倉筆數', `${pA.futures.length} 筆`, `${pB.futures.length} 筆`]
  ];

  document.getElementById('pk-tbody').innerHTML = rows
    .map(([k, a, b]) => `<tr><td>${k}</td><td class="num maskable">${a}</td><td class="num maskable">${b}</td></tr>`)
    .join('');
}

function renderTemplates() {
  const grid = document.getElementById('template-grid');
  grid.innerHTML = '';
  PORTFOLIO_TEMPLATES.forEach((tpl) => {
    const card = document.createElement('div');
    card.className = 'tpl-card';
    card.innerHTML = `
      <div>
        <h4>${tpl.name}</h4>
        <p>${tpl.desc}</p>
      </div>
      <div style="display:flex;gap:6px;flex-wrap:wrap;">
        <button type="button" class="btn btn-gold btn-sm" data-tpl-new="${tpl.id}">➕ 另存模擬倉</button>
        <button type="button" class="btn btn-sm" data-tpl-replace="${tpl.id}">🔄 替換目前倉</button>
      </div>
    `;
    grid.appendChild(card);
  });

  grid.querySelectorAll('[data-tpl-new]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const tpl = PORTFOLIO_TEMPLATES.find((t) => t.id === btn.dataset.tplNew);
      if (!tpl) return;
      const created = cloneTpl(tpl);
      state.portfolios.push(created);
      state.activePortfolioId = created.id;
      ui.pkB = created.id;
      saveState();
      renderAll();
      showToast(`✅ 已新增並切換至【${created.name}】！`);
    });
  });

  grid.querySelectorAll('[data-tpl-replace]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const tpl = PORTFOLIO_TEMPLATES.find((t) => t.id === btn.dataset.tplReplace);
      const pf = getActivePortfolio();
      if (!tpl || !pf) return;
      const fresh = cloneTpl(tpl, pf.id, pf.name);
      Object.assign(pf, fresh);
      saveState();
      renderAll();
      showToast(`🔄 已將【${pf.name}】替換為「${tpl.name}」配置！`);
    });
  });
}

// =========================================================
// TAB 5: Dividends & Compounding Charts
// =========================================================
function renderDividendsAndCompounding() {
  const pf = getActivePortfolio();
  const m = computePortfolioMetrics(pf);
  document.getElementById('div-total-badge').textContent = `年領 ${fmtTWD(m.annualDiv)}`;
  drawDividendBarChart(document.getElementById('div-canvas'), m.monthlyDiv);

  const monthlyAdd = Number(document.getElementById('comp-mo').value) || 0;
  const rate = Number(document.getElementById('comp-rate').value) || 7;
  const yrs = Number(document.getElementById('comp-yrs').value) || 15;

  document.getElementById('comp-mo-lbl').textContent = fmtTWD(monthlyAdd);
  document.getElementById('comp-rate-lbl').textContent = `${rate.toFixed(1)}%`;
  document.getElementById('comp-yrs-lbl').textContent = `${yrs} 年`;

  const pts = [];
  let total = m.netWorth;
  let principal = m.netWorth;
  pts.push({ year: 0, total, principal });

  const r = rate / 100;
  for (let y = 1; y <= yrs; y++) {
    total = total * (1 + r) + monthlyAdd * 12 * (1 + r * 0.5);
    principal += monthlyAdd * 12;
    pts.push({ year: y, total, principal });
  }

  document.getElementById('comp-final-badge').textContent = fmtTWD(total);
  document.getElementById('comp-retire-mo').textContent = fmtTWD((total * 0.05) / 12);
  drawCompoundCurve(document.getElementById('comp-canvas'), pts);
}

// =========================================================
// TAB 6: Taiwan Live Market War Room (零黑畫面台股戰情看盤)
// =========================================================
const ZZ_STATUS_META = {
  holding: { label: '🟢 實際持有', cls: 'buy' },
  wait: { label: '⏳ 合理等待', cls: '' },
  observe: { label: '🟡 觀察重估', cls: 'fair' },
  candidate: { label: '🔵 候選觀察', cls: 'cost' },
  'quality-red': { label: '🔴 品質紅燈', cls: 'red' }
};

function getMarketCardCodes() {
  const pf = getActivePortfolio();
  const seen = new Set();
  const list = [];
  const pushCode = (code) => {
    const c = String(code || '').trim().toUpperCase();
    if (!c || seen.has(c)) return;
    seen.add(c);
    list.push(c);
  };

  pushCode('TAIEX');
  // 優先列出目前組合持股（最貼身！）
  (pf?.holdings || []).forEach((h) => pushCode(h.code));
  // 補齊核心常看大盤 ETF 與權值股
  CORE_TW_SYMBOLS.forEach((s) => pushCode(s.code));
  // 若使用者剛搜尋了不在列表裡的任意股號，也補上
  if (ui.activeMarketCode) pushCode(ui.activeMarketCode);

  return list.slice(0, 12);
}

async function renderTaiwanMarketBoard({ refreshTwse = false } = {}) {
  const badge = document.getElementById('mkt-source-badge');
  const syncBtn = document.getElementById('btn-sync-twse-prices');

  // 先立刻用現有資料（真真／組合／內建）秒繪畫面，確保 0 秒黑畫面！
  renderMarketQuoteCards();
  renderSelectedMarketChart();
  renderZhenzhenMarketRadar();

  // 首次進頁或手動點「抓取證交所最新行情」時，嘗試連線台灣證交所 OpenAPI
  if (refreshTwse || !ui.twseAutoTried) {
    ui.twseAutoTried = true;
    if (badge) badge.textContent = '⏳ 正在連線台灣證交所官方 OpenAPI 抓取最新收盤行情…';
    const res = await fetchTwseLiveQuotes();
    if (res.ok) {
      if (syncBtn) syncBtn.hidden = false;
      renderMarketQuoteCards();
      renderSelectedMarketChart();
      renderZhenzhenMarketRadar();
      if (refreshTwse) {
        showToast(`📡 已更新台灣證交所官方收盤行情（共 ${res.count} 檔）！`);
      }
    } else if (refreshTwse) {
      showToast('目前無法直連證交所（可能受網路／瀏覽器限制），已自動維持真真／本機報價，零黑畫面！');
    }
  }

  // 更新資料源狀態徽章
  if (badge) {
    if (twseCache.loaded) {
      badge.textContent = `📡 ${twseCache.sourceNote}`;
    } else if (state.dataMeta?.asOf) {
      badge.textContent = `🧠 已連動真真收盤資料（${state.dataMeta.asOf}・共 ${(state.watchlist || []).length} 檔）`;
    } else {
      badge.textContent = '📊 本機組合即時參考模式（零黑畫面・匯入真真檔或連網即可同步收盤）';
    }
  }
  if (syncBtn) {
    syncBtn.hidden = !twseCache.loaded;
  }
}

function renderMarketQuoteCards() {
  const grid = document.getElementById('tw-quote-grid');
  if (!grid) return;
  const pf = getActivePortfolio();
  const codes = getMarketCardCodes();

  grid.innerHTML = '';
  codes.forEach((code) => {
    const q = resolveSymbolQuote(code, { state, currentPortfolio: pf });
    const isUp = q.changePct >= 0;
    const colorCls = isUp ? 'tw-up' : 'tw-down';
    const sign = isUp ? '+' : '';
    const isActive = ui.activeMarketCode === q.code;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `tw-quote-card${isActive ? ' active' : ''}`;
    btn.dataset.marketCode = q.code;
    btn.innerHTML = `
      <div class="tw-qc-top">
        <span>${escapeHtml(q.code)}</span>
        <span>${escapeHtml(q.type)}</span>
      </div>
      <div class="tw-qc-name">${escapeHtml(q.name)}</div>
      <div class="tw-qc-price ${colorCls}">${formatPrice(q.price)}</div>
      <div class="tw-qc-chg ${colorCls}">${sign}${q.changePct.toFixed(2)}%${q.buyPrice ? `・買 ${formatPrice(q.buyPrice)}` : ''}</div>
    `;
    btn.addEventListener('click', () => {
      selectMarketSymbol(q.code);
    });
    grid.appendChild(btn);
  });
}

function selectMarketSymbol(code) {
  const clean = String(code || 'TAIEX').trim().toUpperCase();
  if (!clean) return;
  ui.activeMarketCode = clean;
  ui.marketHoverIdx = -1;
  renderMarketQuoteCards();
  renderSelectedMarketChart();
  renderZhenzhenMarketRadar();
}

function renderSelectedMarketChart() {
  const pf = getActivePortfolio();
  const q = resolveSymbolQuote(ui.activeMarketCode, { state, currentPortfolio: pf });
  const series = buildSeriesForSymbol(q);
  ui.currentMarketQuote = q;
  ui.currentMarketSeries = series;

  const isUp = q.changePct >= 0;
  const colorCls = isUp ? 'tw-up' : 'tw-down';
  const sign = isUp ? '+' : '';

  const titleEl = document.getElementById('tw-chart-title');
  const priceEl = document.getElementById('tw-chart-price');
  const chgEl = document.getElementById('tw-chart-chg');
  const srcEl = document.getElementById('tw-chart-source');
  const pillsEl = document.getElementById('tw-level-pills');
  const linksEl = document.getElementById('tw-portal-links');

  if (titleEl) titleEl.textContent = `${q.name} (${q.code})`;
  if (priceEl) {
    priceEl.textContent = formatPrice(q.price);
    priceEl.className = `tw-big-price ${colorCls}`;
  }
  if (chgEl) {
    chgEl.textContent = `${sign}${q.changePct.toFixed(2)}%`;
    chgEl.className = colorCls;
  }
  if (srcEl) {
    srcEl.textContent = q.sourceLabel;
  }

  // 關鍵價位小徽章（買進限價 / 合理價 / 持股均價 / 狀態 / 備註）
  if (pillsEl) {
    const pills = [];
    if (q.buyPrice) {
      const distTxt = Number.isFinite(q.distanceBuyPct)
        ? `（距 ${q.distanceBuyPct >= 0 ? '+' : ''}${q.distanceBuyPct.toFixed(1)}%）`
        : '';
      pills.push(`<span class="tw-level-pill buy">🟢 買進限價 ${formatPrice(q.buyPrice)}${distTxt}</span>`);
    }
    if (q.fairValue) {
      pills.push(`<span class="tw-level-pill fair">🟡 合理價 ${formatPrice(q.fairValue)}</span>`);
    }
    if (q.avgCost) {
      pills.push(`<span class="tw-level-pill cost">🔵 我的均價 ${formatPrice(q.avgCost)}</span>`);
    }
    if (q.status && ZZ_STATUS_META[q.status]) {
      const sm = ZZ_STATUS_META[q.status];
      pills.push(`<span class="tw-level-pill ${sm.cls}">${sm.label}</span>`);
    }
    if (q.note) {
      pills.push(`<span class="tw-level-pill">📝 ${escapeHtml(q.note)}</span>`);
    }
    pillsEl.innerHTML = pills.join('');
  }

  // 一鍵直達台灣四大免費即時看盤按鈕
  if (linksEl) {
    const links = getTaiwanExternalLinks(q.code);
    linksEl.innerHTML = links.map((lk) => `
      <a href="${lk.url}" target="_blank" rel="noopener noreferrer" class="tw-portal-link">${lk.label} ↗</a>
    `).join('');
  }

  const canvas = document.getElementById('tw-market-canvas');
  if (canvas) {
    drawTaiwanMarketChart(canvas, q, series, ui.marketHoverIdx);
  }
}

function renderZhenzhenMarketRadar() {
  const box = document.getElementById('zz-radar-box');
  const sub = document.getElementById('zz-radar-sub');
  const filterRow = document.getElementById('zz-filter-row');
  const tbody = document.getElementById('zz-radar-tbody');
  if (!box || !tbody) return;

  const list = state.watchlist || [];
  if (list.length === 0) {
    if (sub) sub.textContent = '尚未匯入真真投資空間資料檔。到右上「💾 備份／匯入 → 🧠 匯入真真投資空間資料」即可在此解鎖完整自選估值雷達表！';
    if (filterRow) filterRow.innerHTML = '';
    tbody.innerHTML = `<tr><td colspan="7" style="text-align:center;color:var(--ink-muted);padding:16px;">目前尚未匯入真真自選清單（上方台股報價與互動走勢已可直接使用）</td></tr>`;
    return;
  }

  if (sub) {
    const dt = state.dataMeta?.asOf || '已匯入';
    sub.textContent = `資料基準：${dt}（共 ${list.length} 檔自選觀察股）— 點任一列即可切到上方看互動走勢＆開即時 K 線`;
  }

  const filters = [
    { id: 'all', label: `全部 (${list.length})` },
    { id: 'core', label: '核心五檔' },
    { id: 'holding', label: '🟢 實際持有' },
    { id: 'observe', label: '🟡 觀察／🔴 紅燈' },
    { id: 'near', label: '🎯 距買進價 25% 內' }
  ];

  if (filterRow) {
    filterRow.innerHTML = '';
    filters.forEach((f) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `btn btn-sm${ui.zzFilter === f.id ? ' btn-gold' : ''}`;
      btn.textContent = f.label;
      btn.addEventListener('click', () => {
        ui.zzFilter = f.id;
        renderZhenzhenMarketRadar();
      });
      filterRow.appendChild(btn);
    });
  }

  const coreCodes = new Set(['0050', '0056', '00878', '00713', '00937B']);
  const filtered = list.filter((w) => {
    if (ui.zzFilter === 'core') return coreCodes.has(String(w.code));
    if (ui.zzFilter === 'holding') return w.status === 'holding';
    if (ui.zzFilter === 'observe') return w.status === 'observe' || w.status === 'quality-red' || w.status === 'candidate';
    if (ui.zzFilter === 'near') return Number.isFinite(w.distanceBuyPct) && w.distanceBuyPct <= 25;
    return true;
  });

  tbody.innerHTML = '';
  filtered.forEach((w) => {
    const tr = document.createElement('tr');
    const isActive = String(w.code).toUpperCase() === ui.activeMarketCode;
    if (isActive) tr.classList.add('active');
    const sm = ZZ_STATUS_META[w.status] || { label: w.status || '--', cls: '' };
    const distStr = Number.isFinite(w.distanceBuyPct)
      ? `${w.distanceBuyPct >= 0 ? '+' : ''}${w.distanceBuyPct.toFixed(1)}%`
      : '--';
    const distCls = Number.isFinite(w.distanceBuyPct) && w.distanceBuyPct <= 10 ? 'tw-down' : '';

    tr.innerHTML = `
      <td><strong>${escapeHtml(w.code)}</strong> ${escapeHtml(w.name)}</td>
      <td style="font-family:var(--font-num);font-weight:800;">${formatPrice(w.price)}</td>
      <td style="font-family:var(--font-num);">${w.fairValue ? formatPrice(w.fairValue) : '--'}</td>
      <td style="font-family:var(--font-num);color:var(--tw-down);font-weight:800;">${w.buyPrice ? formatPrice(w.buyPrice) : '--'}</td>
      <td style="font-family:var(--font-num);font-weight:800;" class="${distCls}">${distStr}</td>
      <td><span class="tw-level-pill ${sm.cls}">${sm.label}</span></td>
      <td style="color:var(--ink-muted);max-width:260px;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(w.note || '--')}</td>
    `;
    tr.addEventListener('click', () => {
      selectMarketSymbol(w.code);
      document.getElementById('tw-market-canvas')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
    tbody.appendChild(tr);
  });
}

function syncTwsePricesToPortfolio() {
  if (!twseCache.loaded) {
    showToast('請先點「🔄 抓取證交所最新行情」取得公開收盤價！');
    return;
  }
  const pf = getActivePortfolio();
  let updated = 0;
  const today = new Date().toISOString().slice(0, 10);
  (pf.holdings || []).forEach((h) => {
    const row = twseCache.byCode.get(String(h.code).trim().toUpperCase());
    if (row && Number.isFinite(row.close) && row.close > 0) {
      h.price = row.close;
      h.priceDate = today;
      h.priceSource = '台灣證交所 OpenAPI 收盤';
      updated += 1;
    }
  });
  const taiex = twseCache.byCode.get('TAIEX');
  if (taiex && Number.isFinite(taiex.close)) {
    pf.txSpot = Math.round(taiex.close);
  }
  saveState();
  renderAll();
  showToast(updated > 0 ? `⚡ 已將證交所最新收盤價同步至 ${updated} 檔持股！` : '目前持股代號在證交所今日資料中無符合項目（櫃買／債券ETF請用真真檔同步）');
}

function mountGlobalTickerTape(force = false) {
  if (ui.globalTickerMounted && !force) return;
  const tapeWrap = document.getElementById('tv-ticker-wrap');
  if (!tapeWrap) return;
  ui.globalTickerMounted = true;
  tapeWrap.innerHTML = '';
  const tapeContainer = document.createElement('div');
  tapeContainer.className = 'tradingview-widget-container';
  const tapeScript = document.createElement('script');
  tapeScript.type = 'text/javascript';
  tapeScript.src = 'https://s3.tradingview.com/external-embedding/embed-widget-ticker-tape.js';
  tapeScript.async = true;
  // 僅放免費授權 100% 正常顯示的美股與匯率，徹底移除會顯示紅驚嘆號的 TWSE 標的！
  tapeScript.textContent = JSON.stringify({
    symbols: [
      { proName: 'FOREXCOM:SPXUSD', title: 'S&P 500' },
      { proName: 'FOREXCOM:NSXUSD', title: 'NASDAQ 100' },
      { proName: 'FOREXCOM:DJI', title: '道瓊工業' },
      { proName: 'FX_IDC:USDTWD', title: '美元/台幣' },
      { proName: 'OANDA:XAUUSD', title: '國際黃金' }
    ],
    showSymbolLogo: false,
    isTransparent: true,
    displayMode: 'adaptive',
    colorTheme: 'dark',
    locale: 'zh_TW'
  });
  tapeContainer.appendChild(tapeScript);
  tapeWrap.appendChild(tapeContainer);
}

// =========================================================
// TAB 7: Discipline Checklist & Journal
// =========================================================
function renderJournal() {
  const grid = document.getElementById('discipline-grid');
  grid.innerHTML = '';
  const checkedSet = new Set(state.disciplineChecked || []);

  DISCIPLINE_RULES.forEach((rule, idx) => {
    const isCk = checkedSet.has(idx);
    const lbl = document.createElement('label');
    lbl.className = `check-item${isCk ? ' checked' : ''}`;
    lbl.innerHTML = `<input type="checkbox" ${isCk ? 'checked' : ''} /><span>${escapeHtml(rule)}</span>`;
    lbl.querySelector('input').addEventListener('change', (e) => {
      if (e.target.checked) checkedSet.add(idx);
      else checkedSet.delete(idx);
      state.disciplineChecked = Array.from(checkedSet);
      saveState();
      renderJournal();
    });
    grid.appendChild(lbl);
  });

  const st = document.getElementById('disc-status');
  if (checkedSet.size === DISCIPLINE_RULES.length) {
    st.className = 'radar-badge buy';
    st.textContent = '✅ 紀律全過關！可照計畫進場';
  } else {
    st.className = 'radar-badge warn';
    st.textContent = `已完成 ${checkedSet.size} / ${DISCIPLINE_RULES.length} 條紀律`;
  }

  const list = document.getElementById('journal-list');
  list.innerHTML = '';
  (state.journal || []).forEach((item) => {
    const div = document.createElement('div');
    div.className = 'journal-entry';
    div.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:4px;flex-wrap:wrap;">
        <div><strong class="gold">${escapeHtml(item.ticker)}</strong> <span style="font-size:0.78rem;color:var(--ink-muted);">・ ${escapeHtml(item.date)}</span></div>
        <div style="display:flex;align-items:center;gap:8px;">
          <span class="radar-badge ok">${escapeHtml(item.pnl || '筆記')}</span>
          <button type="button" class="btn btn-sm" data-del-j="${item.id}">✕</button>
        </div>
      </div>
      <div style="font-size:0.84rem;color:var(--ink-secondary);white-space:pre-wrap;">${escapeHtml(item.note)}</div>
    `;
    list.appendChild(div);
  });

  list.querySelectorAll('[data-del-j]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.journal = state.journal.filter((x) => x.id !== btn.dataset.delJ);
      saveState();
      renderJournal();
    });
  });
}

// =========================================================
// Modals: Portfolio Manager & Holding Add/Edit
// =========================================================
function openPortfolioModal() {
  const list = document.getElementById('portfolio-manage-list');
  list.innerHTML = '';
  state.portfolios.forEach((p) => {
    const m = computePortfolioMetrics(p);
    const row = document.createElement('div');
    row.className = 'radar-item';
    row.innerHTML = `
      <div style="min-width:0;flex:1;">
        <div style="font-weight:900;color:${p.id === state.activePortfolioId ? 'var(--gold-bright)' : 'var(--ink)'};">${escapeHtml(p.name)}</div>
        <div style="font-size:0.75rem;color:var(--ink-muted);">${p.holdings.length} 檔持股 ・ ${p.futures.length} 筆期貨 ・ 淨值 ${fmtTWD(m.netWorth)}</div>
      </div>
      <div style="display:flex;gap:5px;">
        <button type="button" class="btn btn-sm ${p.id === state.activePortfolioId ? 'btn-gold' : ''}" data-use-pf="${p.id}">${p.id === state.activePortfolioId ? '使用中' : '切換'}</button>
        ${state.portfolios.length > 1 ? `<button type="button" class="btn btn-sm" data-rm-pf="${p.id}">✕</button>` : ''}
      </div>
    `;
    list.appendChild(row);
  });

  list.querySelectorAll('[data-use-pf]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.activePortfolioId = btn.dataset.usePf;
      saveState();
      renderAll();
      openPortfolioModal();
      showToast('✅ 已切換投資組合！');
    });
  });

  list.querySelectorAll('[data-rm-pf]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (state.portfolios.length <= 1) return;
      state.portfolios = state.portfolios.filter((x) => x.id !== btn.dataset.rmPf);
      if (state.activePortfolioId === btn.dataset.rmPf) {
        state.activePortfolioId = state.portfolios[0].id;
      }
      saveState();
      renderAll();
      openPortfolioModal();
      showToast('已刪除該投資組合');
    });
  });

  document.getElementById('portfolio-modal').classList.add('open');
}

function openHoldingModal(editId = null) {
  ui.editingHoldingId = editId;
  const pf = getActivePortfolio();
  const existing = editId ? pf.holdings.find((h) => h.id === editId) : null;

  document.getElementById('hm-title').textContent = existing ? `✏️ 編輯持股：${existing.code}` : '📊 新增台股／ETF 持股';
  document.getElementById('hm-quick').value = '';
  document.getElementById('hm-code').value = existing?.code || '';
  document.getElementById('hm-name').value = existing?.name || '';
  document.getElementById('hm-type').value = existing?.type || 'ETF';
  document.getElementById('hm-shares').value = existing?.shares || 1000;
  document.getElementById('hm-cost').value = existing?.avgCost || 100;
  document.getElementById('hm-price').value = existing?.price || 105;
  document.getElementById('hm-yield').value = existing?.yieldPct ?? 5.0;
  document.getElementById('hm-divfreq').value = (existing?.divMonths || [2, 5, 8, 11]).join(',');
  document.getElementById('hm-buy').value = existing?.buyPrice || '';
  document.getElementById('hm-sell').value = existing?.sellPrice || '';
  document.getElementById('holding-modal').classList.add('open');
}

// =========================================================
// TAB 8: Stress Test & Vibe-Trading 8-Year Backtest Lab
// =========================================================
function getHoldingBeta(h) {
  if (h.type === '債券ETF') return -0.22; // 股災避險反向彈性
  if (h.type === '個股') return 1.15;
  const highDivCodes = new Set(['00878', '0056', '00919', '00713', '00929']);
  if (highDivCodes.has(h.code) || Number(h.yieldPct) >= 6.0) return 0.78;
  return 1.0;
}

function computeStressAtShock(pf, shockPct) {
  const base = computePortfolioMetrics(pf);
  const shock = shockPct / 100;

  let stressedStockVal = 0;
  (pf.holdings || []).forEach((h) => {
    const beta = getHoldingBeta(h);
    const mult = Math.max(0.05, 1 + shock * beta);
    stressedStockVal += h.shares * h.price * mult;
  });
  const stockDiff = stressedStockVal - base.stockValue;
  const stockPct = base.stockValue > 0 ? (stockDiff / base.stockValue) * 100 : 0;

  const baseSpot = pf.txSpot || 38040;
  const stressedSpot = Math.round(baseSpot * (1 + shock));
  let stressedFutPnl = 0;
  let futMaintMargin = 0;
  (pf.futures || []).forEach((f) => {
    const res = calcFuturesPosPnL(f, stressedSpot);
    stressedFutPnl += res.pnl;
    futMaintMargin += res.maintMargin;
  });
  const futDiffFromNow = stressedFutPnl - base.futPnl;
  const stressedFutEquity = (Number(pf.futuresAccountCash) || 0) + stressedFutPnl;
  const maintRatio = futMaintMargin > 0 ? (stressedFutEquity / futMaintMargin) * 100 : null;
  const safeTargetEquity = futMaintMargin * 2.0; // 200% 安全水位
  const rescueNeeded = futMaintMargin > 0 ? Math.max(0, safeTargetEquity - stressedFutEquity) : 0;

  const stressedNetWorth = stressedStockVal + base.cash + Math.max(0, stressedFutEquity);
  const netWorthDiff = stressedNetWorth - base.netWorth;

  return {
    base,
    shockPct,
    stressedSpot,
    stressedStockVal,
    stockDiff,
    stockPct,
    stressedFutPnl,
    futDiffFromNow,
    stressedFutEquity,
    futMaintMargin,
    maintRatio,
    rescueNeeded,
    stressedNetWorth,
    netWorthDiff
  };
}

function renderStressTest() {
  const pf = getActivePortfolio();
  const shock = ui.stressShock;
  const res = computeStressAtShock(pf, shock);

  // Scenario pills highlight
  const pillsWrap = document.getElementById('stress-scenario-pills');
  pillsWrap.innerHTML = '';
  STRESS_SCENARIOS.forEach((sc) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `sym-pill${shock === sc.shock ? ' active' : ''}`;
    btn.textContent = sc.label;
    btn.addEventListener('click', () => {
      ui.stressShock = sc.shock;
      document.getElementById('stress-shock-slider').value = String(sc.shock);
      renderStressTest();
    });
    pillsWrap.appendChild(btn);
  });

  const activeSc = STRESS_SCENARIOS.find((s) => s.shock === shock);
  document.getElementById('stress-scenario-desc').textContent = activeSc
    ? activeSc.desc
    : shock < 0
      ? `自訂大盤下跌 ${Math.abs(shock)}% 壓力情境`
      : `自訂大盤上漲 +${shock}% 順風情境`;

  const disp = document.getElementById('stress-shock-display');
  disp.textContent = `${shock > 0 ? '+' : ''}${shock}%`;
  disp.className = `tx-spot-big num ${shock > 0 ? 'up' : shock < 0 ? 'down' : 'gold'}`;
  document.getElementById('stress-tx-after').textContent =
    `台指壓測點數：${res.stressedSpot.toLocaleString('zh-TW')} 點（原 ${(pf.txSpot || 38040).toLocaleString('zh-TW')} 點）`;

  // KPIs
  document.getElementById('st-networth').textContent = fmtTWD(res.stressedNetWorth);
  const nwPct = res.base.netWorth > 0 ? (res.netWorthDiff / res.base.netWorth) * 100 : 0;
  document.getElementById('st-networth-diff').textContent =
    `變化 ${fmtTWD(res.netWorthDiff, true)} (${nwPct >= 0 ? '+' : ''}${nwPct.toFixed(1)}%)`;

  const stDiffEl = document.getElementById('st-stock-diff');
  stDiffEl.textContent = fmtTWD(res.stockDiff, true);
  stDiffEl.className = `kpi-val maskable ${res.stockDiff > 0 ? 'up' : res.stockDiff < 0 ? 'down' : ''}`;
  document.getElementById('st-stock-pct').textContent =
    `現股加權波動 ${res.stockPct >= 0 ? '+' : ''}${res.stockPct.toFixed(1)}%`;

  const futDiffEl = document.getElementById('st-fut-diff');
  futDiffEl.textContent = fmtTWD(res.stressedFutPnl, true);
  futDiffEl.className = `kpi-val maskable ${res.stressedFutPnl > 0 ? 'up' : res.stressedFutPnl < 0 ? 'down' : ''}`;
  document.getElementById('st-fut-equity').textContent = `壓測後期貨權益 ${fmtTWD(res.stressedFutEquity)}`;

  const mrEl = document.getElementById('st-maint-ratio');
  const rescueEl = document.getElementById('st-rescue-cash');
  const badge = document.getElementById('stress-verdict-badge');
  const verdict = document.getElementById('stress-verdict-box');

  if (res.maintRatio === null) {
    mrEl.textContent = '無期貨';
    mrEl.className = 'kpi-val num gold';
    rescueEl.textContent = `備用現金 ${fmtTWD(res.base.cash)} 可逢低加碼`;
    badge.className = 'radar-badge buy';
    badge.textContent = '🛡️ 無槓桿安全';
    verdict.className = 'stress-verdict-box safe';
    verdict.innerHTML =
      shock <= -15
        ? `✅ <strong>撐得住！</strong>目前沒有台指期槓桿，大盤急跌 <strong>${Math.abs(shock)}%</strong> 時不會有斷頭風險；你帳上還有 <strong>${fmtTWD(res.base.cash)}</strong> 備用現金可以分批撿便宜！`
        : `✅ 目前組合零期貨槓桿，在此情境下資產結構非常穩健。`;
  } else {
    mrEl.textContent = `${Math.max(0, res.maintRatio).toFixed(0)}%`;
    if (res.maintRatio < 100) {
      mrEl.className = 'kpi-val num up';
      rescueEl.textContent = `須補 ${fmtTWD(res.rescueNeeded)} 回 200% 安全線`;
      badge.className = 'radar-badge sell';
      badge.textContent = '🚨 追繳／斷頭警報';
      verdict.className = 'stress-verdict-box danger';
      verdict.innerHTML =
        `🚨 <strong>警報：撐不住！</strong>大盤若來到 <strong>${shock}%（${res.stressedSpot.toLocaleString('zh-TW')} 點）</strong>，你的台指期維持率會跌破 100% 觸發盤中追繳／強制平倉！建議：先減少期貨口數，或預先備妥至少 <strong>${fmtTWD(res.rescueNeeded)}</strong> 現金隨時補保證金。`;
    } else if (res.maintRatio < 200) {
      mrEl.className = 'kpi-val num warn';
      rescueEl.textContent = `補 ${fmtTWD(res.rescueNeeded)} 可拉回 200%`;
      badge.className = 'radar-badge warn';
      badge.textContent = '⚠️ 高壓警戒區';
      verdict.className = 'stress-verdict-box warn';
      verdict.innerHTML =
        `⚠️ <strong>勉強撐住但壓力偏高：</strong>此情境下期貨維持率降至 <strong>${res.maintRatio.toFixed(0)}%</strong>，雖然尚未跌破追繳線，但再續跌就會拉警報；建議留足 <strong>${fmtTWD(res.rescueNeeded)}</strong> 當緩衝金。`;
    } else {
      mrEl.className = 'kpi-val num down';
      rescueEl.textContent = '高於 200% 安全水位';
      badge.className = 'radar-badge buy';
      badge.textContent = '🛡️ 維持率安全';
      verdict.className = 'stress-verdict-box safe';
      verdict.innerHTML =
        `✅ <strong>穩穩撐住！</strong>即使大盤出現 <strong>${shock > 0 ? '+' : ''}${shock}%</strong> 波動，你的台指期維持率仍高達 <strong>${res.maintRatio.toFixed(0)}%</strong>，保證金防禦力非常充足！`;
    }
  }

  // Draw full stress sweep curve (-45% to +25% step 5%)
  const sweep = [];
  for (let s = -45; s <= 25; s += 5) {
    const pt = computeStressAtShock(pf, s);
    sweep.push({
      shock: s,
      netWorth: pt.stressedNetWorth,
      marginDanger: pt.maintRatio !== null && pt.maintRatio < 100
    });
  }
  drawStressCurve(document.getElementById('stress-canvas'), sweep, shock);
}

function renderBacktest() {
  const pf = getActivePortfolio();
  const base = computePortfolioMetrics(pf);
  const initInput = document.getElementById('bt-initial');
  if (!ui.btInitialTouched) {
    initInput.value = String(Math.max(100000, Math.round(base.netWorth / 10000) * 10000 || 1000000));
  }

  const startCapital = Math.max(100000, Number(initInput.value) || 1000000);
  const stratId = ui.btStrategy;
  const stratMeta = BACKTEST_STRATEGIES.find((s) => s.id === stratId) || BACKTEST_STRATEGIES[0];
  document.getElementById('bt-strategy-desc').textContent = `📌 策略說明：${stratMeta.desc}`;

  // Derive current portfolio asset weights (fallback to balanced if empty)
  const totalAssets = base.netWorth > 0 ? base.netWorth : 1;
  let wMkt = 0;
  let wDiv = 0;
  let wEq = 0;
  let wBond = 0;
  let wCash = base.cash / totalAssets;

  (pf.holdings || []).forEach((h) => {
    const w = (h.shares * h.price) / totalAssets;
    if (h.type === '債券ETF') wBond += w;
    else if (h.type === '個股') wEq += w;
    else if (Number(h.yieldPct) >= 6.0 || ['00878', '0056', '00919', '00713', '00929'].includes(h.code)) wDiv += w;
    else wMkt += w;
  });

  if (wMkt + wDiv + wEq + wBond <= 0.05) {
    wMkt = 0.4;
    wDiv = 0.4;
    wCash = 0.2;
  }

  const series = [{ label: '起始', strategy: startCapital, benchmark: startCapital }];
  let stratVal = startCapital;
  let benchVal = startCapital;
  let totalContributed = startCapital;
  let peak = startCapital;
  let maxDd = 0;

  HISTORICAL_TW_CYCLES.forEach((cyc) => {
    let periodRet =
      wMkt * cyc.mkt +
      wDiv * cyc.div +
      wEq * cyc.eq +
      wBond * cyc.bond +
      wCash * 0.008;

    if (stratId === 'dca') {
      const add = 120000;
      stratVal += add;
      benchVal += add;
      totalContributed += add;
    } else if (stratId === 'dipbuy') {
      const add = cyc.mkt < 0 ? 180000 : 60000;
      stratVal += add;
      benchVal += 120000;
      totalContributed += add;
    } else if (stratId === 'tx_hedged') {
      // Trend-following micro-futures overlay with strict -4% stop-loss cap per half-year
      const txOverlay = cyc.txWave > 0 ? cyc.txWave * 0.35 : Math.max(-0.04, cyc.txWave * 0.25);
      periodRet += txOverlay;
    }

    stratVal = Math.max(10000, stratVal * (1 + periodRet));
    benchVal = Math.max(10000, benchVal * (1 + cyc.mkt));

    if (stratVal > peak) peak = stratVal;
    const dd = peak > 0 ? ((stratVal - peak) / peak) * 100 : 0;
    if (dd < maxDd) maxDd = dd;

    series.push({ label: cyc.label, strategy: stratVal, benchmark: benchVal });
  });

  const totalRetPct = ((stratVal - totalContributed) / totalContributed) * 100;
  const benchRetPct = ((benchVal - startCapital) / startCapital) * 100;
  const cagr = (Math.pow(stratVal / totalContributed, 1 / 8) - 1) * 100;
  const alpha = totalRetPct - benchRetPct;

  document.getElementById('bt-final').textContent = fmtTWD(stratVal);
  document.getElementById('bt-bench-final').textContent = `同期 0050 大盤基準：${fmtTWD(benchVal)}`;

  const trEl = document.getElementById('bt-total-ret');
  trEl.textContent = `${totalRetPct >= 0 ? '+' : ''}${totalRetPct.toFixed(1)}%`;
  trEl.className = `kpi-val ${totalRetPct >= 0 ? 'up' : 'down'}`;

  document.getElementById('bt-alpha').textContent =
    `對比 0050 報酬差：${alpha >= 0 ? '+' : ''}${alpha.toFixed(1)}%`;
  document.getElementById('bt-cagr').textContent = `${cagr >= 0 ? '+' : ''}${cagr.toFixed(1)}%`;
  document.getElementById('bt-mdd').textContent = `${maxDd.toFixed(1)}%`;

  const diag = document.getElementById('bt-diagnosis');
  const riskGrade = Math.abs(maxDd) < 16 ? '穩健抗震型 🛡️' : Math.abs(maxDd) < 25 ? '平衡成長型 ⚖️' : '積極高波動型 🚀';
  diag.innerHTML = `
    <div class="swap-delta-row"><span>🧪 Vibe 策略體質診斷</span><strong class="gold">${riskGrade}</strong></div>
    <div class="swap-delta-row"><span>目前模擬權重結構</span><span>市值 ${(wMkt * 100).toFixed(0)}% ・ 高息 ${(wDiv * 100).toFixed(0)}% ・ 個股 ${(wEq * 100).toFixed(0)}% ・ 現金 ${(wCash * 100).toFixed(0)}%</span></div>
    <div style="margin-top:6px;font-size:0.82rem;color:var(--ink-secondary);">
      💡 <strong>操盤室點評：</strong>此策略在 2019–2026 多空循環中最痛曾回撤 <strong>${maxDd.toFixed(1)}%</strong>；${
        Math.abs(maxDd) > 22
          ? '波動較大，若同時持有台指期貨，務必搭配「情境壓力測試」確保大跌 20% 時維持率仍高於 200%。'
          : '高股息與現金發揮了不錯的抗震緩衝效果，適合長期紀律執行！'
      }
    </div>
  `;

  drawBacktestChart(document.getElementById('bt-canvas'), series);
}

// =========================================================
// Master Render & Navigation
// =========================================================
function switchTab(tabId) {
  ui.activeTab = tabId;
  document.querySelectorAll('.dock-tab').forEach((t) => t.classList.toggle('active', t.dataset.tab === tabId));
  document.querySelectorAll('.panel').forEach((p) => p.classList.toggle('active', p.id === `panel-${tabId}`));

  if (tabId === 'overview') renderOverview();
  if (tabId === 'stress') {
    setTimeout(() => {
      renderStressTest();
      renderBacktest();
    }, 20);
  }
  if (tabId === 'dividends') setTimeout(renderDividendsAndCompounding, 20);
  if (tabId === 'market') setTimeout(() => renderTaiwanMarketBoard({ refreshTwse: false }), 20);
}

function renderAll() {
  renderPortfolioSwitcher();
  renderOverview();
  renderHoldings();
  renderFutures();
  renderLab();
  if (ui.activeTab === 'stress') {
    renderStressTest();
    renderBacktest();
  }
  if (ui.activeTab === 'dividends') renderDividendsAndCompounding();
  if (ui.activeTab === 'market') renderTaiwanMarketBoard({ refreshTwse: false });
  renderJournal();
}

// =========================================================
// Event Wiring
// =========================================================
function initEvents() {
  // Bottom Dock Navigation
  document.querySelectorAll('.dock-tab').forEach((tab) => {
    tab.addEventListener('click', () => switchTab(tab.dataset.tab));
  });

  // Topbar Portfolio Switcher
  document.getElementById('portfolio-select').addEventListener('change', (e) => {
    state.activePortfolioId = e.target.value;
    saveState();
    renderAll();
    showToast(`💼 已切換至【${getActivePortfolio().name}】`);
  });

  document.getElementById('btn-manage-portfolios').addEventListener('click', openPortfolioModal);
  document.getElementById('btn-go-swap').addEventListener('click', () => switchTab('lab'));
  document.getElementById('btn-go-market').addEventListener('click', () => switchTab('market'));

  // Privacy Mask & Fullscreen
  const btnPrivacy = document.getElementById('btn-privacy');
  btnPrivacy.addEventListener('click', () => {
    const masked = document.body.classList.toggle('privacy-masked');
    btnPrivacy.classList.toggle('active', masked);
    document.getElementById('privacy-lbl').textContent = masked ? '取消遮罩' : '隱私遮罩';
    showToast(masked ? '🙈 已遮蔽所有金額數字' : '👁️ 已恢復顯示金額');
  });

  document.getElementById('btn-fullscreen').addEventListener('click', () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  });

  document.getElementById('btn-backup').addEventListener('click', () => {
    document.getElementById('backup-modal').classList.add('open');
  });

  // Portfolio Create / Duplicate
  document.getElementById('btn-create-pf').addEventListener('click', () => {
    const input = document.getElementById('new-pf-name');
    const name = input.value.trim();
    if (!name) return;
    const created = cloneTpl(PORTFOLIO_TEMPLATES[3], null, name);
    state.portfolios.push(created);
    state.activePortfolioId = created.id;
    input.value = '';
    saveState();
    renderAll();
    openPortfolioModal();
    showToast(`✨ 已建立新投資組合「${name}」`);
  });

  document.getElementById('btn-dup-pf').addEventListener('click', () => {
    const cur = getActivePortfolio();
    const dup = cloneTpl(cur, null, `${cur.name}（副本）`);
    state.portfolios.push(dup);
    state.activePortfolioId = dup.id;
    saveState();
    renderAll();
    openPortfolioModal();
    showToast('📋 已複製目前組合供沙盤模擬！');
  });

  // Holdings Quick-Price & Cash/Goal inputs
  const btnQp = document.getElementById('btn-toggle-quick-price');
  btnQp.addEventListener('click', () => {
    ui.quickPriceMode = !ui.quickPriceMode;
    btnQp.classList.toggle('btn-gold', ui.quickPriceMode);
    btnQp.textContent = ui.quickPriceMode ? '✅ 完成快改現價' : '⚡ 一鍵快改現價';
    renderHoldings();
  });

  document.getElementById('input-cash').addEventListener('change', (e) => {
    getActivePortfolio().cash = Math.max(0, Number(e.target.value) || 0);
    saveState();
    renderAll();
  });

  document.getElementById('input-goal').addEventListener('change', (e) => {
    getActivePortfolio().goalAmount = Math.max(100000, Number(e.target.value) || 5000000);
    saveState();
    renderOverview();
  });

  // Holding Modal quick-fill dropdown
  const quickSel = document.getElementById('hm-quick');
  quickSel.innerHTML = '<option value="">— 選擇熱門台股／ETF 自動填入 —</option>';
  POPULAR_TW_SECURITIES.forEach((s) => {
    const opt = document.createElement('option');
    opt.value = s.code;
    opt.textContent = `${s.code} ${s.name}（${s.type}・參考價 ${s.price}）`;
    quickSel.appendChild(opt);
  });
  quickSel.addEventListener('change', () => {
    const s = POPULAR_TW_SECURITIES.find((x) => x.code === quickSel.value);
    if (!s) return;
    document.getElementById('hm-code').value = s.code;
    document.getElementById('hm-name').value = s.name;
    document.getElementById('hm-type').value = s.type;
    document.getElementById('hm-cost').value = s.price;
    document.getElementById('hm-price').value = s.price;
    document.getElementById('hm-yield').value = s.yieldPct;
    document.getElementById('hm-divfreq').value = s.divMonths.join(',');
  });

  document.getElementById('btn-open-add-holding').addEventListener('click', () => openHoldingModal(null));
  document.getElementById('btn-save-holding').addEventListener('click', () => {
    const code = document.getElementById('hm-code').value.trim().toUpperCase();
    const name = document.getElementById('hm-name').value.trim();
    if (!code || !name) {
      showToast('請輸入股票代號與名稱！');
      return;
    }
    const pf = getActivePortfolio();
    const item = {
      id: ui.editingHoldingId || `h_${Date.now()}`,
      code,
      name,
      type: document.getElementById('hm-type').value,
      shares: Math.max(1, Number(document.getElementById('hm-shares').value) || 1000),
      avgCost: Math.max(0.01, Number(document.getElementById('hm-cost').value) || 1),
      price: Math.max(0.01, Number(document.getElementById('hm-price').value) || 1),
      yieldPct: Math.max(0, Number(document.getElementById('hm-yield').value) || 0),
      divMonths: document.getElementById('hm-divfreq').value.split(',').map(Number),
      buyPrice: Number(document.getElementById('hm-buy').value) || null,
      sellPrice: Number(document.getElementById('hm-sell').value) || null
    };
    if (ui.editingHoldingId) {
      const idx = pf.holdings.findIndex((h) => h.id === ui.editingHoldingId);
      if (idx !== -1) pf.holdings[idx] = item;
    } else {
      pf.holdings.push(item);
    }
    saveState();
    document.getElementById('holding-modal').classList.remove('open');
    renderAll();
    showToast(`✅ 已儲存 ${code} ${name}`);
  });

  // Futures Simulator & Modal
  const setTxSpot = (val) => {
    const pf = getActivePortfolio();
    pf.txSpot = Math.max(15000, Math.min(32000, Math.round(val)));
    saveState();
    renderAll();
  };
  document.getElementById('tx-spot-slider').addEventListener('input', (e) => setTxSpot(Number(e.target.value)));
  document.querySelectorAll('[data-txnudge]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const cur = getActivePortfolio().txSpot || 38040;
      setTxSpot(cur + Number(btn.dataset.txnudge));
    });
  });
  document.getElementById('input-fut-cash').addEventListener('change', (e) => {
    getActivePortfolio().futuresAccountCash = Math.max(0, Number(e.target.value) || 0);
    saveState();
    renderAll();
  });

  ['rc-contract', 'rc-qty', 'rc-entry', 'rc-dir', 'rc-sl', 'rc-tp'].forEach((id) => {
    document.getElementById(id).addEventListener('input', renderRiskCalc);
  });

  document.getElementById('btn-open-add-fut').addEventListener('click', () => {
    document.getElementById('fm-entry').value = getActivePortfolio().txSpot || 38040;
    document.getElementById('fm-sl').value = '';
    document.getElementById('fm-tp').value = '';
    document.getElementById('fm-note').value = '';
    document.getElementById('futures-modal').classList.add('open');
  });

  document.getElementById('btn-save-fut').addEventListener('click', () => {
    const pf = getActivePortfolio();
    pf.futures.push({
      id: `f_${Date.now()}`,
      contract: document.getElementById('fm-contract').value,
      dir: document.getElementById('fm-dir').value,
      qty: Math.max(1, Number(document.getElementById('fm-qty').value) || 1),
      entry: Number(document.getElementById('fm-entry').value) || pf.txSpot || 38040,
      stopLoss: Number(document.getElementById('fm-sl').value) || null,
      takeProfit: Number(document.getElementById('fm-tp').value) || null,
      note: document.getElementById('fm-note').value.trim()
    });
    saveState();
    document.getElementById('futures-modal').classList.remove('open');
    renderAll();
    showToast('⚡ 已加入台指期貨部位！');
  });

  // Lab Swap & PK events
  ['swap-from', 'swap-pct', 'swap-to'].forEach((id) => {
    document.getElementById(id).addEventListener('change', renderSwapPreview);
  });

  document.getElementById('btn-apply-swap').addEventListener('click', () => {
    const calc = getSwapCalculation();
    if (!calc) return;
    const pf = getActivePortfolio();
    if (calc.pct >= 100) {
      pf.holdings = pf.holdings.filter((h) => h.id !== calc.fromH.id);
    } else {
      calc.fromH.shares = Math.max(1, calc.fromH.shares - calc.sellShares);
    }

    const existingTarget = pf.holdings.find((h) => h.code === calc.targetSec.code);
    if (existingTarget) {
      const totalShares = existingTarget.shares + calc.buyShares;
      existingTarget.avgCost =
        (existingTarget.shares * existingTarget.avgCost + calc.buyShares * calc.targetSec.price) / totalShares;
      existingTarget.shares = totalShares;
    } else {
      pf.holdings.push({
        id: `h_${Date.now()}`,
        code: calc.targetSec.code,
        name: calc.targetSec.name,
        type: calc.targetSec.type,
        shares: calc.buyShares,
        avgCost: calc.targetSec.price,
        price: calc.targetSec.price,
        yieldPct: calc.targetSec.yieldPct,
        divMonths: [...calc.targetSec.divMonths],
        buyPrice: null,
        sellPrice: null
      });
    }
    saveState();
    renderAll();
    showToast(`⚡ 已完成換股：賣出 ${calc.fromH.code} → 轉買 ${calc.targetSec.code}！`);
  });

  document.getElementById('pk-select-a').addEventListener('change', (e) => {
    ui.pkA = e.target.value;
    renderPKTable();
  });
  document.getElementById('pk-select-b').addEventListener('change', (e) => {
    ui.pkB = e.target.value;
    renderPKTable();
  });

  // Compounding sliders
  ['comp-mo', 'comp-rate', 'comp-yrs'].forEach((id) => {
    document.getElementById(id).addEventListener('input', renderDividendsAndCompounding);
  });

  // Taiwan Live Market War Room events
  document.getElementById('btn-reload-tv').addEventListener('click', () => {
    renderTaiwanMarketBoard({ refreshTwse: true });
    const det = document.getElementById('global-ticker-details');
    if (det && det.open) mountGlobalTickerTape(true);
  });

  const syncTwseBtn = document.getElementById('btn-sync-twse-prices');
  if (syncTwseBtn) {
    syncTwseBtn.addEventListener('click', syncTwsePricesToPortfolio);
  }

  const mktSearchForm = document.getElementById('mkt-search-form');
  if (mktSearchForm) {
    mktSearchForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const inp = document.getElementById('mkt-search-input');
      const code = (inp?.value || '').trim().toUpperCase();
      if (!code) {
        showToast('請輸入台股或 ETF 代號，例如 2317 或 00919');
        return;
      }
      selectMarketSymbol(code);
      if (inp) inp.value = '';
      showToast(`🔍 已切換至「${code}」互動走勢與一鍵看盤`);
    });
  }

  const mktCanvas = document.getElementById('tw-market-canvas');
  if (mktCanvas) {
    const updateHover = (clientX) => {
      if (!ui.currentMarketQuote || !ui.currentMarketSeries) return;
      const rect = mktCanvas.getBoundingClientRect();
      const padL = 16;
      const padR = 68;
      const chartW = Math.max(1, rect.width - padL - padR);
      const relX = Math.max(0, Math.min(chartW, clientX - rect.left - padL));
      const pts = ui.currentMarketSeries.points;
      const idx = Math.round((relX / chartW) * Math.max(pts.length - 1, 1));
      if (idx !== ui.marketHoverIdx) {
        ui.marketHoverIdx = idx;
        drawTaiwanMarketChart(mktCanvas, ui.currentMarketQuote, ui.currentMarketSeries, idx);
      }
    };
    mktCanvas.addEventListener('mousemove', (e) => updateHover(e.clientX));
    mktCanvas.addEventListener('mouseleave', () => {
      ui.marketHoverIdx = -1;
      if (ui.currentMarketQuote && ui.currentMarketSeries) {
        drawTaiwanMarketChart(mktCanvas, ui.currentMarketQuote, ui.currentMarketSeries, -1);
      }
    });
    mktCanvas.addEventListener('touchmove', (e) => {
      if (e.touches && e.touches[0]) updateHover(e.touches[0].clientX);
    }, { passive: true });
  }

  const globalDet = document.getElementById('global-ticker-details');
  if (globalDet) {
    globalDet.addEventListener('toggle', () => {
      if (globalDet.open) mountGlobalTickerTape(false);
    });
  }

  // Journal save
  document.getElementById('btn-save-journal').addEventListener('click', () => {
    const ticker = document.getElementById('jn-ticker').value.trim();
    const note = document.getElementById('jn-note').value.trim();
    if (!ticker && !note) {
      showToast('請輸入標的或覆盤心得！');
      return;
    }
    state.journal.unshift({
      id: `j_${Date.now()}`,
      date: new Date().toISOString().slice(0, 10),
      ticker: ticker || '盤後紀錄',
      pnl: document.getElementById('jn-pnl').value.trim() || '操作覆盤',
      note
    });
    document.getElementById('jn-ticker').value = '';
    document.getElementById('jn-pnl').value = '';
    document.getElementById('jn-note').value = '';
    saveState();
    renderJournal();
    showToast('📓 已保存操盤覆盤日記！');
  });

  // Backup Export & Import
  document.getElementById('btn-export-json').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `tw-wealth-desk-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    showToast('💾 已匯出完整操盤室備份檔！');
  });

  document.getElementById('import-json-input').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      if (!Array.isArray(parsed.portfolios) || parsed.portfolios.length === 0) throw new Error();
      state.portfolios = parsed.portfolios;
      state.activePortfolioId = parsed.activePortfolioId || parsed.portfolios[0].id;
      state.disciplineChecked = parsed.disciplineChecked || [];
      state.journal = parsed.journal || [];
      saveState();
      document.getElementById('backup-modal').classList.remove('open');
      renderAll();
      showToast('✅ 備份資料已完整還原！');
    } catch {
      showToast('備份檔格式不正確');
    }
    e.target.value = '';
  });

  // 真真投資空間合併匯入：只更新價格／估值／雷達，不覆寫股數、成本、現金、期貨
  document.getElementById('import-zhenzhen-input').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (data.format !== 'zhenzhen-investment-v1' || !Array.isArray(data.watchlist)) throw new Error();
      const byCode = new Map(data.watchlist.map((w) => [String(w.code), w]));
      let updated = 0;
      state.portfolios.forEach((pf) => {
        if (data.txSpot) pf.txSpot = data.txSpot;
        (pf.holdings || []).forEach((h) => {
          const w = byCode.get(String(h.code));
          if (!w) return;
          h.price = w.price;
          if (w.buyPrice) h.buyPrice = w.buyPrice;
          h.fairValue = w.fairValue ?? h.fairValue ?? null;
          h.priceDate = w.priceDate || data.asOf;
          h.priceSource = w.priceSource || data.source;
          updated += 1;
        });
      });
      state.watchlist = data.watchlist;
      state.dataMeta = {
        asOf: data.asOf,
        source: data.source,
        focus: data.focus || '',
        mondayPlan: data.mondayPlan || []
      };
      if (data.actualPortfolio) {
        const ap = data.actualPortfolio;
        const existing = state.portfolios.findIndex((p) => p.id === 'pf_zhenzhen_actual');
        const pf = {
          id: 'pf_zhenzhen_actual',
          name: ap.name || '🧠 真真匯入：實際部位對照',
          cash: ap.cash || 0,
          goalAmount: ap.goalAmount || 7000000,
          futuresAccountCash: 0,
          txSpot: data.txSpot || 38040,
          holdings: (ap.holdings || []).map((h) => ({ divMonths: [8], ...h })),
          futures: []
        };
        if (existing >= 0) state.portfolios[existing] = pf;
        else state.portfolios.push(pf);
      }
      saveState();
      document.getElementById('backup-modal').classList.remove('open');
      renderAll();
      showToast(`🧠 已匯入真真資料（${data.asOf}）：自選 ${data.watchlist.length} 檔、更新持股價格 ${updated} 筆，原組合股數與現金未動`);
    } catch {
      showToast('真真資料檔格式不正確');
    }
    e.target.value = '';
  });

  // Module 8: Stress Test & Backtest Events
  document.getElementById('stress-shock-slider').addEventListener('input', (e) => {
    ui.stressShock = Number(e.target.value);
    renderStressTest();
  });

  const btSel = document.getElementById('bt-strategy');
  btSel.innerHTML = '';
  BACKTEST_STRATEGIES.forEach((s) => {
    const opt = document.createElement('option');
    opt.value = s.id;
    opt.textContent = s.name;
    btSel.appendChild(opt);
  });
  btSel.value = ui.btStrategy;
  btSel.addEventListener('change', (e) => {
    ui.btStrategy = e.target.value;
    renderBacktest();
  });

  document.getElementById('bt-initial').addEventListener('input', () => {
    ui.btInitialTouched = true;
    renderBacktest();
  });

  document.getElementById('btn-run-backtest').addEventListener('click', () => {
    renderBacktest();
    showToast('🧪 已完成 2019–2026 台股策略歷史回測！');
  });

  // Modal closes
  document.querySelectorAll('[data-close]').forEach((btn) => {
    btn.addEventListener('click', () => document.getElementById(btn.dataset.close)?.classList.remove('open'));
  });
  document.querySelectorAll('.modal-backdrop').forEach((bg) => {
    bg.addEventListener('click', (e) => {
      if (e.target === bg) bg.classList.remove('open');
    });
  });

  window.addEventListener('resize', () => {
    if (ui.activeTab === 'dividends') renderDividendsAndCompounding();
    if (ui.activeTab === 'stress') {
      renderStressTest();
      renderBacktest();
    }
    if (ui.activeTab === 'market') renderSelectedMarketChart();
  });
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function boot() {
  initEvents();
  renderAll();
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
}

boot();
