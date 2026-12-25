// 台股＆期貨精品操盤室 — 台股熱門標的、期貨規格、經典投資組合範本與即時大盤清單

export const FUTURES_SPECS = {
  TX: { code: 'TX', name: '大台指 (TX)', pointValue: 200, initMargin: 322000, maintMargin: 247000 },
  MTX: { code: 'MTX', name: '小台指 (MTX)', pointValue: 50, initMargin: 80500, maintMargin: 61750 },
  TMF: { code: 'TMF', name: '微台指 (TMF)', pointValue: 10, initMargin: 16100, maintMargin: 12350 }
};

// 熱門台股 ETF 與權值股快速參考清單（方便快速新增或換股試算）
// 價格為 2026-12-24 收盤參考（Finnhub），下單前請匯入真真最新資料檔，不要用範本價下單
export const POPULAR_TW_SECURITIES = [
  { code: '0050', name: '元大台灣50', type: 'ETF', price: 89.25, yieldPct: 2.8, divMonths: [1, 7] },
  { code: '006208', name: '富邦台50', type: 'ETF', price: 112, yieldPct: 2.7, divMonths: [7, 11] },
  { code: '00878', name: '國泰永續高股息', type: 'ETF', price: 27.71, yieldPct: 8.2, divMonths: [2, 5, 8, 11] },
  { code: '0056', name: '元大高股息', type: 'ETF', price: 44.76, yieldPct: 8.6, divMonths: [1, 4, 7, 10] },
  { code: '00919', name: '群益台灣精選高息', type: 'ETF', price: 23.6, yieldPct: 9.8, divMonths: [3, 6, 9, 12] },
  { code: '00713', name: '元大台灣高息低波', type: 'ETF', price: 57.8, yieldPct: 8.4, divMonths: [3, 6, 9, 12] },
  { code: '00929', name: '復華台灣科技優息', type: 'ETF', price: 18.8, yieldPct: 7.2, divMonths: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] },
  { code: '00679B', name: '元大美債20年', type: '債券ETF', price: 29.8, yieldPct: 4.5, divMonths: [2, 5, 8, 11] },
  { code: '2330', name: '台積電', type: '個股', price: 2120, yieldPct: 1.7, divMonths: [3, 6, 9, 12] },
  { code: '2317', name: '鴻海', type: '個股', price: 188, yieldPct: 3.1, divMonths: [7] },
  { code: '2454', name: '聯發科', type: '個股', price: 3515, yieldPct: 4.2, divMonths: [1, 7] },
  { code: '2881', name: '富邦金', type: '個股', price: 91, yieldPct: 3.8, divMonths: [8] },
  { code: '2891', name: '中信金', type: '個股', price: 56.4, yieldPct: 4.9, divMonths: [8] },
  { code: '2412', name: '中華電', type: '個股', price: 124, yieldPct: 3.9, divMonths: [8] }
];

export const PORTFOLIO_TEMPLATES = [
  {
    id: 'tpl_balanced_tx',
    name: '💼 主力實戰：市值＋高息＋微台',
    desc: '台積電＋0050 衝成長、00878＋0056 穩領現金流，搭配微台指波段操作示範',
    cash: 350000,
    goalAmount: 5000000,
    futuresAccountCash: 250000,
    txSpot: 38040,
    holdings: [
      { id: 'h1', code: '0050', name: '元大台灣50', type: 'ETF', shares: 3000, avgCost: 168, price: 196, yieldPct: 2.8, divMonths: [1, 7], buyPrice: 175, sellPrice: 225 },
      { id: 'h2', code: '00878', name: '國泰永續高股息', type: 'ETF', shares: 15000, avgCost: 21.4, price: 22.8, yieldPct: 8.2, divMonths: [2, 5, 8, 11], buyPrice: 21.0, sellPrice: 26.0 },
      { id: 'h3', code: '0056', name: '元大高股息', type: 'ETF', shares: 8000, avgCost: 35.8, price: 37.5, yieldPct: 8.6, divMonths: [1, 4, 7, 10], buyPrice: 34.5, sellPrice: 43.0 },
      { id: 'h4', code: '2330', name: '台積電', type: '個股', shares: 500, avgCost: 920, price: 1060, yieldPct: 1.7, divMonths: [3, 6, 9, 12], buyPrice: 950, sellPrice: 1200 }
    ],
    futures: [
      { id: 'f1', contract: 'TMF', dir: 'long', qty: 2, entry: 22950, stopLoss: 22650, takeProfit: 23600, note: '季線支撐波段多單' }
    ]
  },
  {
    id: 'tpl_monthly_div',
    name: '🧧 高股息月月配三本柱',
    desc: '0056 (1/4/7/10) + 00878 (2/5/8/11) + 00919 (3/6/9/12) 完美組出每月領息瀑布',
    cash: 200000,
    goalAmount: 5000000,
    futuresAccountCash: 0,
    txSpot: 38040,
    holdings: [
      { id: 'm1', code: '0056', name: '元大高股息', type: 'ETF', shares: 16000, avgCost: 36.2, price: 37.5, yieldPct: 8.6, divMonths: [1, 4, 7, 10], buyPrice: 34.0, sellPrice: 42.0 },
      { id: 'm2', code: '00878', name: '國泰永續高股息', type: 'ETF', shares: 25000, avgCost: 21.8, price: 22.8, yieldPct: 8.2, divMonths: [2, 5, 8, 11], buyPrice: 21.0, sellPrice: 25.5 },
      { id: 'm3', code: '00919', name: '群益台灣精選高息', type: 'ETF', shares: 24000, avgCost: 23.0, price: 23.6, yieldPct: 9.8, divMonths: [3, 6, 9, 12], buyPrice: 22.0, sellPrice: 27.0 }
    ],
    futures: []
  },
  {
    id: 'tpl_growth_king',
    name: '🚀 台股市值成長＋權值雙雄',
    desc: '專注長期資產倍增：0050 / 006208 搭配台積電、聯發科與小台順勢部位',
    cash: 300000,
    goalAmount: 8000000,
    futuresAccountCash: 300000,
    txSpot: 38040,
    holdings: [
      { id: 'g1', code: '0050', name: '元大台灣50', type: 'ETF', shares: 5000, avgCost: 172, price: 196, yieldPct: 2.8, divMonths: [1, 7], buyPrice: 175, sellPrice: 230 },
      { id: 'g2', code: '2330', name: '台積電', type: '個股', shares: 800, avgCost: 940, price: 1060, yieldPct: 1.7, divMonths: [3, 6, 9, 12], buyPrice: 960, sellPrice: 1250 },
      { id: 'g3', code: '2454', name: '聯發科', type: '個股', shares: 200, avgCost: 1280, price: 1380, yieldPct: 4.2, divMonths: [1, 7], buyPrice: 1220, sellPrice: 1600 }
    ],
    futures: [
      { id: 'gf1', contract: 'MTX', dir: 'long', qty: 1, entry: 23050, stopLoss: 22800, takeProfit: 23700, note: '突破前高順勢加碼' }
    ]
  },
  {
    id: 'tpl_empty',
    name: '✨ 全新空白操盤倉',
    desc: '乾乾淨淨從零開始，手動輸入你自己真實的持股、現金與期貨部位',
    cash: 100000,
    goalAmount: 3000000,
    futuresAccountCash: 0,
    txSpot: 38040,
    holdings: [],
    futures: []
  }
];

export const TRADINGVIEW_SYMBOLS = [
  { id: 'taiex', label: '🇹🇼 台灣加權指數', symbol: 'TWSE:TAIEX' },
  { id: '2330', label: '🔥 台積電 2330', symbol: 'TWSE:2330' },
  { id: '0050', label: '📈 元大台灣50', symbol: 'TWSE:0050' },
  { id: '00878', label: '🧧 國泰永續高股息', symbol: 'TWSE:00878' },
  { id: '0056', label: '💰 元大高股息', symbol: 'TWSE:0056' },
  { id: 'spx', label: '🇺🇸 S&P 500', symbol: 'FOREXCOM:SPXUSD' },
  { id: 'ndx', label: '💻 NASDAQ 100', symbol: 'FOREXCOM:NSXUSD' },
  { id: 'sox', label: '⚡ 費城半導體', symbol: 'NASDAQ:SOXX' },
  { id: 'usdtwd', label: '💵 美元／台幣', symbol: 'FX_IDC:USDTWD' }
];

export const DISCIPLINE_RULES = [
  '這筆進場是照計畫執行，而不是因為盤中情緒追漲／殺低？',
  '台指期貨／個股的「停損點位」與最大虧損金額已經算好了？',
  '期貨保證金維持率遠高於 200%（不重倉扛單、絕不凹單）？',
  '單一持股權重沒有超過自己設定的風險上限？',
  '買進的 ETF／個股符合目前大盤趨勢與自己的資產配置目標？',
  '投入的資金都是閒錢，不會影響緊急預備金與家庭開銷？'
];

// 5 大台股歷史崩盤與極端情境壓力測試預設
export const STRESS_SCENARIOS = [
  { id: 'dip10', label: '📉 健康修正 -10%', shock: -10, desc: '波段回測季線的常見修正幅度' },
  { id: 'yen15', label: '🌪️ 急殺洗盤 -15%', shock: -15, desc: '類似 2024/08 日圓套利急殺，考驗台指期維持率' },
  { id: 'bear25', label: '🐻 升息空頭 -25%', shock: -25, desc: '類似 2022 暴力升息空頭年，成長股回檔較深' },
  { id: 'covid30', label: '🦠 黑天鵝熔斷 -30%', shock: -30, desc: '類似 2020 疫情恐慌急崩，債券 ETF 具避險效果' },
  { id: 'crash45', label: '💥 極端海嘯 -45%', shock: -45, desc: '類似 2008 金融海嘯級生存底線壓力測試' }
];

// 近 8 年（2019-2026）台股半年度歷史週期報酬模型（含 2020 Q1 疫情急跌、2022 熊市、2024 AI 噴出）
// mkt: 大盤/0050含息, div: 高股息含息, eq: 權值成長股, bond: 長天期美債ETF, txWave: 台指期波段行情
export const HISTORICAL_TW_CYCLES = [
  { label: '19H1', mkt: 0.105, div: 0.082, eq: 0.130, bond: 0.075, txWave: 0.09 },
  { label: '19H2', mkt: 0.125, div: 0.095, eq: 0.185, bond: 0.052, txWave: 0.12 },
  { label: '20Q1', mkt: -0.185, div: -0.140, eq: -0.165, bond: 0.115, txWave: -0.21 },
  { label: '20H2', mkt: 0.420, div: 0.280, eq: 0.560, bond: -0.020, txWave: 0.38 },
  { label: '21H1', mkt: 0.165, div: 0.145, eq: 0.140, bond: -0.065, txWave: 0.15 },
  { label: '21H2', mkt: 0.072, div: 0.068, eq: 0.090, bond: 0.025, txWave: 0.06 },
  { label: '22H1', mkt: -0.175, div: -0.110, eq: -0.220, bond: -0.135, txWave: -0.19 },
  { label: '22H2', mkt: -0.055, div: -0.025, eq: -0.060, bond: -0.050, txWave: -0.07 },
  { label: '23H1', mkt: 0.185, div: 0.215, eq: 0.250, bond: 0.035, txWave: 0.17 },
  { label: '23H2', mkt: 0.078, div: 0.110, eq: 0.065, bond: 0.015, txWave: 0.07 },
  { label: '24H1', mkt: 0.240, div: 0.120, eq: 0.460, bond: -0.028, txWave: 0.23 },
  { label: '24H2', mkt: 0.052, div: 0.035, eq: 0.115, bond: 0.012, txWave: 0.04 },
  { label: '25H1', mkt: -0.065, div: -0.042, eq: -0.080, bond: 0.040, txWave: -0.08 },
  { label: '25H2', mkt: 0.160, div: 0.115, eq: 0.210, bond: 0.025, txWave: 0.15 },
  { label: '26H1', mkt: 0.068, div: 0.058, eq: 0.095, bond: 0.022, txWave: 0.06 },
  { label: '26H2', mkt: 0.055, div: 0.048, eq: 0.075, bond: 0.018, txWave: 0.05 }
];

export const BACKTEST_STRATEGIES = [
  { id: 'buyhold', name: '💎 目前組合：買進持有＋股息再投入', desc: '依目前組合的 ETF／個股／債券／現金比例，完整經歷 2019–2026 多空循環' },
  { id: 'dca', name: '📅 紀律定期定額 DCA（崩盤不停扣）', desc: '每半年固定投入 12 萬（約月投 2 萬）逢低累積更多股數' },
  { id: 'dipbuy', name: '🎯 空頭加碼法（大跌時期現金加倍買）', desc: '遇到市場下跌區間自動加倍投入備用現金，拉低持股均價' },
  { id: 'tx_hedged', name: '⚡ 組合＋台指期嚴守停損波段（風控版）', desc: '順勢加乘多頭報酬，遇急跌區間強制停損鎖住最大虧損' }
];

