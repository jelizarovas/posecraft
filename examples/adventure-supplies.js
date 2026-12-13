const columns = { gold: 0, wood: 1, stone: 2, power: 3 };
let atlas;
let loading;

export function preloadSupplies() {
  if (!loading) {
    const image = new Image();
    image.src = new URL('./supplies/piles.webp', import.meta.url).href;
    loading = image.decode().then(() => {
      atlas = image;
    }).catch(error => {
      loading = undefined;
      throw error;
    });
  }
  return loading;
}

export function drawSupply(ctx, kind) {
  ctx.drawImage(atlas, columns[kind] * 96, 0, 96, 96, -16, -26, 32, 32);
}

export function drawSupplyIcon(ctx, kind) {
  ctx.drawImage(atlas, columns[kind] * 72, 96, 72, 72, 0, 0, 24, 24);
}
