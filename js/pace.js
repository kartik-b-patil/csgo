/* Fuseline: how large the pictures are drawn. A picture has to be ready every sixtieth of a second.
   When the graphics chip needs all of that time, the next ones are drawn a little smaller at once;
   when there is room again, they grow back in small steps. */
'use strict';
(() => {
  /* Milliseconds of work on one picture: too long, nearly too long, what to aim for, and room to grow. A chip with little to do slows
     down by itself until it is busy for up to 95% of the time, so a long time alone does not mean much below that.
     LATE: seconds between two pictures, one was missed. */
  const OVER = 16.2, FULL = 15.6, GOAL = 12.5, ROOM = 14, LATE = 0.021, LEAST = 0.5, STEP = 0.04;
  const above = (L, n, t) => L.slice(-n).filter(v => v > t).length, mid = L => [...L].sort((a, b) => a - b)[L.length >> 1] || 0, mean = L => L.reduce((s, v) => s + v, 0) / L.length;

  class Pace {
    constructor() { this.part = 1; this.fresh(0); }
    /* Another scene: what was learned does not count any more. */
    fresh(now) { this.cap = 1; this.capT = this.offT = 0; this.off = 10; this.falls = []; this.upAt = -99; this.back = this.part; this.run = null; this.set(this.part, now, 0.5); }
    set(part, now, wait) { this.part = Math.min(1, Math.max(LEAST, Math.round(part * 100) / 100)); this.ms = []; this.gaps = []; this.upT = now + wait; this.tryT = now + 7; return this.part; }
    /* Once for every picture: seconds since the last one, what the chip took for earlier ones ({ ms, part } each, none if the browser does not tell) and the time. Gives how much of the full width and height to draw. */
    next(dt, took, now) {
      if (dt > 0.25) return this.set(this.part, now, 0.5); // the page was away
      for (const t of took) if (t.part === this.part && t.ms > 0) this.ms.push(t.ms); if (this.ms.length > 8) this.ms.splice(0, this.ms.length - 8); this.gaps.push(dt); if (this.gaps.length > 48) this.gaps.shift();
      const { ms, gaps, run } = this, m = mid(ms), n = gaps.length, late = above(gaps, 48, LATE), slow = n > 11 && (late > 4 || above(gaps, 24, LATE) > 3);
      if (now > this.offT && this.part > LEAST) {
        if (above(ms, 4, OVER) > 2 || above(ms, 8, FULL) > 6) return this.lower(Math.min(0.95, Math.max(0.7, Math.sqrt(GOAL / mid(ms.slice(-4))))), now, late > 1);
        if (slow && (!m || m > 5)) return this.lower(0.8, now, true);
      }
      if (n < 24) return this.part;
      if (run && !slow && n > 47) { this.run = null; this.off = 10; } else if (run && slow && this.part === LEAST) { // still late: did it help at all? If not, something else is slow, or the browser shows fewer pictures by choice
        this.run = null; if (mean(gaps) > run.gap * 0.9) { this.offT = now + (this.off = Math.min(240, this.off * 2)); return this.set(run.part, now, 1); }
      }
      if (this.part < 1 && n > 47 && !late && now > this.upT && (!m || m < ROOM || now > this.tryT)) { const to = Math.min(1, this.part + STEP, now < this.capT ? this.cap : 1); if (to > this.part) { this.back = this.part; this.upAt = now; return this.set(to, now, 0.6); } }
      return this.part;
    }
    /* One step down. For a while it does not grow back to where it was too much, and for longer each time that happens within a minute. */
    lower(k, now, late) {
      const again = now - this.upAt < 3, F = this.falls = this.falls.filter(t => now - t < 60); if (late && !this.run) this.run = { part: this.part, gap: mean(this.gaps) };
      if (!F.length || now - F.at(-1) > 2) F.push(now); this.cap = Math.max(LEAST, again ? this.back : this.part - 0.06); this.capT = now + Math.min(60, 2.5 * 2 ** F.length);
      this.upAt = -99; return this.set(again && k > 0.8 ? this.back : this.part * k, now, 1);
    }
  }
  Object.assign(FL, { Pace });
})();
