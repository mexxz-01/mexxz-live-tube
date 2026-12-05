/**
 * High-DPI Canvas live subscriber growth chart with hover inspection.
 */

export class LiveChart {
  constructor(canvas, tooltipEl) {
    this.canvas = canvas;
    this.tooltipEl = tooltipEl;
    this.ctx = canvas.getContext('2d');
    this.points = [];
    this.hoverIndex = null;

    this.resizeObserver = new ResizeObserver(() => this.draw());
    this.resizeObserver.observe(canvas.parentElement || canvas);

    canvas.addEventListener('mousemove', (e) => this.handleMouseMove(e));
    canvas.addEventListener('mouseleave', () => {
      this.hoverIndex = null;
      if (this.tooltipEl) this.tooltipEl.hidden = true;
      this.draw();
    });
  }

  setPoints(points) {
    this.points = points || [];
    this.draw();
  }

  handleMouseMove(e) {
    if (!this.points.length) return;
    const rect = this.canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const padLeft = 58;
    const padRight = 18;
    const plotW = Math.max(1, rect.width - padLeft - padRight);
    const ratio = Math.max(0, Math.min(1, (x - padLeft) / plotW));
    const idx = Math.round(ratio * (this.points.length - 1));
    this.hoverIndex = Math.max(0, Math.min(this.points.length - 1, idx));
    this.draw();

    if (this.tooltipEl && this.points[this.hoverIndex]) {
      const pt = this.points[this.hoverIndex];
      const timeStr = new Date(pt.ts).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      });
      this.tooltipEl.innerHTML = `<strong>${pt.count.toLocaleString('en-US')}</strong><span>${timeStr}</span>`;
      this.tooltipEl.hidden = false;
      const tipX = Math.min(rect.width - 135, Math.max(12, e.clientX - rect.left + 12));
      const tipY = Math.max(8, e.clientY - rect.top - 36);
      this.tooltipEl.style.left = `${tipX}px`;
      this.tooltipEl.style.top = `${tipY}px`;
    }
  }

  draw() {
    const canvas = this.canvas;
    const parent = canvas.parentElement;
    if (!parent) return;

    const dpr = window.devicePixelRatio || 1;
    const width = parent.clientWidth || 600;
    const height = parent.clientHeight || 220;

    if (canvas.width !== Math.floor(width * dpr) || canvas.height !== Math.floor(height * dpr)) {
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
    }

    const ctx = this.ctx;
    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, width, height);

    const pad = { top: 18, right: 18, bottom: 28, left: 58 };
    const plotW = Math.max(20, width - pad.left - pad.right);
    const plotH = Math.max(20, height - pad.top - pad.bottom);

    if (this.points.length < 2) {
      ctx.fillStyle = 'rgba(148, 163, 184, 0.7)';
      ctx.font = '13px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('Collecting live data points...', width / 2, height / 2);
      ctx.restore();
      return;
    }

    const counts = this.points.map((p) => p.count);
    let minVal = Math.min(...counts);
    let maxVal = Math.max(...counts);
    if (minVal === maxVal) {
      minVal = Math.max(0, minVal - 5);
      maxVal = maxVal + 5;
    } else {
      const span = maxVal - minVal;
      minVal = Math.max(0, Math.floor(minVal - span * 0.15));
      maxVal = Math.ceil(maxVal + span * 0.15);
    }
    const range = Math.max(1, maxVal - minVal);

    // Horizontal grid lines + Y labels
    const ticks = 4;
    ctx.font = '11px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';

    for (let i = 0; i <= ticks; i += 1) {
      const ratio = i / ticks;
      const y = pad.top + plotH - ratio * plotH;
      const val = Math.round(minVal + ratio * range);

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.06)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(pad.left, y);
      ctx.lineTo(pad.left + plotW, y);
      ctx.stroke();

      ctx.fillStyle = 'rgba(148, 163, 184, 0.8)';
      ctx.fillText(this.formatAxis(val), pad.left - 8, y);
    }

    // X-axis start/mid/end time labels
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    [0, Math.floor((this.points.length - 1) / 2), this.points.length - 1].forEach((idx) => {
      const pt = this.points[idx];
      if (!pt) return;
      const x = pad.left + (idx / (this.points.length - 1)) * plotW;
      const label = new Date(pt.ts).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      });
      ctx.fillStyle = 'rgba(148, 163, 184, 0.68)';
      ctx.fillText(label, x, pad.top + plotH + 8);
    });

    const coords = this.points.map((pt, idx) => {
      const x = pad.left + (idx / (this.points.length - 1)) * plotW;
      const y = pad.top + plotH - ((pt.count - minVal) / range) * plotH;
      return { x, y };
    });

    // Area gradient
    const grad = ctx.createLinearGradient(0, pad.top, 0, pad.top + plotH);
    grad.addColorStop(0, 'rgba(255, 46, 76, 0.34)');
    grad.addColorStop(1, 'rgba(255, 46, 76, 0.01)');

    ctx.beginPath();
    ctx.moveTo(coords[0].x, pad.top + plotH);
    coords.forEach((c) => ctx.lineTo(c.x, c.y));
    ctx.lineTo(coords[coords.length - 1].x, pad.top + plotH);
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();

    // Line stroke
    ctx.beginPath();
    coords.forEach((c, i) => {
      if (i === 0) ctx.moveTo(c.x, c.y);
      else ctx.lineTo(c.x, c.y);
    });
    ctx.strokeStyle = '#ff2e4c';
    ctx.lineWidth = 2.4;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.stroke();

    // Active latest point glow
    const last = coords[coords.length - 1];
    ctx.beginPath();
    ctx.arc(last.x, last.y, 4.2, 0, Math.PI * 2);
    ctx.fillStyle = '#ff2e4c';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(last.x, last.y, 8, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 46, 76, 0.25)';
    ctx.fill();

    // Hover crosshair
    if (this.hoverIndex !== null && coords[this.hoverIndex]) {
      const h = coords[this.hoverIndex];
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(h.x, pad.top);
      ctx.lineTo(h.x, pad.top + plotH);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.beginPath();
      ctx.arc(h.x, h.y, 5, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#ff2e4c';
      ctx.stroke();
    }

    ctx.restore();
  }

  formatAxis(val) {
    if (val >= 1_000_000) return `${(val / 1_000_000).toFixed(2)}M`;
    if (val >= 10_000) return `${(val / 1_000).toFixed(1)}K`;
    return val.toLocaleString('en-US');
  }
}
