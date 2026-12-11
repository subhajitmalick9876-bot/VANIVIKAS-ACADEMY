window.AcademyCharts = {
  drawMonthlyBarChart(canvas, labels, collectedData, expectedData, currency = '₹') {
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.parentElement.getBoundingClientRect();
    canvas.width = rect.width * dpr;
    canvas.height = rect.height * dpr;
    const ctx = canvas.getContext('2d');
    ctx.scale(dpr, dpr);

    const w = rect.width;
    const h = rect.height;
    ctx.clearRect(0, 0, w, h);

    const padLeft = 56, padRight = 18, padTop = 28, padBottom = 38;
    const plotW = w - padLeft - padRight;
    const plotH = h - padTop - padBottom;

    const maxVal = Math.max(100, ...collectedData, ...expectedData) * 1.15;

    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 1;
    ctx.fillStyle = '#64748B';
    ctx.font = '11px sans-serif';
    ctx.textAlign = 'right';

    for (let i = 0; i <= 4; i++) {
      const y = padTop + (plotH * i) / 4;
      const val = Math.round(maxVal * (1 - i / 4));
      ctx.beginPath();
      ctx.moveTo(padLeft, y);
      ctx.lineTo(w - padRight, y);
      ctx.stroke();
      ctx.fillText(currency + val.toLocaleString(), padLeft - 8, y + 4);
    }

    ctx.textAlign = 'left';
    ctx.fillStyle = '#CBD5E1';
    ctx.fillRect(padLeft, 6, 12, 12);
    ctx.fillStyle = '#0F172A';
    ctx.fillText('Expected', padLeft + 17, 16);

    ctx.fillStyle = '#0B192C';
    ctx.fillRect(padLeft + 88, 6, 12, 12);
    ctx.fillStyle = '#0F172A';
    ctx.fillText('Collected', padLeft + 105, 16);

    const groupW = plotW / labels.length;
    const barW = Math.max(6, Math.min(18, groupW * 0.34));

    labels.forEach((lbl, idx) => {
      const cx = padLeft + idx * groupW + groupW / 2;
      const expH = (expectedData[idx] / maxVal) * plotH;
      const colH = (collectedData[idx] / maxVal) * plotH;

      ctx.fillStyle = '#CBD5E1';
      ctx.fillRect(cx - barW - 1, padTop + plotH - expH, barW, expH);

      ctx.fillStyle = '#0B192C';
      ctx.fillRect(cx + 1, padTop + plotH - colH, barW, colH);

      if (colH > 3) {
        ctx.fillStyle = '#D4AF37';
        ctx.fillRect(cx + 1, padTop + plotH - colH, barW, 3);
      }

      ctx.fillStyle = '#334155';
      ctx.textAlign = 'center';
      ctx.font = '11px sans-serif';
      ctx.fillText(lbl, cx, h - 14);
    });
  },

  drawStatusDonutChart(canvas, paidCount, partialCount, unpaidCount) {
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.parentElement.getBoundingClientRect();
    canvas.width = rect.width * dpr;
    canvas.height = rect.height * dpr;
    const ctx = canvas.getContext('2d');
    ctx.scale(dpr, dpr);

    const w = rect.width;
    const h = rect.height;
    ctx.clearRect(0, 0, w, h);

    const total = paidCount + partialCount + unpaidCount;
    const cx = w * 0.34;
    const cy = h * 0.52;
    const radius = Math.min(w * 0.25, h * 0.38);

    const segments = [
      { label: 'Paid', value: paidCount, color: '#16A34A' },
      { label: 'Partial', value: partialCount, color: '#D4AF37' },
      { label: 'Unpaid', value: unpaidCount, color: '#DC2626' }
    ];

    if (total === 0) {
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 22;
      ctx.stroke();
    } else {
      let startAngle = -Math.PI / 2;
      segments.forEach((seg) => {
        if (seg.value <= 0) return;
        const sliceAngle = (seg.value / total) * Math.PI * 2;
        ctx.beginPath();
        ctx.arc(cx, cy, radius, startAngle, startAngle + sliceAngle);
        ctx.strokeStyle = seg.color;
        ctx.lineWidth = 24;
        ctx.stroke();
        startAngle += sliceAngle;
      });
    }

    ctx.fillStyle = '#0B192C';
    ctx.font = 'bold 18px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(String(total), cx, cy + 4);
    ctx.fillStyle = '#64748B';
    ctx.font = '11px sans-serif';
    ctx.fillText('Fee Entries', cx, cy + 20);

    const legX = w * 0.64;
    let legY = h * 0.32;
    segments.forEach((seg) => {
      ctx.fillStyle = seg.color;
      ctx.fillRect(legX, legY - 10, 14, 14);
      ctx.fillStyle = '#0F172A';
      ctx.font = 'bold 13px sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(`${seg.label}: ${seg.value}`, legX + 22, legY + 2);
      legY += 32;
    });
  }
};