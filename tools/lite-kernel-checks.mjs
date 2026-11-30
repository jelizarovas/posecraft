import path from 'node:path';

/** Size-budgeted builds validate kernel constructs in the opt-in kernel provider:
 * the core schema imports `kernel-checks.js`, which resolves here to the lite checks. */
export function liteKernelChecks(root){
  const full=path.normalize(path.join(root,'src/kernel-checks.js')),lite=path.join(root,'src/kernel-checks-lite.js');
  return {name:'posecraft-lite-kernel-checks',enforce:'pre',resolveId(id,importer){
    if(!importer||!id.endsWith('kernel-checks.js')||importer.startsWith('\0'))return null;
    return path.normalize(path.resolve(path.dirname(importer),id))===full?lite:null;
  }};
}
