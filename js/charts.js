// 高質感金融 Canvas 圖表模組（資產配置環形圖、12 個月股息瀑布柱狀圖、複利滾雪球曲線）

function setupCanvas(canvas, cssW, cssH) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.max(180, cssW || canvas.clientWidth || 320);
  const h = Math.max(160, cssH || canvas.clientHeight || 220);
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  return { ctx, w, h };
}

export function drawDonutChart(canvas, segments, centerTop, centerSub) {
  const { ctx, w, h } = setupCanvas(canvas, 210, 210);
  const cx = w / 2;
  const cy = h / 2;
  const radius = Math.min(w, h) / 2 - 14;
  const lineWidth = 24;

  const total = segments.reduce((sum, s) => sum + Math.max(0, s.value), 0);

  if (total <= 0) {
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.strokeStyle = '#23354C';
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  } else {
    let start = -Math.PI / 2;
    segments.forEach((seg) => {
      if (seg.value <= 0) return;
      const slice = (seg.value / total) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(cx, cy, radius, start, start + slice - 0.025);
      ctx.strokeStyle = seg.color;
      ctx.lineWidth = lineWidth;
      ctx.lineCap = 'butt';
      ctx.stroke();
      start += slice;
    });
  }

  ctx.textAlign = 'center';
  ctx.fillStyle = '#7C8FA6';
  ctx.font = '700 11px "Noto Sans TC", sans-serif';
  ctx.fillText(centerTop, cx, cy - 8);

  ctx.fillStyle = '#F4CE74';
  ctx.font = '900 15px "Outfit", "Noto Sans TC", sans-serif';
  ctx.fillText(centerSub, cx, cy + 14);
}

export function drawDividendBarChart(canvas, monthlyValues) {
  const { ctx, w, h } = setupCanvas(canvas, canvas.clientWidth || 560, 240);
  const padL = 52;
  const padR = 14;
  const padT = 26;
  const padB = 30;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const maxVal = Math.max(1000, ...monthlyValues) * 1.18;

  // Grid hairlines
  ctx.strokeStyle = 'rgba(124, 143, 166, 0.16)';
  ctx.lineWidth = 1;
  ctx.fillStyle = '#7C8FA6';
  ctx.font = '700 10.5px "Outfit", sans-serif';
  ctx.textAlign = 'right';

  for (let i = 0; i <= 4; i++) {
    const y = padT + plotH - (plotH * i) / 4;
    ctx.beginPath();
    ctx.moveTo(padL, y);
    ctx.lineTo(w - padR, y);
    ctx.stroke();
    const labelVal = Math.round((maxVal * i) / 4);
    const labelStr = labelVal >= 10000 ? `${(labelVal / 10000).toFixed(1)}萬` : `${labelVal}`;
    ctx.fillText(labelStr, padL - 7, y + 4);
  }

  // Bars
  const slot = plotW / 12;
  const barW = Math.max(10, Math.min(28, slot * 0.58));

  monthlyValues.forEach((val, idx) => {
    const bh = (val / maxVal) * plotH;
    const x = padL + idx * slot + (slot - barW) / 2;
    const y = padT + plotH - bh;

    const grad = ctx.createLinearGradient(0, y, 0, padT + plotH);
    grad.addColorStop(0, '#F4CE74');
    grad.addColorStop(1, '#B88424');
    ctx.fillStyle = val > 0 ? grad : 'rgba(35, 53, 76, 0.45)';
    ctx.beginPath();
    ctx.roundRect(x, y, barW, Math.max(2, bh), [5, 5, 0, 0]);
    ctx.fill();

    // Month label
    ctx.fillStyle = '#B8C4D2';
    ctx.font = '700 11px "Outfit", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`${idx + 1}月`, x + barW / 2, h - 10);

    // Value label on top
    if (val > 0 && slot >= 34) {
      ctx.fillStyle = '#F4CE74';
      ctx.font = '800 9.5px "Outfit", sans-serif';
      const txt = val >= 10000 ? `${(val / 10000).toFixed(1)}萬` : `${Math.round(val / 1000)}k`;
      ctx.fillText(txt, x + barW / 2, y - 5);
    }
  });
}

export function drawCompoundCurve(canvas, points) {
  const { ctx, w, h } = setupCanvas(canvas, canvas.clientWidth || 560, 240);
  const padL = 56;
  const padR = 16;
  const padT = 20;
  const padB = 30;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const maxTotal = Math.max(100000, ...points.map((p) => p.total)) * 1.1;

  // Grid
  ctx.strokeStyle = 'rgba(124, 143, 166, 0.16)';
  ctx.lineWidth = 1;
  ctx.fillStyle = '#7C8FA6';
  ctx.font = '700 10.5px "Outfit", sans-serif';
  ctx.textAlign = 'right';
  for (let i = 0; i <= 4; i++) {
    const y = padT + plotH - (plotH * i) / 4;
    ctx.beginPath();
    ctx.moveTo(padL, y);
    ctx.lineTo(w - padR, y);
    ctx.stroke();
    const v = Math.round((maxTotal * i) / 4);
    ctx.fillText(`${Math.round(v / 10000)}萬`, padL - 7, y + 4);
  }

  const n = points.length;
  if (n < 2) return;

  const xOf = (i) => padL + (i / (n - 1)) * plotW;
  const yOf = (val) => padT + plotH - (val / maxTotal) * plotH;

  // Area under total curve
  const grad = ctx.createLinearGradient(0, padT, 0, padT + plotH);
  grad.addColorStop(0, 'rgba(226, 178, 78, 0.34)');
  grad.addColorStop(1, 'rgba(226, 178, 78, 0.02)');
  ctx.beginPath();
  ctx.moveTo(xOf(0), padT + plotH);
  points.forEach((p, i) => ctx.lineTo(xOf(i), yOf(p.total)));
  ctx.lineTo(xOf(n - 1), padT + plotH);
  ctx.closePath();
  ctx.fillStyle = grad;
  ctx.fill();

  // Principal dashed line
  ctx.beginPath();
  points.forEach((p, i) => {
    if (i === 0) ctx.moveTo(xOf(i), yOf(p.principal));
    else ctx.lineTo(xOf(i), yOf(p.principal));
  });
  ctx.strokeStyle = '#55A6E6';
  ctx.lineWidth = 2;
  ctx.setLineDash([5, 4]);
  ctx.stroke();
  ctx.setLineDash([]);

  // Total asset line
  ctx.beginPath();
  points.forEach((p, i) => {
    if (i === 0) ctx.moveTo(xOf(i), yOf(p.total));
    else ctx.lineTo(xOf(i), yOf(p.total));
  });
  ctx.strokeStyle = '#F4CE74';
  ctx.lineWidth = 3;
  ctx.stroke();

  // X-axis year ticks
  ctx.fillStyle = '#B8C4D2';
  ctx.font = '700 10.5px "Outfit", sans-serif';
  ctx.textAlign = 'center';
  const step = Math.max(1, Math.ceil((n - 1) / 6));
  for (let i = 0; i < n; i += step) {
    ctx.fillText(`第${points[i].year}年`, xOf(i), h - 10);
  }
  ctx.fillText(`第${points[n - 1].year}年`, xOf(n - 1), h - 10);
}

// 情境壓力測試曲線（大盤漲跌幅 -45% ~ +25% 對應總淨值與期貨安全線）
export function drawStressCurve(canvas, points, currentShock) {
  const { ctx, w, h } = setupCanvas(canvas, canvas.clientWidth || 560, 235);
  const padL = 56;
  const padR = 16;
  const padT = 22;
  const padB = 30;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const vals = points.map((p) => p.netWorth);
  const minV = Math.min(...vals) * 0.92;
  const maxV = Math.max(...vals, 100000) * 1.06;
  const span = Math.max(1, maxV - minV);

  const xOf = (i) => padL + (i / (points.length - 1)) * plotW;
  const yOf = (v) => padT + plotH - ((v - minV) / span) * plotH;

  // Grid
  ctx.strokeStyle = 'rgba(124, 143, 166, 0.16)';
  ctx.lineWidth = 1;
  ctx.fillStyle = '#7C8FA6';
  ctx.font = '700 10.5px "Outfit", sans-serif';
  ctx.textAlign = 'right';
  for (let i = 0; i <= 4; i++) {
    const v = minV + (span * i) / 4;
    const y = yOf(v);
    ctx.beginPath();
    ctx.moveTo(padL, y);
    ctx.lineTo(w - padR, y);
    ctx.stroke();
    ctx.fillText(`${Math.round(v / 10000)}萬`, padL - 7, y + 4);
  }

  // Danger background zone where futures maintRatio < 100%
  points.forEach((p, i) => {
    if (p.marginDanger) {
      const x1 = i === 0 ? padL : (xOf(i - 1) + xOf(i)) / 2;
      const x2 = i === points.length - 1 ? w - padR : (xOf(i) + xOf(i + 1)) / 2;
      ctx.fillStyle = 'rgba(240, 82, 82, 0.14)';
      ctx.fillRect(x1, padT, x2 - x1, plotH);
    }
  });

  // Net worth line
  ctx.beginPath();
  points.forEach((p, i) => {
    if (i === 0) ctx.moveTo(xOf(i), yOf(p.netWorth));
    else ctx.lineTo(xOf(i), yOf(p.netWorth));
  });
  ctx.strokeStyle = '#F4CE74';
  ctx.lineWidth = 3;
  ctx.stroke();

  // Active shock vertical marker
  let closestIdx = 0;
  let bestDiff = 999;
  points.forEach((p, i) => {
    const d = Math.abs(p.shock - currentShock);
    if (d < bestDiff) {
      bestDiff = d;
      closestIdx = i;
    }
  });
  const cx = xOf(closestIdx);
  const cy = yOf(points[closestIdx].netWorth);
  ctx.beginPath();
  ctx.moveTo(cx, padT);
  ctx.lineTo(cx, padT + plotH);
  ctx.strokeStyle = currentShock < 0 ? '#1EC281' : '#F05252';
  ctx.lineWidth = 1.6;
  ctx.setLineDash([4, 4]);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.beginPath();
  ctx.arc(cx, cy, 5.5, 0, Math.PI * 2);
  ctx.fillStyle = currentShock < 0 ? '#1EC281' : '#F05252';
  ctx.fill();
  ctx.strokeStyle = '#091019';
  ctx.lineWidth = 2;
  ctx.stroke();

  // X-axis shock ticks
  ctx.fillStyle = '#B8C4D2';
  ctx.font = '700 10.5px "Outfit", sans-serif';
  ctx.textAlign = 'center';
  points.forEach((p, i) => {
    if (i % 2 === 0 || i === points.length - 1) {
      ctx.fillText(`${p.shock > 0 ? '+' : ''}${p.shock}%`, xOf(i), h - 10);
    }
  });
}

// 8 年歷史回測曲線（你的策略暖金實線 vs 大盤 0050 基準天藍虛線）
export function drawBacktestChart(canvas, series) {
  const { ctx, w, h } = setupCanvas(canvas, canvas.clientWidth || 560, 240);
  const padL = 56;
  const padR = 16;
  const padT = 22;
  const padB = 30;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const allVals = series.flatMap((s) => [s.strategy, s.benchmark]);
  const minV = Math.min(...allVals) * 0.9;
  const maxV = Math.max(...allVals, 100000) * 1.08;
  const span = Math.max(1, maxV - minV);

  const xOf = (i) => padL + (i / (series.length - 1)) * plotW;
  const yOf = (v) => padT + plotH - ((v - minV) / span) * plotH;

  // Grid
  ctx.strokeStyle = 'rgba(124, 143, 166, 0.16)';
  ctx.lineWidth = 1;
  ctx.fillStyle = '#7C8FA6';
  ctx.font = '700 10.5px "Outfit", sans-serif';
  ctx.textAlign = 'right';
  for (let i = 0; i <= 4; i++) {
    const v = minV + (span * i) / 4;
    const y = yOf(v);
    ctx.beginPath();
    ctx.moveTo(padL, y);
    ctx.lineTo(w - padR, y);
    ctx.stroke();
    ctx.fillText(`${Math.round(v / 10000)}萬`, padL - 7, y + 4);
  }

  // Fill under strategy curve
  const grad = ctx.createLinearGradient(0, padT, 0, padT + plotH);
  grad.addColorStop(0, 'rgba(226, 178, 78, 0.30)');
  grad.addColorStop(1, 'rgba(226, 178, 78, 0.02)');
  ctx.beginPath();
  ctx.moveTo(xOf(0), padT + plotH);
  series.forEach((s, i) => ctx.lineTo(xOf(i), yOf(s.strategy)));
  ctx.lineTo(xOf(series.length - 1), padT + plotH);
  ctx.closePath();
  ctx.fillStyle = grad;
  ctx.fill();

  // Benchmark dashed sky line (0050)
  ctx.beginPath();
  series.forEach((s, i) => {
    if (i === 0) ctx.moveTo(xOf(i), yOf(s.benchmark));
    else ctx.lineTo(xOf(i), yOf(s.benchmark));
  });
  ctx.strokeStyle = '#55A6E6';
  ctx.lineWidth = 2;
  ctx.setLineDash([5, 4]);
  ctx.stroke();
  ctx.setLineDash([]);

  // Strategy solid gold line
  ctx.beginPath();
  series.forEach((s, i) => {
    if (i === 0) ctx.moveTo(xOf(i), yOf(s.strategy));
    else ctx.lineTo(xOf(i), yOf(s.strategy));
  });
  ctx.strokeStyle = '#F4CE74';
  ctx.lineWidth = 3;
  ctx.stroke();

  // X-axis period labels
  ctx.fillStyle = '#B8C4D2';
  ctx.font = '700 10px "Outfit", sans-serif';
  ctx.textAlign = 'center';
  series.forEach((s, i) => {
    if (i % 3 === 0 || i === series.length - 1) {
      ctx.fillText(s.label, xOf(i), h - 10);
    }
  });
}

