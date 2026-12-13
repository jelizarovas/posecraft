let atlas;
let loading;

export async function preloadCamps() {
  if (!loading) {
    const image = new Image();
    image.src = new URL('./outlaw-camps.webp', import.meta.url).href;
    loading = image.decode().then(() => {
      atlas = image;
    }).catch(error => {
      loading = undefined;
      throw error;
    });
  }
  return loading;
}

export function drawCamp(ctx, id, stocked) {
  if (!atlas || (id !== 'highwayman' && id !== 'brigands')) return;
  ctx.drawImage(atlas, stocked ? 312 : 0, id === 'brigands' ? 216 : 0,
    312, 216, -52, -52, 104, 72);
}
