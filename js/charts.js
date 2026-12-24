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
