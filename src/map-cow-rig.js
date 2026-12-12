import {BufferGeometry,Float32BufferAttribute,Color,Mesh,MeshStandardMaterial} from 'three';
import {sculptMesh} from './map-sculpt.js';

const hide=0xa45329,ivory=0xffefd6,hoof=0x352723,nose=0xe5a28b;

function section(build){
  const vertices=[],colors=[],indices=[],tint=new Color();
  function loft(rows,paint,vertical=false,sides=12){
    const start=vertices.length/3;
    for(const [depth,up,wide,tall,side=0] of rows){
      for(let index=0;index<sides;index++){
        const angle=index*Math.PI*2/sides,across=Math.cos(angle),rise=Math.sin(angle);
        const lateral=side+wide*across,level=up+tall*rise;
        if(vertical)vertices.push(lateral,depth,-level);
        else vertices.push(lateral,level,depth);
        tint.set(typeof paint==='function'?paint(depth,rise,across):paint);
        colors.push(tint.r,tint.g,tint.b);
      }
    }
    const end=start+(rows.length-1)*sides;
    for(let ring=start;ring<end;ring+=sides)for(let index=0;index<sides;index++){
      const current=ring+index,next=ring+(index+1)%sides;
      indices.push(current,next,current+sides,next,next+sides,current+sides);
    }
    for(let index=1;index<sides-1;index++)indices.push(start,start+index+1,start+index,end,end+index,end+index+1);
  }
  build(loft);
  const geometry=new BufferGeometry();
  geometry.setAttribute('position',new Float32BufferAttribute(vertices,3));
  geometry.setAttribute('color',new Float32BufferAttribute(colors,3));
  geometry.setIndex(indices);geometry.computeVertexNormals();return geometry;
}

export function cowFactory(){
  const material=new MeshStandardMaterial({vertexColors:true,roughness:.88});
  const barrel=section(loft=>{
    loft([[-.64,.77,.11,.18],[-.58,.76,.224,.287],[-.47,.76,.277,.34],[-.38,.74,.285,.35],[-.3,.725,.29,.348],[-.18,.71,.316,.365],[0,.72,.322,.359],[.09,.736,.316,.347],[.16,.743,.301,.35],[.25,.748,.283,.37],[.39,.75,.25,.345],[.48,.79,.189,.26],[.54,.82,.106,.156]],
      (depth,rise,side)=>rise<-.55||Math.abs(depth-.1-.085*rise)<.074||Math.abs(depth+.43+.086*side)<.074?ivory:hide,false,20);
    loft([[-.53,.43,.07,.06],[-.39,.414,.163,.135],[-.27,.418,.142,.116],[-.19,.43,.071,.054]],0xd6957d);
  });
  const neck=section(loft=>{
    loft([[-.15,-.08,.18,.215],[0,-.03,.206,.264],[.16,.047,.164,.225],[.29,.095,.135,.18],[.37,.115,.096,.091]],(_,rise)=>rise<-.54?ivory:hide);
    loft([[.21,.123,.116,.159],[.32,.127,.169,.22],[.41,.121,.174,.207],[.49,.076,.136,.156],[.575,.009,.11,.099],[.63,-.022,.098,.074]],(depth,rise,side)=>rise<-.68||rise>.6&&Math.abs(side)<.49&&depth<.5?ivory:hide,false,16);
    loft([[.55,.005,.099,.072],[.602,-.005,.119,.083],[.665,-.012,.112,.069],[.676,-.012,.085,.051]],nose);
    for(const side of [-1,1]){
      loft([[.271,.207,.042,.025,side*.18],[.303,.215,.124,.065,side*.217],[.337,.19,.085,.044,side*.212]],0x48291c);
      loft([[.247,-.333,.047,.048,side*.104],[.319,-.335,.036,.039,side*.181],[.359,-.335,.023,.029,side*.217],[.419,-.331,.006,.008,side*.219]],0xe2cc9e,true,8);
      loft([[.401,.152,.029,.022,side*.156],[.435,.152,.027,.029,side*.157],[.46,.151,.016,.017,side*.148]],0x21191a);
      loft([[.654,.011,.024,.021,side*.07],[.679,.012,.018,.014,side*.066]],0x623833);
    }
  });
  const limb=section(loft=>{
    loft([[-.665,-.022,.054,.079],[-.608,-.014,.054,.06],[-.558,.006,.045,.047],[-.409,.026,.049,.058],[-.345,.026,.064,.073],[-.257,.006,.064,.076],[-.135,0,.087,.126],[.022,0,.112,.167],[.185,0,.093,.134]],depth=>depth<-.2?ivory:hide,true,10);
    for(const side of [-1,1])loft([[-.702,-.039,.032,.081,side*.035],[-.662,-.037,.036,.079,side*.033],[-.629,-.021,.026,.052,side*.028]],hoof,true,8);
  });
  const brush=section(loft=>loft([[-.64,.12,.012,.015],[-.548,.112,.042,.044],[-.48,.102,.034,.032],[-.44,.102,.014,.016],[-.115,.076,.023,.027],[0,0,.041,.045]],depth=>depth<-.46?hoof:hide,true,8));
  const offsets=[0,1.8,Math.PI,Math.PI+1.8];
  return (root,profile,editable)=>{
    function part(parent,geometry,side,up,forward){
      const mesh=new Mesh(geometry,material);mesh.position.set(side,up,forward);parent.add(mesh);return mesh;
    }
    const body=part(root,barrel,0,0,-.104),head=part(body,neck,0,.926,.313),tail=part(body,brush,0,1,-.572),legs=[];
    const barrelEdit=sculptMesh(body,'barrel',profile?.sculpt,editable),neckEdit=sculptMesh(head,'neck',profile?.sculpt,editable);
    if(editable)root.userData.reshape=values=>{barrelEdit(values);neckEdit(values);};
    for(const side of [-1,1])for(const end of [-1,1])legs.push(part(body,limb,side*.186,.702,end<0?-.423:.302));
    return (phase,amount,dip,look,age,profile,offset)=>{
      body.scale.x=(profile?.width??100)/100;
      head.scale.setScalar((profile?.head??100)/100);
      body.position.y=amount*.016*Math.sin(phase*2);
      head.rotation.x=.095+dip*1.16-(look?.19:0);
      head.rotation.y=look?.44*Math.sin(age*2):.045*amount*Math.sin(phase);
      head.position.y=.926-.248*dip;
      tail.rotation.z=.18*amount*Math.sin(phase)+(look?.51*Math.sin(age*5):0);
      if(offset){
        head.rotation.x+=offset.nod*Math.PI/180;
        head.rotation.y+=offset.turn*Math.PI/180;
        tail.rotation.z+=offset.swing*Math.PI/180;
      }
      for(const [index,leg] of legs.entries()){
        const cycle=phase+offsets[index];
        leg.rotation.x=amount*.37*Math.sin(cycle);
        leg.position.y=.702*Math.cos(leg.rotation.x)+amount*.063*Math.max(0,Math.cos(cycle))-body.position.y;
      }
    };
  };
}
