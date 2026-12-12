const columns = { gold: 0, wood: 1, stone: 2 };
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
  ctx.drawImage(atlas, columns[kind] * 144, 0, 144, 150, -24, -44, 48, 50);
}

export function drawSupplyIcon(ctx, kind) {
  ctx.drawImage(atlas, columns[kind] * 72, 150, 72, 72, 0, 0, 24, 24);
}
