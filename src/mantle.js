import * as T from 'three'

// Below the shoulder seam the cloak forms one connected surface. Join UV seams
// by position so both sides of the hem follow the same joints during a roll.
function cloakVertices(geometry,bind){
  const {position}=geometry.attributes
  const points=new Map(),indices=geometry.index.array
  const links=new Int32Array(position.count).fill(-1)
  const p=new T.Vector3()
  let lowest=0,seed=0
  function find(i){
    while(links[i]!==i){links[i]=links[links[i]];i=links[i]}
    return i
  }
  for(let i=0;i<position.count;i++){
    p.fromBufferAttribute(position,i).applyMatrix4(bind)
    if(p.y>1.28) continue
    const id=`${position.getX(i)},${position.getY(i)},${position.getZ(i)}`
    links[i]=points.get(id)??i
    points.set(id,i)
    if(p.z<lowest){lowest=p.z;seed=i}
  }
  for(let i=0;i<indices.length;i+=3){
    for(let j=0;j<3;j++){
      const a=indices[i+j],b=indices[i+(j+1)%3]
      if(links[a]!==-1 && links[b]!==-1) links[find(a)]=find(b)
    }
  }
  const root=find(seed)
  return i=>links[i]!==-1 && find(i)===root
}

// The source rig weights the trailing fabric to the thighs. Give that fabric
// its own short chain, with the shoulders still attached to the original rig.
export function mantle(mesh,bones){
  const {geometry,skeleton}=mesh
  const {position,skinIndex,skinWeight}=geometry.attributes
  const hips=skeleton.bones.indexOf(bones.Hips.node)
  const bind=skeleton.bones[hips].matrixWorld.clone().multiply(skeleton.boneInverses[hips])
  const vertex=new T.Vector3()
  const onCape=cloakVertices(geometry,bind)
  const chain=[],joints=[...skeleton.bones],inverses=[...skeleton.boneInverses]
  const base=joints.length
  let parent=bones.Spine.node
  for(let i=0;i<5;i++){
    const joint=new T.Bone()
    joint.name=`Mantle${i}`
    joint.position.set(0,1.43-i*.235,-.105-i*.022)
    parent.worldToLocal(joint.position)
    parent.add(joint);joint.updateWorldMatrix(true,false)
    chain.push({joint,rest:joint.quaternion.clone(),pitch:0,bank:0})
    joints.push(joint)
    inverses.push(joint.matrixWorld.clone().invert().multiply(bind))
    parent=joint
  }
  for(let i=0;i<position.count;i++){
    const {y,z}=vertex.fromBufferAttribute(position,i).applyMatrix4(bind)
    if(y>1.49|| (y<1.28 && !onCape(i))) continue
    const blend=y<1.28?1:T.MathUtils.smoothstep(1.49-y,0,.21)*T.MathUtils.smoothstep(-z,0,.072)
    if(blend<=0) continue
    const height=T.MathUtils.clamp((1.43-y)/.235,0,3.999)
    const j=Math.floor(height),fraction=height-j
    const sum=skinWeight.getX(i)+skinWeight.getY(i)
    const original=sum>0?skinWeight.getX(i)/sum:1
    skinIndex.setXYZW(i,base+j,base+j+1,skinIndex.getX(i),skinIndex.getY(i))
    skinWeight.setXYZW(i,blend*(1-fraction),blend*fraction,(1-blend)*original,(1-blend)*(1-original))
  }
  skinIndex.needsUpdate=skinWeight.needsUpdate=true
  mesh.bind(new T.Skeleton(joints,inverses),mesh.bindMatrix.clone())
  skeleton.dispose()
  const rotation=new T.Quaternion(),angles=new T.Euler()
  return (f,t,dt,spin)=>{
    const roll=f.action==='roll'?Math.sin(f.time*Math.PI/.51):0
    const speed=Math.min(1,f.pace/3.65)
    for(const [i,link] of chain.entries()){
      const wave=Math.sin(t*4.2-i*.87)*(.018+speed*.032)
      const pitch=(i===0?.12+speed*.46:-speed*.046)+wave-roll*.07
      link.pitch=T.MathUtils.damp(link.pitch,pitch,13-i*1.75,dt)
      link.bank=T.MathUtils.damp(link.bank,-spin*.053+Math.cos(t*2-i*.59)*.017,9-i,dt)
      rotation.setFromEuler(angles.set(link.pitch,link.bank*.68,link.bank))
      link.joint.quaternion.copy(link.rest).multiply(rotation)
    }
  }
}
