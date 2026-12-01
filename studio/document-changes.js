/** Set or delete commands for every top-level key that differs between two documents, so a whole-document
 * edit such as a removal commits as one transaction and undo restores the exact document. The store owns
 * `revision` and `schemaVersion`; a key whose new value is undefined is deleted. */
export function documentChanges(before,after){
 const keys=new Set([...Object.keys(before),...Object.keys(after)]);keys.delete('revision');keys.delete('schemaVersion');
 return [...keys].filter(k=>JSON.stringify(before[k])!==JSON.stringify(after[k])).map(k=>after[k]===undefined?{op:'delete',path:[k]}:{op:'set',path:[k],value:after[k]});
}
