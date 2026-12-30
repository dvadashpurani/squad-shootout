// Confetti on a see-through canvas. It only runs while something is falling, and not at all for people who ask for less motion.
export const calm = matchMedia("(prefers-reduced-motion: reduce)");

export function confetti(host) {
  const c = document.createElement("canvas"), g = c.getContext("2d"); c.className = "fx"; c.setAttribute("aria-hidden", "true"); host.append(c);
  let bits = [], raf = 0, last = 0, unit = 1;
  function frame(now) {
    const dt = Math.min(50, now - last || 16) / 1000; last = now;
    g.clearRect(0, 0, c.width, c.height);
    bits = bits.filter(b => (b.life -= dt) > 0 && b.y < c.height + 30);
    for (const b of bits) {
      b.vy += 620 * unit * dt; const drag = Math.exp(-dt * 1.9); b.vx *= drag; b.vy *= drag; b.x += b.vx * dt; b.y += b.vy * dt; b.a += b.spin * dt;
      g.save(); g.globalAlpha = Math.min(1, b.life * 2); g.translate(b.x, b.y);
      if (b.emoji) { g.rotate(Math.sin(b.a) * 0.4); g.font = `${b.size * 3}px sans-serif`; g.textAlign = "center"; g.fillText(b.emoji, 0, 0); }
      else { g.rotate(b.a); g.scale(1, Math.abs(Math.cos(b.a * 1.7)) + 0.15); g.fillStyle = b.colour; g.fillRect(-b.size / 2, -b.size / 3, b.size, b.size * 0.66); }
      g.restore();
    }
    raf = bits.length ? requestAnimationFrame(frame) : 0;
  }
  function add(n, make) {
    if (calm.matches || document.hidden) return;
    const k = Math.min(2, devicePixelRatio || 1), w = Math.round(host.clientWidth * k), h = Math.round(host.clientHeight * k);
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    unit = w / 800;
    for (let i = 0; i < n && bits.length < 260; i++) bits.push({ a: Math.random() * 6, spin: (Math.random() - 0.5) * 14, size: (7 + Math.random() * 7) * Math.max(unit, 0.8 * k), life: 1.6 + Math.random() * 1.2, ...make(i, w, h) });
    if (!raf) { last = 0; raf = requestAnimationFrame(frame); }
  }
  const any = list => list[Math.floor(Math.random() * list.length)];
  return {
    // x and y run from 0 to 1 across the host.
    burst(x, y, colours, emoji = "", n = 90) {
      add(n, (i, w, h) => { const a = Math.random() * Math.PI * 2, v = (120 + Math.random() * 520) * unit; return { x: x * w, y: y * h, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 260 * unit, colour: any(colours), emoji: emoji && i % 11 === 0 ? emoji : "" }; });
    },
    rain(colours, n = 160) {
      add(n, (i, w, h) => ({ x: Math.random() * w, y: -Math.random() * h * 0.9, vx: (Math.random() - 0.5) * 90 * unit, vy: 90 * unit, life: 3 + Math.random() * 2, colour: any(colours) }));
    },
    clear() { bits = []; }, // the next frame wipes the canvas
    stop() { cancelAnimationFrame(raf); raf = 0; bits = []; },
  };
}
