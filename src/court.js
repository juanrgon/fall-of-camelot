import * as T from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'

let seed=3581
export function rand(){seed=seed*16807%2147483647;return seed/2147483647}

function structure(model){
  const object=model.clone()
  const bounds=new T.Box3().setFromObject(object)
  const base=bounds.getCenter(new T.Vector3())
  base.y=bounds.min.y
  object.position.sub(base)
  const group=new T.Group()
  group.add(object)
  return group
}

function surface(assets,key,tiles){
  const map=assets[key+'-base'],arm=assets[key+'-arm'],normal=assets[key+'-norm']
  const height=assets[key+'-height']
  for(const image of [map,arm,normal,height]) image?.repeat.setScalar(tiles)
  return new T.MeshStandardMaterial({map,normalMap:normal,roughnessMap:arm,aoMap:arm,
    displacementMap:height||null,displacementScale:.063,displacementBias:-.038,
    color:key==='court'?0xbcbabc:0x797877,roughness:.78,metalness:.14})
}

// Keep repeated meshes in their original, compact glTF buffers. Only unique
// geometry needs baking. All placements and bounds are static in world space.
function combine(group,scene){
  const placements=new Map()
  group.updateMatrixWorld(true)
  group.traverse(o=>{
    if(!o.isMesh) return
    if(!placements.has(o.geometry)) placements.set(o.geometry,[])
    placements.get(o.geometry).push(o)
  })
  const instances=[]
  const batches=new Map()
  for(const [geometry,objects] of placements){
    const o=objects[0]
    if(objects.length>1 && objects.every(item=>item.material===o.material)){
      const source=geometry.clone()
      source.deleteAttribute('tangent')
      const mesh=new T.InstancedMesh(source,o.material,objects.length)
      mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
      mesh.frustumCulled=false
      mesh.matrixAutoUpdate=false
      scene.add(mesh)
      source.computeBoundingBox()
      const bounds=objects.map(item=>source.boundingBox.clone().applyMatrix4(item.matrixWorld))
      instances.push({mesh,bounds,matrices:objects.map(item=>item.matrixWorld),visible:new Int32Array(objects.length).fill(-1)})
    }else{
      for(const item of objects) bake(item)
    }
  }
  function bake(o){
    const geometry=o.geometry.clone()
    // glTF positions are quantized to the unit cube. Expand them before baking transforms.
    for(const name of ['position','normal','uv']){
      const attribute=geometry.attributes[name]
      if(!attribute || !attribute.normalized) continue
      const out=new T.Float32BufferAttribute(new Float32Array(attribute.count*attribute.itemSize),attribute.itemSize)
      for(let i=0;i<attribute.count;i++) for(let j=0;j<attribute.itemSize;j++) out.setComponent(i,j,attribute.getComponent(i,j))
      geometry.setAttribute(name,out)
    }
    geometry.deleteAttribute('tangent')
    geometry.applyMatrix4(o.matrixWorld)
    if(!batches.has(o.material)) batches.set(o.material,[])
    batches.get(o.material).push(geometry)
  }
  for(const [material,list] of batches){
    const obj=new T.Mesh(mergeGeometries(list),material)
    obj.matrixAutoUpdate=false
    scene.add(obj)
    list.forEach(geometry=>geometry.dispose())
  }
  const frustum=new T.Frustum(),projection=new T.Matrix4()
  return camera=>{
    camera.updateMatrixWorld()
    frustum.setFromProjectionMatrix(projection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse))
    for(const {mesh,bounds,matrices,visible} of instances){
      let count=0,changed=false
      for(let i=0;i<bounds.length;i++){
        if(!frustum.intersectsBox(bounds[i])) continue
        if(visible[count]!==i){
          mesh.setMatrixAt(count,matrices[i])
          visible[count]=i
          changed=true
        }
        count++
      }
      mesh.count=count
      mesh.visible=count>0
      if(changed) mesh.instanceMatrix.needsUpdate=true
    }
  }
}

export function court(scene,assets){
  const ground=new T.Mesh(new T.PlaneGeometry(28,28,195,195),surface(assets,'court',6.4))
  ground.rotation.x=-Math.PI/2;ground.receiveShadow=true;scene.add(ground)
  const masonry=new T.Group()
  const walls=surface(assets,'ruin',1)
  const brick=walls.clone()
  brick.color.setHex(0x999392)
  const slate=new T.MeshStandardMaterial({color:0x262427,metalness:.4,roughness:.72})
  const templates=new Map()
  function place(parent,model,x,y,z,scale,angle=0){
    if(!templates.has(model)) templates.set(model,structure(model))
    const obj=templates.get(model).clone()
    obj.rotation.y=angle;obj.scale.setScalar(scale);obj.position.set(x,y,z)
    parent.add(obj)
    return obj
  }
  const fort=key=>assets.modular_fort_01.getObjectByName('modular_fort_01_'+key)
  const tower=fort('tower_round'),wall=fort('wall_thick_straight_01')
  const gate=fort('wall_thin_gate_01'),steps=fort('wall_stairs_straight_01')
  const rocks=assets.rock_moss_set_01.children
  function block(parent,x,y,z,w,h,d,material=brick){
    const geo=new T.BoxGeometry(w,h,d)
    const uv=geo.attributes.uv
    for(let i=0;i<uv.count;i++){
      const face=Math.floor(i/4)
      uv.setXY(i,uv.getX(i)*(face<2?d:w)/2.9,uv.getY(i)*(face===2||face===3?d:h)/2.9)
    }
    const obj=new T.Mesh(geo,material);obj.position.set(x,y,z);parent.add(obj)
    return obj
  }
  function turret(x,z,r,h){
    const obj=place(masonry,tower,x,-6,z,r/7.9,rand()*6)
    obj.scale.y=(h+6)/13.5
    const roof=new T.Mesh(new T.ConeGeometry(r*.92,r*2.9,12),slate)
    roof.position.set(x,h+r*1.38,z);masonry.add(roof)
    block(masonry,x,h+r*2.87,z,.075,2.7,.075,slate)
    block(masonry,x,h+r*3.03,z,.93,.081,.081,slate)
  }
  for(let i=0;i<22;i++){
    const a=(i+rand()*.48)*Math.PI/11,r=34+rand()*25
    const x=Math.sin(a)*r,z=Math.cos(a)*r
    if(i%3===0){
      turret(x,z,3.3,19+rand()*11)
      for(const s of [-1,1]) turret(x+s*3.2,z-1,1.65,16+rand()*8)
    }else turret(x,z,3.6+rand(),9+rand()*10)
  }
  for(let i=0;i<12;i++){
    const arch=new T.Group();arch.rotation.y=Math.PI*i/6;masonry.add(arch)
    const center=i===0||i===6
    if(center){
      block(arch,0,4.38,-13.22,9,10,1.6,walls)
      place(arch,assets.large_castle_door,0,.48,-12.4,2.52)
      for(let j=0;j<4;j++) block(arch,0,.14*j-.036,-10.67-j*.46,6.4,.2,1.2)
      for(let k=-3;k<=3;k++) block(arch,k*1.17,9.88,-13,.72,1.18,1.4)
      for(const s of [-1,1])turret(s*5.9,i===0?-15:15,3.6,12+rand()*4)
    }else{
      const piece=i%3===0?gate:wall
      const fortification=place(arch,piece,0,i%3===0?-.62:-3.17,-13,1,Math.PI/2)
      fortification.scale.z=i%3===0?1:.53
      if(i%4===0) place(arch,steps,0,-2.1,-12.6,.87,Math.PI/2)
    }
    const pillar=new T.Group();pillar.position.set(3.06,0,-10.98);arch.add(pillar)
    const top=6+rand()*1.7
    block(pillar,0,top*.5,0,1.28,top,1.59)
    for(const side of [-1,1]){
      block(pillar,.46*side,top*.48,.8,.27,top*.96,.21)
      block(pillar,.46*side,.63,1,.57,1.41,.47)
      block(pillar,.46*side,1.39,1,.63,.14,.56)
    }
    for(const h of [.25,1.6,top-.34,top])block(pillar,0,h,0,1.63,.23,2)
    for(let j=0;j<5;j++)block(pillar,0,top+.2+j*.27,0,1.52-j*.28,.32,1.74-j*.33)
    if(!center && i%3!==0){
      const tree=place(arch,assets.tree,rand()*3-1.5,-.64,-10.7,3+rand()*2,rand()*6)
      tree.rotation.z=(rand()-.5)*.43
    }
    if(i%2===1) place(arch,assets.tree,1.09,-.85,-10.73,4.2,rand()*6)
    for(let j=0;j<9;j++){
      const angle=(j/9-.5)*Math.PI/6,r=8.6+rand()*1.93,scale=.035+rand()**3*.65
      const rock=place(arch,rocks[j%rocks.length],Math.sin(angle)*r,-scale*.42,-Math.cos(angle)*r,scale,rand()*6)
      rock.rotation.x=rand()*.36
    }
    for(let j=0;j<6;j++){
      const x=rand()*5-2.5,y=rand()*.23
      const debris=block(arch,x,y,-9.14-rand(),.34+rand()*.5,.33,.46)
      debris.rotation.set(rand()*.9,rand()*6,rand()*.59)
    }
    if(i%2===0){
      for(let j=0;j<3;j++){
        const blade=place(arch,assets.blade,rand()*3-1.5,.49,-8.13-rand(),.65+rand()*.32)
        blade.rotation.set(rand()*.5,rand()*.4,Math.PI/2+rand()*.9-.45)
      }
    }
  }
  for(let i=0;i<170;i++){
    const r=rand()*8.3,a=rand()*6.28
    const stone=block(masonry,Math.sin(a)*r,0,Math.cos(a)*r,rand()*.14,.038,.072)
    stone.rotation.set(rand(),rand()*4,rand()*.43)
  }
  const cull=combine(masonry,scene)
  const lights=[]
  for(const s of [-1,1]) for(const z of [-1,1]){
    for(const [x0,z0] of [[3,9.69],[9.69,3]]){
      const x=x0*s,depth=z0*z
      const angle=Math.atan2(-x,-depth)
      const obj=place(scene,assets.torch,x,1.84,depth,.92,angle)
      const holder=new T.Group()
      holder.position.set(x+Math.sin(angle)*.43,3.37,depth+Math.cos(angle)*.43)
      scene.add(holder);lights.push({holder,obj})
    }
  }
  return {lights,cull}
}
