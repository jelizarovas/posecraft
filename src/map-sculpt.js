function falloff(distance,radius){
  const weight=Math.max(0,1-Math.abs(distance)/radius);
  return weight*weight*(3-2*weight);
}

export function sculptMesh(mesh,region,values,editable=false){
  if(!editable&&!values)return;
  const source=mesh.geometry,geometry=source.clone();
  const rest=source.attributes.position,position=geometry.attributes.position;
  mesh.geometry=geometry;
  function reshape(sculpt={}){
    if(!Object.values(sculpt).some(Boolean)){
      position.copyArray(rest.array);position.needsUpdate=true;
      geometry.attributes.normal.copyArray(source.attributes.normal.array);geometry.attributes.normal.needsUpdate=true;
      geometry.computeBoundingSphere();return;
    }
    for(let index=0;index<rest.count;index++){
      const side=rest.getX(index),up=rest.getY(index),front=rest.getZ(index);
      let wide=0,rise=0,depth=0;
      if(region==='barrel'){
        wide=(sculpt.rump??0)*falloff(front+.44,.32)+(sculpt.ribs??0)*falloff(front,.39)+(sculpt.brisket??0)*falloff(front-.37,.28);
        rise=(sculpt.belly??0)*Math.min(0,up-.72)*falloff(front+.07,.53);
      }else if(region==='neck'){
        wide=(sculpt.forehead??0)*falloff(front-.36,.19)+(sculpt.muzzle??0)*falloff(front-.64,.15);
      }else{
        const mask=falloff(Math.max(0,Math.abs(side)-.19),.15);
        wide=mask*((sculpt.jaw??0)*falloff(up-1.555,.092)+(sculpt.brow??0)*falloff(up-1.707,.116)+
          (sculpt.shoulders??0)*falloff(up-1.368,.155)+(sculpt.waist??0)*falloff(up-1.09,.19)+(sculpt.hips??0)*falloff(up-.88,.21));
        depth=mask*(sculpt.belly??0)*falloff(up-1.155,.28)*Math.max(0,front-.04);
      }
      position.setXYZ(index,side*(1+wide/100),up+rise/100,front+depth/100);
    }
    position.needsUpdate=true;geometry.computeVertexNormals();geometry.computeBoundingSphere();
  }
  if(values)reshape(values);
  return reshape;
}
