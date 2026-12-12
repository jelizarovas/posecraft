const guards = new Image();
const kinds = ['wolves', 'slimes', 'beetles'];
let ready;

export function preloadGuards() {
  if (!ready) {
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
