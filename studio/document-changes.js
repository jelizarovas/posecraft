/** Set or delete commands for every top-level key that differs between two documents, so a whole-document
 * edit such as a removal commits as one transaction and undo restores the exact document. */
export function documentChanges(before,after){
 const keys=new Set([...Object.keys(before),...Object.keys(after)]);
 return [...keys].filter(k=>JSON.stringify(before[k])!==JSON.stringify(after[k])).map(k=>Object.hasOwn(after,k)?{op:'set',path:[k],value:after[k]}:{op:'delete',path:[k]});
}
