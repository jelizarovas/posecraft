// Map performance tests replace Vite's dev client so HMR sockets and overlays do not affect timing.
// Pages that import CSS (the site menu on play.html) need the style helpers Vite's CSS modules import.
export const viteClientStub='export function createHotContext(){return {on(){},off(){},send(){},accept(){},acceptExports(){},dispose(){},prune(){},invalidate(){},data:{}}}'
 +' export function updateStyle(id,css){let e=document.querySelector(`style[data-vite-dev-id="${CSS.escape(id)}"]`);if(!e){e=document.createElement("style");e.setAttribute("type","text/css");e.setAttribute("data-vite-dev-id",id);document.head.append(e)}e.textContent=css}'
 +' export function removeStyle(id){document.querySelector(`style[data-vite-dev-id="${CSS.escape(id)}"]`)?.remove()}'
 +' export function injectQuery(url){return url}';
/** Serve the stub instead of `/@vite/client` on this page. */
export function stubViteClient(page){return page.route('**/@vite/client',route=>route.fulfill({contentType:'application/javascript',body:viteClientStub}));}
