// 台股零黑畫面即時大盤＆自繪互動走勢引擎（TWSE 免費公開 OpenAPI ＋ 真真收盤資料 ＋ 本機備援）

const TWSE_STOCK_DAY_URL = 'https://openapi.twse.com.tw/v1/exchangeReport/STOCK_DAY_ALL';
const TWSE_FMTQIK_URL = 'https://openapi.twse.com.tw/v1/exchangeReport/FMTQIK';

// 預設常看標的清單（永遠不會空白）
export const CORE_TW_SYMBOLS = [
  { code: 'TAIEX', name: '台灣加權指數', type: '大盤', fallbackPrice: 38040, fallbackChangePct: 2.06 },
  { code: '0050', name: '元大台灣50', type: 'ETF', fallbackPrice: 89.25, fallbackChangePct: 1.85 },
  { code: '0056', name: '元大高股息', type: 'ETF', fallbackPrice: 44.76, fallbackChangePct: 0.72 },
  { code: '00878', name: '國泰永續高股息', type: 'ETF', fallbackPrice: 27.71, fallbackChangePct: 0.58 },
  { code: '00713', name: '元大台灣高息低波', type: 'ETF', fallbackPrice: 57.8, fallbackChangePct: 0.42 },
  { code: '00937B', name: '群益ESG投等債20+', type: '債券ETF', fallbackPrice: 14.27, fallbackChangePct: 0.14 },
  { code: '2330', name: '台積電', type: '個股', fallbackPrice: 2120, fallbackChangePct: 2.42 },
  { code: '00687B', name: '國泰20年美債', type: '債券ETF', fallbackPrice: 27.27, fallbackChangePct: -0.22 },
  { code: '1101', name: '台泥', type: '個股', fallbackPrice: 24.25, fallbackChangePct: 0.41 }
];

// 記憶體快取：存放台灣證交所 OpenAPI 抓回的官方公開收盤資料
export const twseCache = {
  loaded: false,
  loading: false,
  fetchedAt: null,
  sourceNote: '',
  byCode: new Map(), // code -> { code, name, open, high, low, close, change, changePct, volume }
  taiexHistory: []   // [{ date, close, change, volume }]
};

function parseNum(v) {
  if (v === null || v === undefined) return NaN;
  const cleaned = String(v).replace(/,/g, '').replace(/[＋+]/g, '').replace(/X/gi, '').trim();
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : NaN;
}

async function fetchJsonWithTimeout(url, timeoutMs = 5500) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: ctrl.signal, mode: 'cors' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

/**
 * 嘗試抓取台灣證交所官方免費 OpenAPI（失敗或離線時靜默降級，絕不黑畫面）
 */
export async function fetchTwseLiveQuotes() {
  if (twseCache.loading) return { ok: twseCache.loaded, count: twseCache.byCode.size };
  twseCache.loading = true;
  try {
    const [stockRes, indexRes] = await Promise.allSettled([
      fetchJsonWithTimeout(TWSE_STOCK_DAY_URL, 5500),
      fetchJsonWithTimeout(TWSE_FMTQIK_URL, 5500)
    ]);

    let loadedCount = 0;
    if (stockRes.status === 'fulfilled' && Array.isArray(stockRes.value)) {
      const map = new Map();
      for (const row of stockRes.value) {
        const code = String(row.Code || '').trim();
        const close = parseNum(row.ClosingPrice);
        if (!code || !Number.isFinite(close) || close <= 0) continue;
        const change = parseNum(row.Change) || 0;
        const prev = close - change;
        const changePct = prev > 0 ? (change / prev) * 100 : 0;
        map.set(code, {
          code,
          name: String(row.Name || code).trim(),
          open: parseNum(row.OpeningPrice) || close,
          high: parseNum(row.HighestPrice) || close,
          low: parseNum(row.LowestPrice) || close,
          close,
          change,
          changePct,
          volume: parseNum(row.TradeVolume) || 0
        });
      }
      if (map.size > 0) {
        twseCache.byCode = map;
        loadedCount = map.size;
      }
    }

    if (indexRes.status === 'fulfilled' && Array.isArray(indexRes.value) && indexRes.value.length > 0) {
      const hist = [];
      for (const row of indexRes.value) {
        const close = parseNum(row.TAIEX);
        if (!Number.isFinite(close) || close <= 0) continue;
        const change = parseNum(row.Change) || 0;
        const prev = close - change;
        hist.push({
          date: String(row.Date || '').trim(),
          close,
          change,
          changePct: prev > 0 ? (change / prev) * 100 : 0,
          volume: parseNum(row.TradeValue) || 0
        });
      }
      if (hist.length > 0) {
        twseCache.taiexHistory = hist.slice(-30);
        const last = hist[hist.length - 1];
        twseCache.byCode.set('TAIEX', {
          code: 'TAIEX',
          name: '台灣加權指數',
          open: last.close - last.change,
          high: Math.max(last.close, last.close - last.change),
          low: Math.min(last.close, last.close - last.change),
          close: last.close,
          change: last.change,
          changePct: last.changePct,
          volume: last.volume
        });
      }
    }

    if (loadedCount > 0 || twseCache.taiexHistory.length > 0) {
      twseCache.loaded = true;
      twseCache.fetchedAt = new Date();
      twseCache.sourceNote = `台灣證交所 OpenAPI 官方公開收盤（共 ${loadedCount} 檔）`;
      return { ok: true, count: loadedCount };
    }
    return { ok: false, count: 0 };
  } catch {
    return { ok: false, count: 0 };
  } finally {
    twseCache.loading = false;
  }
}

/**
 * 整合三層資料源取得單一標的完整報價與關鍵價位
 * 優先順序：TWSE 官方公開資料 > 真真投資空間收盤檔 > 目前投資組合持股 > 內建基準
 */
export function resolveSymbolQuote(code, { state, currentPortfolio }) {
  const cleanCode = String(code || 'TAIEX').trim().toUpperCase();
  const twse = twseCache.byCode.get(cleanCode);
  const zz = (state.watchlist || []).find((w) => String(w.code).toUpperCase() === cleanCode);
  const holding = (currentPortfolio?.holdings || []).find((h) => String(h.code).toUpperCase() === cleanCode);
  const core = CORE_TW_SYMBOLS.find((c) => c.code === cleanCode);

  let price = core?.fallbackPrice ?? 100;
  let changePct = core?.fallbackChangePct ?? 0;
  let change = 0;
  let sourceLabel = '💾 內建參考價';
  let sourceType = 'fallback';
  let open = null;
  let high = null;
  let low = null;
  let volume = null;

  if (cleanCode === 'TAIEX' && currentPortfolio?.txSpot) {
    price = currentPortfolio.txSpot;
    sourceLabel = state.dataMeta?.asOf ? `🧠 真真基準 (${state.dataMeta.asOf})` : '💾 操盤室大盤基準';
    sourceType = state.dataMeta?.asOf ? 'zhenzhen' : 'portfolio';
  }

  if (holding && Number.isFinite(holding.price) && holding.price > 0) {
    price = holding.price;
    sourceLabel = holding.priceDate ? `📊 組合現價 (${holding.priceDate})` : '📊 本機組合現價';
    sourceType = 'portfolio';
  }

  if (zz && Number.isFinite(zz.price) && zz.price > 0) {
    price = zz.price;
    sourceLabel = `🧠 真真收盤 (${zz.priceDate || state.dataMeta?.asOf || '已匯入'})`;
    sourceType = 'zhenzhen';
  }

  if (twse && Number.isFinite(twse.close) && twse.close > 0) {
    price = twse.close;
    change = twse.change;
    changePct = twse.changePct;
    open = twse.open;
    high = twse.high;
    low = twse.low;
    volume = twse.volume;
    sourceLabel = '📡 台灣證交所 OpenAPI 收盤';
    sourceType = 'twse';
  } else {
    change = price * (changePct / 100);
  }

  const name = twse?.name || zz?.name || holding?.name || core?.name || `台股 ${cleanCode}`;
  const type = zz?.type || holding?.type || core?.type || (cleanCode === 'TAIEX' ? '大盤' : '台股');
  const buyPrice = zz?.buyPrice ?? holding?.buyPrice ?? null;
  const fairValue = zz?.fairValue ?? holding?.fairValue ?? null;
  const avgCost = holding?.avgCost ?? null;
  const distanceBuyPct = buyPrice && buyPrice > 0 ? ((price - buyPrice) / buyPrice) * 100 : (zz?.distanceBuyPct ?? null);

  return {
    code: cleanCode,
    name,
    type,
    price,
    change,
    changePct,
    open: open ?? price * (1 - (changePct / 100) * 0.4),
    high: high ?? price * 1.012,
    low: low ?? price * 0.988,
    volume,
    buyPrice,
    fairValue,
    avgCost,
    distanceBuyPct,
    status: zz?.status || (holding ? 'holding' : null),
    note: zz?.note || '',
    sourceLabel,
    sourceType
  };
}

/**
 * 產生穩定的 30 日互動走勢序列（TAIEX 有證交所真歷史就用真歷史；個股則以最新收盤為終點畫出平滑參考走勢）
 */
export function buildSeriesForSymbol(quote) {
  if (quote.code === 'TAIEX' && twseCache.taiexHistory.length >= 5) {
    return {
      isRealHistory: true,
      points: twseCache.taiexHistory.map((p) => ({
        label: p.date,
        close: p.close,
        changePct: p.changePct,
        volume: p.volume || 1
      }))
    };
  }

  // Deterministic pseudo-random walk anchored to the exact latest close price
  let seed = 0;
  for (let i = 0; i < quote.code.length; i += 1) {
    seed = (seed * 31 + quote.code.charCodeAt(i)) % 9973;
  }
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  const count = 30;
  const volScale = quote.type === '債券ETF' ? 0.0045 : quote.type === 'ETF' ? 0.0095 : 0.0155;
  const raw = new Array(count);
  raw[count - 1] = quote.price;

  // Step backward from exact latest close so the final point ALWAYS equals real quote.price
  for (let i = count - 2; i >= 0; i -= 1) {
    const drift = (rand() - 0.485) * volScale * 2;
    const prev = raw[i + 1] / (1 + drift);
    raw[i] = Math.max(prev, quote.price * 0.72);
  }

  // Anchor second-to-last point to match latest changePct cleanly
  if (Number.isFinite(quote.changePct) && Math.abs(quote.changePct) > 0.01) {
    raw[count - 2] = quote.price / (1 + quote.changePct / 100);
  }

  const now = new Date();
  const points = [];
  for (let i = 0; i < count; i += 1) {
    const d = new Date(now.getTime() - (count - 1 - i) * 86400000);
    const label = `${d.getMonth() + 1}/${d.getDate()}`;
    const close = raw[i];
    const prev = i > 0 ? raw[i - 1] : close;
    const changePct = prev > 0 ? ((close - prev) / prev) * 100 : 0;
    const volume = Math.round((0.55 + rand() * 0.9) * 100);
    points.push({ label, close, changePct, volume });
  }

  return { isRealHistory: false, points };
}

/**
 * 繪製高解析精品台股走勢＋MA5＋成交量＋關鍵價位（買進價／合理價／我的均價）互動圖表
 */
export function drawTaiwanMarketChart(canvas, quote, series, hoverIdx = -1) {
  if (!canvas || !series || !series.points.length) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const rect = canvas.getBoundingClientRect();
  const width = Math.max(320, Math.round(rect.width || 720));
  const height = Math.max(280, Math.round(rect.height || 360));

  if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
  }

  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);

  // 背景漸層（精品深海藍黑）
  const bgGrad = ctx.createLinearGradient(0, 0, 0, height);
  bgGrad.addColorStop(0, '#0E1928');
  bgGrad.addColorStop(1, '#09111C');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, width, height);

  const pts = series.points;
  const padL = 16;
  const padR = 68;
  const padT = 34;
  const volH = 56;
  const padB = 26;
  const chartW = width - padL - padR;
  const chartH = height - padT - volH - padB - 10;

  // 計算 Y 軸上下界（包含關鍵買進價／合理價／均價，若在合理視窗 35% 內）
  const vals = pts.map((p) => p.close);
  const refLevels = [];
  const baseMin = Math.min(...vals);
  const baseMax = Math.max(...vals);

  const maybeAddLevel = (val, color, label) => {
    if (!Number.isFinite(val) || val <= 0) return;
    // 若價位距離目前價格在 45% 以內就畫在主圖上
    if (val >= quote.price * 0.55 && val <= quote.price * 1.45) {
      vals.push(val);
      refLevels.push({ val, color, label });
    }
  };
  maybeAddLevel(quote.buyPrice, '#1EC281', `買進限價 ${formatPrice(quote.buyPrice)}`);
  maybeAddLevel(quote.fairValue, '#E2B24E', `合理價 ${formatPrice(quote.fairValue)}`);
  maybeAddLevel(quote.avgCost, '#55A6E6', `持股均價 ${formatPrice(quote.avgCost)}`);

  const rawMin = Math.min(...vals);
  const rawMax = Math.max(...vals);
  const span = Math.max(rawMax - rawMin, quote.price * 0.02, 0.5);
  const minY = rawMin - span * 0.1;
  const maxY = rawMax + span * 0.1;

  const xOf = (i) => padL + (i / Math.max(pts.length - 1, 1)) * chartW;
  const yOf = (v) => padT + ((maxY - v) / (maxY - minY)) * chartH;

  // 格線與右側價格刻度
  ctx.strokeStyle = 'rgba(35, 53, 76, 0.55)';
  ctx.lineWidth = 1;
  ctx.font = '600 11px Outfit, monospace';
  ctx.fillStyle = '#7C8FA6';
  ctx.textAlign = 'left';

  const gridCount = 4;
  for (let i = 0; i <= gridCount; i += 1) {
    const v = maxY - (i / gridCount) * (maxY - minY);
    const y = yOf(v);
    ctx.beginPath();
    ctx.moveTo(padL, y);
    ctx.lineTo(width - padR, y);
    ctx.stroke();
    ctx.fillText(formatPrice(v), width - padR + 6, y + 4);
  }

  // 繪製三大實戰水平輔助線（買進價／合理價／均價）
  for (const lv of refLevels) {
    const y = yOf(lv.val);
    ctx.save();
    ctx.setLineDash([5, 4]);
    ctx.strokeStyle = lv.color;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(padL, y);
    ctx.lineTo(width - padR, y);
    ctx.stroke();
    ctx.restore();

    // 價位小標籤
    ctx.font = '700 10.5px "Noto Sans TC", sans-serif';
    const tw = ctx.measureText(lv.label).width + 10;
    const tagX = padL + 6;
    const tagY = Math.max(padT + 2, Math.min(padT + chartH - 18, y - 16));
    ctx.fillStyle = 'rgba(11, 20, 32, 0.88)';
    ctx.fillRect(tagX, tagY, tw, 16);
    ctx.strokeStyle = lv.color;
    ctx.lineWidth = 1;
    ctx.strokeRect(tagX, tagY, tw, 16);
    ctx.fillStyle = lv.color;
    ctx.fillText(lv.label, tagX + 5, tagY + 12);
  }

  // 主走勢區域填充（台股：漲用紅 #F05252、跌用綠 #1EC281）
  const isUp = quote.changePct >= 0;
  const lineColor = isUp ? '#F05252' : '#1EC281';
  const fillGrad = ctx.createLinearGradient(0, padT, 0, padT + chartH);
  fillGrad.addColorStop(0, isUp ? 'rgba(240, 82, 82, 0.28)' : 'rgba(30, 194, 129, 0.28)');
  fillGrad.addColorStop(1, 'rgba(12, 21, 33, 0.0)');

  ctx.beginPath();
  pts.forEach((p, idx) => {
    const x = xOf(idx);
    const y = yOf(p.close);
    if (idx === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.lineTo(xOf(pts.length - 1), padT + chartH);
  ctx.lineTo(xOf(0), padT + chartH);
  ctx.closePath();
  ctx.fillStyle = fillGrad;
  ctx.fill();

  // 收盤主折線
  ctx.beginPath();
  pts.forEach((p, idx) => {
    const x = xOf(idx);
    const y = yOf(p.close);
    if (idx === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.strokeStyle = lineColor;
  ctx.lineWidth = 2.4;
  ctx.stroke();

  // MA5 五日均線（暖金色）
  ctx.beginPath();
  let maStarted = false;
  for (let i = 4; i < pts.length; i += 1) {
    const avg5 = (pts[i].close + pts[i - 1].close + pts[i - 2].close + pts[i - 3].close + pts[i - 4].close) / 5;
    const x = xOf(i);
    const y = yOf(avg5);
    if (!maStarted) {
      ctx.moveTo(x, y);
      maStarted = true;
    } else {
      ctx.lineTo(x, y);
    }
  }
  ctx.strokeStyle = 'rgba(244, 206, 116, 0.85)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // 底部成交量柱狀圖（台股紅漲綠跌）
  const volTop = padT + chartH + 10;
  const maxVol = Math.max(...pts.map((p) => p.volume || 1), 1);
  const barW = Math.max(3, Math.floor((chartW / pts.length) * 0.62));
  pts.forEach((p, idx) => {
    const bh = Math.max(3, ((p.volume || 1) / maxVol) * (volH - 6));
    const x = xOf(idx) - barW / 2;
    const y = volTop + volH - bh;
    ctx.fillStyle = p.changePct >= 0 ? 'rgba(240, 82, 82, 0.55)' : 'rgba(30, 194, 129, 0.55)';
    ctx.fillRect(x, y, barW, bh);
  });

  // X 軸日期標籤（頭、中、尾）
  ctx.fillStyle = '#7C8FA6';
  ctx.font = '600 10.5px Outfit, sans-serif';
  ctx.textAlign = 'center';
  const tickIdxs = [0, Math.floor(pts.length * 0.33), Math.floor(pts.length * 0.66), pts.length - 1];
  for (const idx of tickIdxs) {
    ctx.fillText(pts[idx].label, xOf(idx), height - 8);
  }

  // 右端最新價格光點
  const lastIdx = pts.length - 1;
  const lx = xOf(lastIdx);
  const ly = yOf(pts[lastIdx].close);
  ctx.beginPath();
  ctx.arc(lx, ly, 4.5, 0, Math.PI * 2);
  ctx.fillStyle = lineColor;
  ctx.fill();
  ctx.strokeStyle = '#F2F5F8';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // 互動十字游標（Hover / Touch）
  const activeIdx = hoverIdx >= 0 && hoverIdx < pts.length ? hoverIdx : lastIdx;
  const ap = pts[activeIdx];
  if (hoverIdx >= 0 && hoverIdx < pts.length) {
    const hx = xOf(hoverIdx);
    const hy = yOf(ap.close);
    ctx.save();
    ctx.setLineDash([3, 3]);
    ctx.strokeStyle = 'rgba(244, 206, 116, 0.65)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(hx, padT);
    ctx.lineTo(hx, volTop + volH);
    ctx.moveTo(padL, hy);
    ctx.lineTo(width - padR, hy);
    ctx.stroke();
    ctx.restore();

    ctx.beginPath();
    ctx.arc(hx, hy, 5, 0, Math.PI * 2);
    ctx.fillStyle = '#F4CE74';
    ctx.fill();
  }

  // 左上即時資訊橫列
  const sign = ap.changePct >= 0 ? '+' : '';
  const modeTag = series.isRealHistory ? '證交所真實日線' : '以真實收盤價為錨點之30日位階走勢';
  ctx.textAlign = 'left';
  ctx.font = '700 11.5px "Noto Sans TC", Outfit, sans-serif';
  ctx.fillStyle = '#B8C4D2';
  ctx.fillText(`${ap.label}  價位 ${formatPrice(ap.close)} (${sign}${ap.changePct.toFixed(2)}%)   |   MA5 金線   |   ${modeTag}`, padL, 20);
}

export function formatPrice(n) {
  if (!Number.isFinite(n)) return '--';
  if (n >= 1000) return Math.round(n).toLocaleString('zh-TW');
  if (n >= 100) return n.toFixed(1);
  return n.toFixed(2);
}

/**
 * 產生台灣四大免費即時看盤深連結（一鍵直達該支股票！）
 */
export function getTaiwanExternalLinks(code) {
  const c = String(code || 'TAIEX').trim().toUpperCase();
  const isIndex = c === 'TAIEX';
  return [
    {
      label: '🟣 Yahoo 奇摩即時 K 線',
      url: isIndex
        ? 'https://tw.stock.yahoo.com/quote/%5ETWII'
        : `https://tw.stock.yahoo.com/quote/${encodeURIComponent(c)}.TW`
    },
    {
      label: '🔵 玩股網技術線圖',
      url: isIndex
        ? 'https://www.wantgoo.com/index/0000'
        : `https://www.wantgoo.com/stock/${encodeURIComponent(c)}/technical-chart`
    },
    {
      label: '🟢 Goodinfo! 財報／籌碼',
      url: isIndex
        ? 'https://goodinfo.tw/tw/ShowK_Chart.asp?STOCK_ID=%E5%8A%A0%E6%AC%8A%E6%8C%87%E6%95%B8'
        : `https://goodinfo.tw/tw/StockDetail.asp?STOCK_ID=${encodeURIComponent(c)}`
    },
    {
      label: '🟠 證交所官方報價',
      url: isIndex
        ? 'https://mis.twse.com.tw/stock/index.jsp'
        : `https://mis.twse.com.tw/stock/fibest.jsp?stock=${encodeURIComponent(c)}`
    }
  ];
}
