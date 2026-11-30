import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {build} from 'vite';
import {liteKernelChecks} from './lite-kernel-checks.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const packageRoot=path.join(root,'packages/runtime');
export async function buildRuntimePackage(){
  const dist=path.join(packageRoot,'dist');
  const entries=['index','react','animation','features','canvas','objects','prop-games','fluid','kernel','locomotion','state','sprite-puppet','compose'];
  // Keep opt-in provider classes out of index.js's shared schema-validation chunks so sites
  // that do not import @posecraft/runtime/{objects,prop-games} pay nothing for them.
  const splitSources=new Set(['src/scene-objects.js','src/prop-games.js'].map(file=>path.resolve(root,file)));
  const providerImporters=new Set(['src/objects.js','src/prop-games.js'].map(file=>path.resolve(packageRoot,file)));
  const animationCoreFiles=new Set(['index','rotation-interpolation'].map(name=>path.resolve(root,`src/${name}.js`)));
  const sharedCoreFiles=new Set(['skinned-mesh','hair-shell','scene-depth','spatial','scene-graph','scene-objects','scene-attachments','contacts','action-variations','pose-bindings','behaviors','actor-behaviors','motion-layers','kernel-refs','kernel-checks-lite','profile-band'].map(name=>path.resolve(root,`src/${name}.js`)));
  const providerSuffix='?runtime-provider';
  const splitProviders={
    name:'posecraft-split-provider-modules',
    enforce:'pre',
    resolveId(source,importer){
      if(!importer||!source.startsWith('.'))return null;
      const cleanImporter=path.resolve(importer.split('?')[0]);
      if(!providerImporters.has(cleanImporter))return null;
      const resolved=path.resolve(path.dirname(cleanImporter),source);
      return splitSources.has(resolved)?resolved+providerSuffix:null;
    },
    async load(id){
      return id.endsWith(providerSuffix)?fs.readFile(id.slice(0,-providerSuffix.length),'utf8'):null;
    },
  };
  const result=await build({configFile:false,root,logLevel:'error',plugins:[liteKernelChecks(root),splitProviders],build:{
    outDir:dist,emptyOutDir:true,copyPublicDir:false,target:'es2022',minify:true,
    lib:{entry:Object.fromEntries(entries.map(name=>[name,path.join(packageRoot,`src/${name}.js`)])),formats:['es']},
    // moduleSideEffects:false relies on the runtime sources having no side-effect-only imports or top-level registrations.
    rollupOptions:{external:['react'],treeshake:{moduleSideEffects:false},output:{
      entryFileNames:'[name].js',chunkFileNames:'chunks/[name]-[hash].js',
      minify:{compress:true,mangle:true,codegen:{removeWhitespace:true}},comments:{annotation:true,legal:true},
      codeSplitting:{groups:[
        {name:'animation-core',priority:20,test:id=>animationCoreFiles.has(path.resolve(id))},
        {name:'joint-matrix',priority:15,test:id=>path.resolve(id)===path.resolve(root,'src/joint-matrix.js')},
        {name:'shared-core',priority:10,test:id=>sharedCoreFiles.has(path.resolve(id))},
      ]},
    }},
  }});
  const output=(Array.isArray(result)?result:[result]).flatMap(item=>item.output);
  const modules=output.filter(item=>item.type==='chunk').flatMap(item=>Object.keys(item.modules));
  const forbidden=modules.filter(id=>/(?:\/|\\)(?:node_modules(?:\/|\\)(?:planck|three)|src(?:\/|\\)(?:physics|scene-3d|rig-3d|map-))/.test(id));
  if(forbidden.length)throw new Error(`Unexpected heavyweight runtime modules: ${forbidden.join(', ')}`);
  for(const entry of entries)await fs.copyFile(path.join(packageRoot,`src/${entry}.d.ts`),path.join(dist,`${entry}.d.ts`));

  // Follow declaration references so a consumer needs no repository paths or dev dependencies.
  const copied=new Set();
  async function copyType(name){
    if(copied.has(name))return;copied.add(name);
    if(!/^[\w-]+\.d\.ts$/.test(name))throw Error(`Unsafe declaration path: ${name}`);
    const source=await fs.readFile(path.join(root,'src',name),'utf8');
    await fs.mkdir(path.join(dist,'types'),{recursive:true});
    await fs.writeFile(path.join(dist,'types',name),source);
    for(const match of source.matchAll(/(?:from\s*|import\()['"]\.\/([^'"]+)['"]/g))await copyType(match[1].replace(/\.js$/,'.d.ts'));
  }
  for(const entry of entries){
    const declaration=await fs.readFile(path.join(packageRoot,`src/${entry}.d.ts`),'utf8');
    for(const match of declaration.matchAll(/['"]\.\/types\/([^'"]+)['"]/g))await copyType(match[1].replace(/\.js$/,'.d.ts'));
  }
  await copyType('index.d.ts');
  await fs.copyFile(path.join(root,'LICENSE'),path.join(packageRoot,'LICENSE'));
  const relativeModule=id=>path.relative(root,id).replaceAll('\\','/');
  const report={format:'posecraft-runtime-package',version:1,modules:modules.map(relativeModule),files:output.map(item=>({file:item.fileName,bytes:Buffer.byteLength(item.type==='chunk'?item.code:item.source),imports:item.imports||[],dynamicImports:item.dynamicImports||[],...(item.type==='chunk'?{modules:Object.keys(item.modules).map(relativeModule)}:{})})),declarations:copied.size};
  await fs.mkdir(path.join(root,'test-results'),{recursive:true});
  await fs.writeFile(path.join(root,'test-results/runtime-package-build.json'),JSON.stringify(report,null,2)+'\n');
  return report;
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const report=await buildRuntimePackage();console.log(JSON.stringify({files:report.files,declarations:report.declarations}));
}
