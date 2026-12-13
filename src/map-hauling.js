const strengths={Rowan:10,Bram:9,Nell:5,Ivo:7,Tomas:6,Alda:7,Mara:6,Elin:5,Ash:6,Hazel:5,Fern:4,Reed:7,Flint:8,Rose:5,Barley:6,Finch:7,Pip:2,Wren:1,Lark:2,Kit:3};

export function hauling({name,npc={},appearance={}}){
  const trained=npc.role==='forestry'||appearance.design==='forester';
  const limit=npc.species==='child'?3:npc.elder?4:npc.species==='ox'?50:10;
  const base=Number.isInteger(npc.strength)?npc.strength:npc.species==='ox'?limit:Object.hasOwn(strengths,name)?strengths[name]:trained?9:Math.min(limit,5);
  const strength=Math.max(1,Math.min(limit,base)),capacity=strength*2;
  return {strength,capacity,canLog:trained&&npc.species!=='ox'&&capacity>=18};
}
