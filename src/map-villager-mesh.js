import {BufferGeometry,Color,Float32BufferAttribute,Uint16BufferAttribute} from 'three';

const cuts={
  field:[.19,.155,.124,.112,0x453027,0x535734,0xe2c99a],
  courier:[.204,.182,.128,.116,0x713e27,0x343947,0xe0a04a],
  mantle:[.175,.15,.115,.105,0x392126,0x503450,0xeec998],
  shepherd:[.188,.16,.116,.104,0x231c21,0x403638,0xe6d9bc],
  garden:[.17,.143,.12,.104,0x873d24,0x305452,0xf0bc56],
  mill:[.237,.242,.149,.14,0x573225,0x383435,0x673d28]
};

export function villagerMesh(skeleton,design,{skin=0xc99269,palette}){
  const [shoulder,waist,face,jaw,hair,trousers,trim]=cuts[design];
  const mill=design==='mill',field=design==='field',garden=design==='garden',hood=design==='mantle';
  const cloth=mill?0xcab89b:palette,boot=0x492c24,cream=0xf7e3bb;
  const positions=[],colors=[],bones=[],weights=[],indices=[],tint=new Color();
  const joints=new Map(skeleton.bones.map((bone,index)=>[bone.name,index]));
  function loft(bone,color,rows,count=12,arm=0,panel=false){
    const start=positions.length/3;
    for(const [level,wide,deep,front=.045,side=0] of rows){
      const mix=bone==='spine'?Math.min(1,Math.max(0,(level-1.04)/.34)):0;
      const primary=joints.get(bone==='spine'?'Abdomen':bone);
      for(let index=0;index<count;index++){
        const angle=panel?(index-3)*Math.PI/12:index*2*Math.PI/count;
        const across=side+wide*Math.sin(angle),depth=front+deep*Math.cos(angle);
        if(arm)positions.push(arm*level,1.432-arm*across,depth);
        else positions.push(across,level,depth);
        tint.set(typeof color==='function'?color(level,angle):color);
        colors.push(tint.r,tint.g,tint.b);
        if(bone==='skirt'){
          const left=Math.min(1,Math.max(0,.5+across*4)),stride=Math.min(1,Math.max(0,(.99-level)/.23));
          bones.push(joints.get('Hips'),joints.get('UpperLegL'),joints.get('UpperLegR'),0);
          weights.push(1-stride,stride*left,stride*(1-left),0);
        }else{
          bones.push(primary,joints.get('Chest'),0,0);weights.push(1-mix,mix,0,0);
        }
      }
    }
    const end=start+(rows.length-1)*count;
    for(let ring=start;ring<end;ring+=count)for(let index=0;index<(panel?count-1:count);index++){
      const current=ring+index,next=ring+(index+1)%count;
      indices.push(current,next,current+count,next,next+count,current+count);
    }
    if(!panel)for(let index=1;index<count-1;index++)indices.push(start,start+index+1,start+index,end,end+index,end+index+1);
  }
  function oval(bone,color,side,up,front,wide,tall,deep){
    loft(bone,color,[-.98,-.63,0,.63,.98].map(fraction=>{
      const radius=Math.sqrt(1-fraction*fraction);
      return [up+tall*fraction,wide*radius,deep*radius,front,side];
    }),8);
  }
  const belly=mill?.201:waist*.77;
  loft('spine',cloth,[[.88,waist+.025,belly],[1.02,waist,belly],[1.16,waist+.015,belly+.017,.059],[1.33,shoulder,.144],[1.426,shoulder,.112],[1.485,.081,.08]]);
  loft('Abdomen',boot,[[.995,waist+.012,belly+.01],[1.06,waist+.02,belly+.025]]);
  loft('Neck',skin,[[1.42,.069,.07],[1.604,.071,.068]]);
  for(const side of [-1,1]){
    const suffix=side===1?'L':'R',hip=.121*side,thigh=mill?.117:.093;
    loft('UpperLeg'+suffix,trousers,[[.48,.077,.082,.085,hip],[.66,thigh,.102,.071,hip],[.917,thigh+.018,.137,.045,hip],[.987,thigh,.117,.045,hip]]);
    loft('LowerLeg'+suffix,trousers,[[.174,.067,.068,.067,hip],[.39,.081,.087,.078,hip],[.573,.08,.087,.085,hip]]);
    loft('LowerLeg'+suffix,boot,[[.059,.076,.08,.064,hip],[.29,.085,.089,.074,hip],[.302,.095,.095,.074,hip],[.342,.092,.091,.074,hip]]);
    loft('Foot'+suffix,boot,[[.021,.087,.147,.125,hip],[.064,.087,.146,.125,hip],[.102,.075,.135,.12,hip],[.161,.067,.075,.065,hip]]);
    const sleeve=mill?.118:.094;
    loft('UpperArm'+suffix,cloth,[[.116,.06,.075],[.184,sleeve,sleeve],[.261,sleeve+.007,sleeve],[.36,.073,.077,.056]],10,side);
    loft('LowerArm'+suffix,skin,[[.309,.061,.062,.056],[.405,mill?.082:.067,.068,.065],[.581,.046,.047,.086]],10,side);
    loft('LowerArm'+suffix,mill||field?cream:trim,[[.321,.075,.078,.055],[.36,.08,.081,.059],[.385,.067,.07,.062]],10,side);
    oval('Wrist'+suffix,skin,side*.636,1.43,.09,.096,.05,.059);
    oval('Wrist'+suffix,skin,side*.612,1.414,.142,.049,.026,.03);
    if(mill||field)loft('spine',mill?trim:cream,[[1.026,.025,.016,.045+belly,side*waist*.49],[1.16,.024,.018,.061+belly,side*waist*.52],[1.33,.023,.017,.163,side*.113],[1.45,.022,.027,.109,side*.126]],6);
  }
  if(field||garden||hood){
    const hem=field?.505:hood?.68:.789,flare=field?.302:hood?.28:.262;
    const skirt=[[hem,flare,.231,.074],[hem+.08,flare-.008,.218,.068],[.903,.252,.19,.045],[.965,.234,.173,.045],[1.025,waist+.015,.141,.045]];
    loft('skirt',trousers,skirt,24);
    loft('skirt',field?0x827242:trim,[[hem,flare+.004,.234,.074],[hem+.036,flare,.233,.072]],24);
    if(field){
      loft('skirt',trim,skirt.slice(1).map(([level,wide,deep,front])=>[level,wide,deep,front+.012]),7,0,true);
      loft('spine',trim,[[1.04,.115,.032,.177],[1.183,.121,.042,.185],[1.347,.106,.033,.167]],10);
    }
  }
  if(design==='courier'){
    loft('Chest',0x764326,[[1.019,.181,.078,-.124],[1.08,.212,.099,-.142],[1.437,.212,.096,-.14],[1.51,.165,.077,-.124]],8);
    loft('Chest',trim,[[1.329,.218,.099,-.14],[1.377,.219,.101,-.14]],8);
    loft('spine',boot,[[1.04,.035,.019,.162,-.112],[1.22,.031,.018,.212,0],[1.443,.034,.02,.135,.128]],6);
  }
  if(hood||design==='shepherd'){
    loft('Chest',hood?palette:cream,[[1.245,.244,.177],[1.367,.265,.176],[1.475,.173,.137],[1.529,.11,.106]]);
    oval('Chest',trim,0,1.377,.218,.036,.041,.018);
  }
  const head='Head';
  loft(head,skin,[[1.509,jaw*.48,.074,.081],[1.556,jaw,.111,.066],[1.642,face,.128,.056],[1.73,face*.98,.12],[1.799,.084,.078]]);
  oval(head,hair,0,1.688,-.021,face+.014,.152,.117);
  oval(head,hair,0,1.757,.046,face+.017,.086,.153);
  for(const side of [-1,1]){
    oval(head,skin,side*face,1.615,.037,.029,.045,.027);
    oval(head,0x302022,side*face*.43,1.643,.174,.014,.021,.012);
    oval(head,hair,side*face*.43,1.677,.17,.035,.011,.013);
    if(garden||field)oval(head,hair,side*face*.89,1.598,-.035,.046,.148,.063);
    if(garden)oval(head,hair,side*.132,1.773,-.052,.081,.076,.081);
  }
  oval(head,skin,0,1.609,.183,.026,mill?.045:.03,mill?.043:.027);
  oval(head,0x823f32,0,1.565,.175,.033,.009,.01);
  if(mill||design==='shepherd')loft(head,hair,[[mill?1.445:1.477,.054,.057,.115],[1.521,jaw,.115,.091],[1.591,face+.003,.114,.08]]);
  if(field){
    oval(head,hair,0,1.575,-.115,.085,.085,.092);
    loft(head,0xe6b862,[[1.749,.304,.297],[1.773,.303,.296],[1.785,.176,.176],[1.899,.136,.139],[1.918,.115,.12]],16);
    loft(head,boot,[[1.787,.18,.18],[1.824,.172,.172]],16);
  }else if(hood){
    loft(head,palette,[[1.446,.146,.126,-.066],[1.618,.186,.147,-.052],[1.79,.175,.177,.004],[1.896,.074,.11,-.056],[1.92,.024,.041,-.106]]);
  }else if(design==='courier'||design==='shepherd'){
    loft(head,cloth,[[1.712,.164,.165],[1.768,.189,.172],[1.849,.147,.129,.018,-.052],[1.877,.058,.069,.01,-.086]]);
    loft(head,trim,[[1.714,.169,.17],[1.747,.182,.177]]);
    if(design==='courier')oval(head,cloth,0,1.725,.179,.157,.022,.117);
  }else if(garden)loft(head,trim,[[1.708,.143,.149],[1.741,.148,.158]]);
  const geometry=new BufferGeometry();
  geometry.setAttribute('position',new Float32BufferAttribute(positions,3));
  geometry.setAttribute('color',new Float32BufferAttribute(colors,3));
  geometry.setAttribute('skinIndex',new Uint16BufferAttribute(bones,4));
  geometry.setAttribute('skinWeight',new Float32BufferAttribute(weights,4));
  geometry.setIndex(indices);geometry.computeVertexNormals();return geometry;
}
