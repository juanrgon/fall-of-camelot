import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {Bone,Quaternion,Vector3} from 'three'
import {mantle} from '../src/mantle.js'

// Use the shipped glTF hierarchy so a re-export that drops a hem joint fails here.
function rig(){
  const data=readFileSync(new URL('../public/assets/guard.glb',import.meta.url))
  const {nodes,skins}=JSON.parse(data.subarray(20,20+data.readUInt32LE(12)))
  const bones={}
  for(const index of skins[0].joints){
    const {name,rotation,translation}=nodes[index]
    const node=new Bone(),local=new Quaternion()
    if(rotation) local.fromArray(rotation)
    if(translation) node.position.fromArray(translation)
    node.quaternion.copy(local)
    bones[name]={node,local}
  }
  for(const {name,children} of nodes){
    for(const i of children||[]){
      if(bones[name]&&bones[nodes[i].name]) bones[name].node.add(bones[nodes[i].name].node)
    }
  }
  return bones
}

test('a turn leaves the shoulders pinned and the trailing hem moves after stopping',()=>{
  const bones=rig(),flow=mantle(bones),f={x:0,z:0,action:'idle'}
  const hem=()=>bones.Hem_0_6.node.getWorldPosition(new Vector3())
  for(let i=0;i<=60;i++){
    f.x=i*.045
    flow(f,i/60,1/60,i*.025,0)
  }
  const atStop=hem()
  for(let i=61;i<=80;i++) flow(f,i/60,1/60,1.5,0)
  assert.ok(hem().distanceTo(atStop)>1)
  for(let i=0;i<5;i++){
    const shoulder=bones[`Hem_${i}_0`]
    assert.ok(shoulder.node.quaternion.equals(shoulder.local))
  }
  assert.ok(!bones.Hem_0_6.node.quaternion.equals(bones.Hem_4_6.node.quaternion))
})

test('the cloth settles consistently across different frame rates',()=>{
  const ends=[30,60,120].map(fps=>{
    const bones=rig(),flow=mantle(bones),f={x:0,z:0,action:'idle'}
    for(let i=0;i<=fps*3;i++){
      const t=i/fps
      f.x=Math.sin(t*4)*.5
      flow(f,t,1/fps,Math.cos(t*4),0)
    }
    return bones.Hem_4_6.node.quaternion
  })
  for(const q of ends) assert.ok(q.angleTo(ends[2])<.1)
})
