/**
 * Smooth vertical rolling odometer digit renderer.
 */

export class OdometerDisplay {
  constructor(container) {
    this.container = container;
    this.currentValue = null;
    this.slots = [];
  }

  setValue(value, direction = 0) {
    const safeVal = Math.max(0, Math.floor(Number(value) || 0));
    const formatted = safeVal.toLocaleString('en-US');

    // Rebuild slots if string length or comma placement changed
    const chars = formatted.split('');
    const needsRebuild =
      this.slots.length !== chars.length ||
      chars.some((ch, idx) => {
        const isDigit = ch >= '0' && ch <= '9';
        return this.slots[idx]?.isDigit !== isDigit;
      });

    if (needsRebuild) {
      this.container.innerHTML = '';
      this.slots = chars.map((ch) => {
        const isDigit = ch >= '0' && ch <= '9';
        if (!isDigit) {
          const sep = document.createElement('span');
          sep.className = 'odo-sep';
          sep.textContent = ch;
          this.container.appendChild(sep);
          return { isDigit: false, el: sep, value: ch };
        }

        const windowEl = document.createElement('span');
        windowEl.className = 'odo-digit-window';

        const strip = document.createElement('span');
        strip.className = 'odo-digit-strip';
        for (let d = 0; d <= 9; d += 1) {
          const cell = document.createElement('span');
          cell.className = 'odo-digit-cell';
          cell.textContent = String(d);
          strip.appendChild(cell);
        }
        windowEl.appendChild(strip);
        this.container.appendChild(windowEl);
        return { isDigit: true, el: strip, digit: Number(ch) };
      });
    }

    // Apply digit transforms cleanly on next animation frame when rebuilt
    const applyPositions = () => {
      chars.forEach((ch, idx) => {
        const slot = this.slots[idx];
        if (!slot) return;
        if (slot.isDigit) {
          const d = Number(ch);
          slot.digit = d;
          slot.el.style.transform = `translateY(-${d * 10}%)`;
        } else {
          slot.el.textContent = ch;
        }
      });
    };

    if (needsRebuild) {
      requestAnimationFrame(applyPositions);
    } else {
      applyPositions();
    }

    if (this.currentValue !== null && direction !== 0) {
      this.container.classList.remove('pulse-up', 'pulse-down');
      // Force reflow for re-triggering pulse animation
      void this.container.offsetWidth;
      this.container.classList.add(direction > 0 ? 'pulse-up' : 'pulse-down');
    }

    this.currentValue = safeVal;
  }
}
