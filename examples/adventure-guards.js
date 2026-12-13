let guards;
const kinds = ['wolves', 'highwayman', 'brigands'];
let ready;

export function preloadGuards() {
  if (!ready) {
    guards = new Image();
    guards.src = new URL('./guards/guards.webp', import.meta.url).href;
    ready = guards.decode().catch(error => {
      ready = undefined;
      throw error;
    });
  }
  return ready;
}

export function drawGuard(ctx, kind) {
  const index = kinds.indexOf(kind);
  if (index >= 0) ctx.drawImage(guards, index * 144, 0, 144, 150, -24, -44, 48, 50);
}

export function drawRaider(ctx, raid, bounds, badge, reduced) {
  const scale = bounds.width / 48;
  const moving = raid.phase === 'outbound' || raid.phase === 'return';
  const step = moving && !reduced ? Math.sin(raid.distance * Math.PI / .62) : 0;
  ctx.save();
  ctx.translate(bounds.x + bounds.width / 2, bounds.y + 44 * scale);
  ctx.scale(raid.right ? -scale : scale, scale);
  ctx.transform(1, 0, raid.phase === 'threat' ? .12 : step * .035, 1 - Math.abs(step) * .04, 0, 0);
  drawGuard(ctx, raid.camp.id);
  ctx.restore();
  ctx.save();
  ctx.beginPath();
  ctx.arc(bounds.x + 39 * scale, bounds.y + 9 * scale, 8 * scale, 0, 2 * Math.PI);
  ctx.clip();
  badge(ctx);
  ctx.restore();
}
