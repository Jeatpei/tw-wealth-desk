// 台股＆期貨精品操盤室 — 台股熱門標的、期貨規格、經典投資組合範本與即時大盤清單

export const FUTURES_SPECS = {
  TX: { code: 'TX', name: '大台指 (TX)', pointValue: 200, initMargin: 322000, maintMargin: 247000 },
  MTX: { code: 'MTX', name: '小台指 (MTX)', pointValue: 50, initMargin: 80500, maintMargin: 61750 },
  TMF: { code: 'TMF', name: '微台指 (TMF)', pointValue: 10, initMargin: 16100, maintMargin: 12350 }
};

// 熱門台股 ETF 與權值股快速參考清單（方便快速新增或換股試算）
export const POPULAR_TW_SECURITIES = [
  { code: '0050', name: '元大台灣50', type: 'ETF', price: 196, yieldPct: 2.8, divMonths: [1, 7] },
  { code: '006208', name: '富邦台50', type: 'ETF', price: 112, yieldPct: 2.7, divMonths: [7, 11] },
  { code: '00878', name: '國泰永續高股息', type: 'ETF', price: 22.8, yieldPct: 8.2, divMonths: [2, 5, 8, 11] },
  { code: '0056', name: '元大高股息', type: 'ETF', price: 37.5, yieldPct: 8.6, divMonths: [1, 4, 7, 10] },
  { code: '00919', name: '群益台灣精選高息', type: 'ETF', price: 23.6, yieldPct: 9.8, divMonths: [3, 6, 9, 12] },
  { code: '00713', name: '元大台灣高息低波', type: 'ETF', price: 54.5, yieldPct: 8.4, divMonths: [3, 6, 9, 12] },
  { code: '00929', name: '復華台灣科技優息', type: 'ETF', price: 18.8, yieldPct: 7.2, divMonths: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] },
  { code: '00679B', name: '元大美債20年', type: '債券ETF', price: 29.8, yieldPct: 4.5, divMonths: [2, 5, 8, 11] },
  { code: '2330', name: '台積電', type: '個股', price: 1060, yieldPct: 1.7, divMonths: [3, 6, 9, 12] },
  { code: '2317', name: '鴻海', type: '個股', price: 188, yieldPct: 3.1, divMonths: [7] },
  { code: '2454', name: '聯發科', type: '個股', price: 1380, yieldPct: 4.2, divMonths: [1, 7] },
  { code: '2881', name: '富邦金', type: '個股', price: 91, yieldPct: 3.8, divMonths: [8] },
  { code: '2891', name: '中信金', type: '個股', price: 39.5, yieldPct: 4.9, divMonths: [8] },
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
    txSpot: 23200,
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
    txSpot: 23200,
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
    txSpot: 23200,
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
    txSpot: 23200,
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
