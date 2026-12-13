const firstFrame = { wood: -1, grain: 2, beer: 5, laundry: 9 };
let atlas;
let loading;

export function preloadGoods() {
  if (!loading) {
    const image = new Image();
    image.src = new URL('./village-goods.webp', import.meta.url).href;
    loading = image.decode().then(() => {
      atlas = image;
    }).catch(error => {
      loading = undefined;
      throw error;
    });
  }
  return loading;
}

export function drawGoods(ctx, kind, level) {
  if (!atlas || !Object.hasOwn(firstFrame, kind)) return;
  const stock = Math.min(3, Math.max(0, Math.floor(level) || 0));
  if (!stock && kind !== 'laundry') return;
  ctx.drawImage(atlas, (firstFrame[kind] + stock) * 224, 0, 224, 176, -56, -84, 112, 88);
}
