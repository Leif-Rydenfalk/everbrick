import * as THREE from 'three';
import {engine} from './kernel.js';
import {buildGeometry,centre} from './parts.js';

// Keep one compact instance range for every distinct baked geometry. The
// geometry has vertex colours, so the finish is part of the batch key.
export class LooseBatches {
  constructor(scene,material,capacity) {
    this.scene=scene; this.material=material; this.capacity=capacity;
    this.groups=new Map();
    this.matrix=new THREE.Matrix4();
    this.unit=new THREE.Vector3(1,1,1);
  }
  add(p,b) {
    const key=p.terrain ? engine.part(p.s[0]===3||p.s[2]===3?3622:3004,p.terrain,p.s[0]===1?0:1,0) : JSON.stringify([p.id,p.dat,p.s,p.c,p.f,p.flip||0]);
    let group=this.groups.get(key);
    if(!group) {
      const geometry=buildGeometry([p],centre(p));
      if(p.tint) {
        const color=geometry.attributes.color;
        for(let i=0;i<color.count;i++) color.setXYZ(i,p.tint.r,p.tint.g,p.tint.b);
      }
      const mesh=new THREE.InstancedMesh(geometry,this.material,this.capacity);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.count=0; mesh.castShadow=true; mesh.frustumCulled=false;
      this.scene.add(mesh);
      group={mesh,key,slots:[]};
      this.groups.set(key,group);
    }
    const slot={group,index:group.mesh.count++};
    group.slots.push(slot);
    this.write(slot,b);
    return slot;
  }
  write(slot,b) {
    const mesh=slot.group.mesh;
    mesh.setMatrixAt(slot.index,this.matrix.compose(b.p,b.q,this.unit));
    mesh.instanceMatrix.needsUpdate=true;
  }
  remove(slot) {
    const {mesh,key,slots}=slot.group, tail=slots.pop();
    mesh.count--;
    if(slot!==tail) {
      mesh.getMatrixAt(tail.index,this.matrix);
      mesh.setMatrixAt(slot.index,this.matrix);
      slots[slot.index]=tail;
      tail.index=slot.index;
      mesh.instanceMatrix.needsUpdate=true;
    }
    if(!mesh.count) {
      this.scene.remove(mesh);
      mesh.geometry.dispose(); mesh.dispose();
      this.groups.delete(key);
    }
  }
}
