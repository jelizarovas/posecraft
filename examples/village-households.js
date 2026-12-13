const families=[
 ['brook','Brook','cottage-south','npc-farmer','npc-trader','npc-child-1'],
 ['meadow','Meadow','cottage-orchard','npc-villager','npc-herder','npc-child-2'],
 ['mill','Mill','cottage-north','npc-gardener','npc-miller','npc-child-3'],
 ['wood','Wood','cottage-east','npc-forester','npc-child-4']
];

export function villageHouseholds(villagers,props){
 const homes=props.filter(prop=>prop.id==='village-house'||prop.id?.startsWith('cottage-'));
 const cottages=homes.filter(home=>home.id!=='village-house'&&home.id!=='cottage-west');
 const available=cottages.length?cottages:homes;
 const households=[];
 function add(id,name,preferred,memberIds){
  if(!memberIds.length)return;
  const homeId=available.find(home=>home.id===preferred)?.id??available[households.length%available.length]?.id??null;
  households.push({id,name,homeId,memberIds});
  for(const member of memberIds)Object.assign(villagers.get(member),{householdId:id,homeId});
 }
 for(const [id,name,preferred,...members] of families)add(id,name,preferred,members.filter(member=>villagers.has(member)));
 for(const person of villagers.values())if(!person.householdId)add(`resident-${person.id}`,person.name,null,[person.id]);
 return households;
}

export const venues={wash:'town-washhouse','hang-laundry':'town-washhouse',brew:'town-brewery',brewery:'town-brewery',inn:'town-inn'};
export const washers=['npc-villager','npc-farmer','npc-gardener'];
const brewers=['npc-miller','npc-trader'];

export function districtPlan(person,sites,hour,day){
 const washer=washers.indexOf(person.id),brewer=brewers.indexOf(person.id);
 if(washer>=0&&sites.has(venues.wash)&&!person.hung){
  if(person.washed)return 'hang-laundry';
  if(hour>=8+washer*2&&hour<16)return 'wash';
 }
 if(brewer>=0&&sites.has(venues.brew)&&!person.brewed&&hour>=8+brewer*2&&hour<15)return 'brew';
 if(!person.visited&&hour>=17&&hour<21){
  const preferInn=(day+families.findIndex(([id])=>id===person.householdId))%2===0;
  if(sites.has(venues.inn)&&(preferInn||!sites.has(venues.brewery)))return 'inn';
  if(sites.has(venues.brewery))return 'brewery';
 }
 return null;
}
