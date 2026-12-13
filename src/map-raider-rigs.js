const ink=0x211e29,leather=0x57362a,brass=0xf0af42,rust=0xb43224;

function segment(part,top,back,bottom,front){
  part.position.y=(top+bottom)/2;
  part.position.z=(back+front)/2;
  part.rotation.x=Math.atan2(back-front,top-bottom);
  part.scale.y=Math.hypot(top-bottom,back-front)/2+.042;
}

function parcel(parent,shape,joint,size){
  const bundle=joint(parent,0,0,0);
  shape(bundle,0xca8139,0,0,0,.265,.213,.19);
  shape(bundle,leather,0,0,0,.046,.225,.202);
  shape(bundle,0xffca68,0,.212,0,.095,.065,.08);
  return visible=>bundle.scale.setScalar(visible?size:.0001);
}

export function outlaw(body,shape,joint,design){
  const rider=design==='highwayman',coat=rider?0x283349:0x586033,skin=rider?0xd99259:0xaa603b;
  const chest=joint(body,0,0,0),head=joint(chest,0,rider?.81:.74,.04),limbs=[];
  const shoulder=rider?.264:.326;
  shape(chest,coat,0,.29,0,shoulder+.025,.42,.224);
  shape(chest,leather,0,.074,0,.294,.085,.245);
  shape(chest,brass,0,.08,.24,.079,.058,.022);
  shape(chest,rider?rust:0xdf8e37,0,.555,0,shoulder+.045,.111,.26);
  shape(head,skin,0,0,.055,.235,.264,.223);
  if(rider){
    shape(chest,0x38243c,0,.153,-.201,.373,.51,.133,.28);
    shape(head,ink,0,.143,0,.492,.051,.395).rotation.z=.12;
    shape(head,0x353042,0,.219,-.037,.286,.182,.243);
    shape(head,rust,0,.197,-.024,.302,.049,.257);
    shape(head,brass,-.252,.296,-.057,.072,.198,.056,-.59).rotation.z=.52;
    shape(head,ink,0,-.099,.152,.234,.169,.162);
  }else{
    shape(head,0x402529,0,-.12,.132,.264,.215,.184);
    shape(head,rust,0,.158,-.031,.296,.178,.293);
    shape(head,0xe35a32,0,.094,.005,.308,.067,.298);
    shape(head,rust,.197,.05,-.259,.074,.185,.065,.43).rotation.z=.56;
    shape(head,skin,0,-.004,.285,.067,.055,.061);
    shape(chest,leather,0,.336,.196,.062,.368,.056).rotation.z=-.75;
  }
  const load=joint(chest,0,.267,.373),carry=parcel(load,shape,joint,1);
  for(const side of [-1,1]){
    shape(head,ink,side*.096,.034,.26,.033,.041,.033);
    const arm=joint(chest,side*shoulder,.474,0),elbow=joint(arm,0,-.267,0);
    shape(arm,coat,0,-.096,0,rider?.105:.151,.205,.138);
    shape(elbow,rider?leather:skin,0,-.106,0,.093,.161,.096);
    shape(elbow,ink,0,-.246,0,.096,.102,.1);
    const leg=joint(body,side*.142,0,0);
    const thigh=shape(leg,0x403444,0,0,0,.128,1,.135);
    const shin=shape(leg,leather,0,0,0,.098,1,.111);
    const boot=shape(leg,ink,0,0,0,.113,.092,.182);
    limbs.push({side,arm,elbow,thigh,shin,boot});
  }
  return (gait,phase,action,age=0)=>{
    const rest=gait==='idle'&&action==='rest',low=action==='sneak',haul=action==='haul',alert=action==='alert';
    const run=gait==='run',stride=gait==='idle'?0:low?.178:run?.37:.245;
    const swing=stride*Math.sin(phase),hip=(rider?.782:.731)-(rest?.49:low?.19:0)+Math.abs(swing)*(run?.23:.12);
    chest.position.y=hip;
    chest.rotation.set(rest?.19:low?.44:haul?-.09:alert?-.08:run?.19:.035,swing*.49,0);
    head.rotation.set(rest?.35:-chest.rotation.x*.75,alert?.61*Math.sin(Math.min(age,.8)*Math.PI/.8):-.75*swing,0);
    carry(haul);
    for(const {side,arm,elbow,thigh,shin,boot} of limbs){
      const lift=stride*Math.max(0,side*Math.cos(phase))*(run?.66:.39);
      const foot=rest?.43:side*swing,ankle=.09+lift;
      const bend=rest?.25:low?.22:.06+lift*.64;
      const knee=(hip+ankle)/2+bend*.39,reach=foot/2+bend;
      segment(thigh,hip,0,knee,reach);segment(shin,knee,reach,ankle,foot);
      boot.position.set(0,ankle,foot+.052);
      arm.rotation.set(haul?-.12:rest?-.73:alert?-.42:side*swing*1.75+(low?.29:0),0,haul?0:side*(alert?.53:.14));
      elbow.rotation.set(haul?-1.69:rest?-.45:alert?-1.18:low||run?-.89:-.3,0,haul?-side*.25:0);
    }
  };
}

export function wolf(body,shape,joint){
  const slate=0x4b5365,silver=0x89919a,cream=0xffdfac,legs=[],ears=[];
  body.scale.setScalar(.74);
  const spine=joint(body,0,0,0),head=joint(spine,0,0,.605),tail=joint(spine,0,.04,-.48);
  shape(spine,slate,0,0,0,.249,.281,.643);
  shape(spine,0x333848,0,.139,-.02,.222,.18,.543);
  shape(spine,silver,0,.098,.35,.31,.39,.318,.43);
  shape(spine,cream,0,.047,.5,.21,.285,.164,.34);
  shape(tail,slate,0,0,-.277,.123,.155,.367);
  shape(tail,ink,0,0,-.539,.091,.108,.183);
  shape(head,slate,0,.029,.044,.252,.24,.28);
  shape(head,cream,0,-.106,.239,.138,.092,.229);
  shape(head,silver,0,-.044,.257,.135,.097,.21);
  shape(head,ink,0,-.031,.447,.091,.071,.075);
  const load=joint(head,0,0,0),carry=parcel(load,shape,joint,.65);
  for(const side of [-1,1]){
    shape(head,silver,side*.18,-.063,.083,.109,.118,.192).rotation.z=-side*.5;
    shape(head,brass,side*.122,.047,.275,.049,.036,.036);
    const ear=joint(head,side*.145,.17,-.022);
    shape(ear,ink,0,.095,0,.095,.187,.082);
    shape(ear,0xba7656,0,.104,.044,.058,.119,.051);
    ears.push({side,ear});
    for(const front of [false,true]){
      const leg=joint(body,side*.155,0,front?.365:-.398);
      const upper=shape(leg,slate,0,0,0,.112,1,front?.123:.163);
      const lower=shape(leg,silver,0,0,0,.068,1,.074);
      const paw=shape(leg,ink,0,0,0,.084,.067,.128);
      legs.push({side,front,upper,lower,paw});
    }
  }
  return (gait,phase,action,age=0)=>{
    const run=gait==='run',rest=gait==='idle'&&action==='rest',low=action==='sneak',alert=action==='alert',haul=action==='haul';
    const stride=gait==='idle'?0:low?.145:run?.292:.206;
    const height=rest?.298:low?.533:.683+stride*.19*(run?Math.cos(phase):Math.abs(Math.sin(phase)));
    spine.position.y=height;
    head.position.y=rest?-.039:low?.027:alert?.409:haul?.228:.197+stride*.085*Math.sin(phase);
    head.rotation.set(rest?.265:alert?-.2:low?.225:.026,alert?.45*Math.sin(Math.min(age,.8)*Math.PI/.8):0,0);
    tail.rotation.set(rest?-.21:alert?.28:low?-.49:-.68+stride*.52*Math.cos(phase),rest?1.02:stride*.49*Math.sin(phase),0);
    for(const {ear,side} of ears)ear.rotation.set(alert?0:rest?-1.04:run?-.83:-.35,0,-side*(alert?.13:.36));
    load.position.set(0,haul?-.283:0,haul?.382:0);
    carry(haul);
    for(const {side,front,upper,lower,paw} of legs){
      const cycle=phase+(front?0:Math.PI)+(run?side*.37:side<0?Math.PI:0);
      const foot=rest?(front?.287:.14):stride*Math.sin(cycle);
      const ankle=.066+stride*(run?.69:.38)*Math.max(0,Math.cos(cycle));
      const knee=(height+ankle)/2,reach=foot/2+(front?-.063:.106)*(low||rest?1.75:1);
      segment(upper,height,0,knee,reach);segment(lower,knee,reach,ankle,foot);
      paw.position.set(0,ankle,foot+.046);
    }
  };
}
