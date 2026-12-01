// Where browser suites find their servers. Nothing here names a port, so suites can run from parallel
// worktrees, each against its own dev server:
//   POSECRAFT_URL   a running Posecraft dev server (`npm run dev -- --port <port> --strictPort`), required by
//                   suites that drive this checkout's pages; suites that can start their own Vite use it when set.
//   POSECRAFT_PORT  the port a suite's own Vite listens on when POSECRAFT_URL is unset (default: any free port).
//   PORTFOLIO_URL   the external portfolio site; suites that need it skip when it is unset.
const clean=url=>url.replace(/\/+$/,'');

/** Base URL of the Posecraft dev server, without a trailing slash. Exits with instructions when unset. */
export function posecraftURL(){
 const url=process.env.POSECRAFT_URL;
 if(!url){console.error('Set POSECRAFT_URL to a running Posecraft dev server, for example\n  npm run dev -- --port <port> --strictPort\n  POSECRAFT_URL=http://127.0.0.1:<port> node '+process.argv[1]);process.exit(1);}
 return clean(url);
}

/** Base URL of the external portfolio site, or a skip (exit 0) with a message when PORTFOLIO_URL is unset. */
export function portfolioURL(){
 const url=process.env.PORTFOLIO_URL;
 if(!url){console.log('SKIP '+process.argv[1]+': needs the external portfolio site. Set PORTFOLIO_URL (for example http://127.0.0.1:<port> of its dev or preview server) to run it.');process.exit(0);}
 return clean(url);
}

/** POSECRAFT_URL when set; otherwise a Vite dev server for this checkout on POSECRAFT_PORT or a free port.
 * The suite's Vite keeps its prebundled deps in its own cache directory, so it never invalidates the
 * cache a project dev server is serving from. `options` are merged into the Vite config. */
export async function suiteServer(name,options={}){
 if(process.env.POSECRAFT_URL)return {base:clean(process.env.POSECRAFT_URL),close:async()=>{}};
 const {createServer}=await import('vite'),port=Number(process.env.POSECRAFT_PORT)||0;
 const server=await createServer({configFile:false,root:process.cwd(),cacheDir:'node_modules/.vite-suites/'+name,appType:'mpa',...options,server:{host:'127.0.0.1',port,strictPort:port>0,hmr:false,...options.server}});
 await server.listen();
 return {base:clean(server.resolvedUrls.local[0]),close:()=>server.close(),server};
}
