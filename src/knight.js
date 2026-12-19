import * as T from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import {movement} from './motion.js'
import {polearmGrip} from './kinematics.js'
import {mantle} from './mantle.js'

const v=(x=0,y=0,z=0)=>new T.Vector3(x,y,z)
const up=v(0,1,0)
const clamp=x=>Math.min(1,Math.max(0,x))
const smooth=x=>clamp(x)**2*(3-2*clamp(x))

// Sample the actual moving blade instead of drawing a fixed arc around the fighter.
function makeTrail(parent,enemy){
  const samples=7,positions=new T.BufferAttribute(new Float32Array(samples*6),3)
  const geometry=new T.BufferGeometry(),indices=[],colors=[]
  for(let i=0;i<samples;i++){
    const fade=(1-i/(samples-1))**2,j=i*2
    colors.push(.04*fade,.03*fade,.01*fade,fade,fade,fade)
    if(i) indices.push(j-2,j-1,j,j,j-1,j+1)
  }
  geometry.setIndex(indices)
  geometry.setAttribute('position',positions)
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  const mat=new T.MeshBasicMaterial({color:enemy?0xff7125:0xffdf9b,vertexColors:true,side:T.DoubleSide,blending:T.AdditiveBlending,transparent:true,depthWrite:false})
  const strip=new T.Mesh(geometry,mat)
  strip.frustumCulled=false;strip.visible=false;parent.add(strip)
  mat.opacity=.17
  const point=v()
  return (from,to,active)=>{
    const starting=!strip.visible
    strip.visible=active
    if(!active) return
    positions.array.copyWithin(6,0,-6)
    for(const [i,u] of [[0,.49],[1,1]]){
      point.copy(from).lerp(to,u)
      positions.setXYZ(i,point.x,point.y,point.z)
    }
    if(starting){
      for(let i=1;i<samples;i++) positions.array.copyWithin(i*6,0,6)
    }
    positions.needsUpdate=true
  }
}

// The rigid ornament moves as one piece. Bake its small parts once per material.
function ornament(group){
  const batches=new Map()
  group.updateMatrixWorld(true)
  group.traverse(o=>{
    if(!o.isMesh) return
    const geo=o.geometry.index?o.geometry.toNonIndexed():o.geometry.clone()
    if(o.matrixWorld.determinant()<0){
      for(const attribute of Object.values(geo.attributes)){
        const n=attribute.itemSize
        for(let i=0;i<attribute.count;i+=3){
          for(let k=0;k<n;k++){
            const j=i*n+k,tmp=attribute.array[j]
            attribute.array[j]=attribute.array[j+n]
            attribute.array[j+n]=tmp
          }
        }
      }
    }
    geo.applyMatrix4(o.matrixWorld)
    if(!batches.has(o.material)) batches.set(o.material,[])
    batches.get(o.material).push(geo)
  })
  group.clear()
  for(const [material,parts] of batches) group.add(new T.Mesh(mergeGeometries(parts),material))
}

// A hammered circlet with raised edges, enamel cabochons and a fleur at each point.
function circlet(dark){
  const crown=new T.Group()
  const gold=new T.MeshStandardMaterial({color:dark?0xa28060:0xc99952,metalness:.85,roughness:.42})
  const inset=new T.MeshStandardMaterial({color:0x71231a,metalness:.5,roughness:.21})
  const band=new T.Mesh(new T.CylinderGeometry(.106,.104,.032,64,1,true),gold)
  crown.add(band)
  const rim=new T.TorusGeometry(.106,.003,6,64)
  for(const y of [-.016,.016]){
    const ring=new T.Mesh(rim,gold)
    ring.rotation.x=Math.PI/2;ring.position.y=y;crown.add(ring)
  }
  const pattern=new T.Shape()
  pattern.moveTo(-.024,0)
  pattern.quadraticCurveTo(-.029,.03,-.014,.021)
  pattern.bezierCurveTo(-.021,.013,-.004,.006,-.005,.023)
  pattern.lineTo(-.01,.035);pattern.lineTo(0,.062);pattern.lineTo(.01,.035);pattern.lineTo(.005,.023)
  pattern.bezierCurveTo(.004,.006,.021,.013,.014,.021)
  pattern.quadraticCurveTo(.029,.03,.024,0)
  const tip=new T.ExtrudeGeometry(pattern,{depth:.003,bevelThickness:.001,bevelSize:.001,bevelSegments:1,curveSegments:4})
  const gem=new T.OctahedronGeometry(.011)
  for(let i=0;i<12;i++){
    const node=new T.Group();node.rotation.y=i*Math.PI/6;crown.add(node)
    const point=new T.Mesh(tip,gold)
    point.position.set(0,.014,.103);point.scale.y=(i%2?.56:1)*(dark?2.3:1)
    node.add(point)
    const jewel=new T.Mesh(gem,i%2?gold:inset)
    jewel.position.z=.106;jewel.scale.set(.76,1,.65);node.add(jewel)
  }
  ornament(crown)
  crown.scale.z=1.18
  return crown
}

function regalia(body,glow){
  const crest=new T.Group()
  const metal=new T.MeshStandardMaterial({color:0xb78b45,metalness:.84,roughness:.32})
  const ember=new T.SpriteMaterial({map:glow,color:0xff430f,transparent:true,blending:T.AdditiveBlending,depthWrite:false})
  const eyes=new T.Group()
  for(const s of [-1,1]){
    const eye=new T.Sprite(ember)
    eye.scale.set(.092,.031,1);eye.position.set(s*.044,-.045,.158)
    eyes.add(eye)
    // Swept iron vanes on the sides of the helm.
    for(let i=0;i<5;i++){
      const quill=new T.Shape()
      quill.moveTo(0,0)
      quill.bezierCurveTo(.024,.08,.078,.143,.074,.285)
      quill.bezierCurveTo(.133,.157,.098,.082,.041,0)
      const fin=new T.Mesh(new T.ExtrudeGeometry(quill,{depth:.007,bevelThickness:.002,bevelSize:.002,bevelSegments:1}),metal)
      fin.position.set(s*(.09+i*.008),-.098+i*.006,-i*.016)
      fin.scale.set(s,1-i*.086,1)
      fin.rotation.set(-.25-i*.125,0,-s*i*.205)
      crest.add(fin)
    }
  }
  ornament(crest)
  const cloth=new T.PlaneGeometry(1,1,24,28)
  const fabric=new T.MeshStandardMaterial({side:T.DoubleSide,roughness:.94})
  const cloak=new T.Mesh(cloth,fabric)
  cloak.castShadow=true
  body.add(crest,eyes,cloak)
  const pos=cloth.attributes.position
  const fray=Array.from({length:25},(_,i)=>.08*Math.sin(i*6.9)+.14*Math.sin(i*14.7)**6)
  const shades=[0,0x172235,0x53231a,0x211717]
  let drag=0
  return (helm,stage,rage,t,shoulder,twist,pace,dt)=>{
    crest.visible=stage>=2
    crest.position.copy(helm.position);crest.rotation.copy(helm.rotation)
    crest.scale.setScalar(stage===3?1.12:1)
    metal.color.setHex(stage===3?0x494244:0xb78b45)
    metal.emissive.setHex(rage?0x621600:0)
    eyes.visible=stage>=2
    eyes.position.copy(helm.position);eyes.rotation.copy(helm.rotation)
    ember.opacity=rage?1:stage===3?.86:.44
    cloak.visible=stage>0
    if(!cloak.visible) return
    fabric.color.setHex(shades[stage])
    const width=.5+stage*.18, length=.64+stage*.23
    drag=T.MathUtils.damp(drag,Math.min(1,pace/2),6,dt)
    cloak.rotation.y=T.MathUtils.damp(cloak.rotation.y,twist*.66,8,dt)
    cloak.position.copy(shoulder)
    for(let i=0;i<pos.count;i++){
      const j=i%25,x=j/24-.5,y=Math.floor(i/25)/28
      const folds=Math.sin(x*31+y*2+t*1.65)*(.014+y*.029)
      const drop=y*length-fray[j]*y**9-.06*y*Math.sin(t*3+x*6)
      const pool=Math.max(0,drop-shoulder.y+.04)
      pos.setXYZ(i,x*(.61+(width-.61)*y)+y*.09*Math.sin(t*2+y*4),
        -drop+pool+Math.min(1,pool)*Math.abs(folds),
        -.16-.31*y-folds-y*y*(.14+.33*drag)+x*x*.33+pool)
    }
    pos.needsUpdate=true
    cloth.computeVertexNormals()
  }
}

function weapon(model,kind){
  const holder=new T.Group()
  const item=model.clone()
  holder.add(item)
  if(kind==='blade'){
    item.rotation.z=-Math.PI/2
    item.position.y=.59
    holder.scale.set(.82,.89,.92)
  }else{
    item.position.y=kind==='mace'?.66:.47
    holder.scale.setScalar(kind==='mace'?.78:1.16)
  }
  item.traverse(o=>{if(o.isMesh) o.castShadow=true})
  return holder
}

export function knight(parent,assets,glow,enemy=false){
  const root=new T.Group(),body=new T.Group()
  parent.add(root);root.add(body)
  const model=enemy?assets.gothic:assets.guard
  body.add(model)
  model.updateMatrixWorld(true)
  const bones={}
  model.traverse(o=>{
    if(o.isMesh){
      o.castShadow=true
      o.material.side=T.FrontSide
      o.material.envMapIntensity=enemy?1.35:1.25
      o.material.roughness=enemy?.91:.84
    }
    if(o.isBone) bones[o.name]={node:o,rest:o.getWorldQuaternion(new T.Quaternion()),local:o.quaternion.clone()}
  })
  const bind=Object.values(bones).filter(bone=>!bone.node.name.startsWith('Hem_'))
  const motion=movement(assets.motion,body,bones,enemy)
  const polearm=enemy?polearmGrip(bones,body):null
  const headRotation=new T.Quaternion(),smoothAim=v()
  let actor,orientation=0,weight=0
  const skin=model.getObjectByName('char1')
  const material=skin.material
  const flow=enemy?null:mantle(bones)
  const helm=circlet(enemy)
  const dress=enemy?regalia(body,glow):null
  body.add(helm)
  if(enemy) helm.scale.multiplyScalar(1.27)
  const kinds=enemy?['blade','mace','halberd','axe']:['blade']
  const weapons=kinds.map(kind=>weapon(assets[kind],kind))
  body.add(...weapons)
  const trail=makeTrail(body,enemy)
  const tip=v()
  const halo=new T.Sprite(new T.SpriteMaterial({map:glow,color:0xff6c24,blending:T.AdditiveBlending,depthWrite:false}))
  const healing=enemy?null:new T.PointLight(0xffb948,0,2.4)
  if(healing) body.add(healing)
  if(enemy) body.add(halo)
  let heat=0
  const shade=new T.Mesh(new T.PlaneGeometry(1.8,1.34),new T.MeshBasicMaterial({map:glow,color:0x000000,transparent:true,depthWrite:false,opacity:.85}))
  shade.rotation.x=-Math.PI/2;shade.position.y=.028;root.add(shade)

  const worldQ=new T.Quaternion(),temp=new T.Quaternion(),delta=new T.Quaternion()
  const inverse=new T.Matrix4()
  const euler=new T.Euler(),aim=v(),hand=v(),elbow=v(),head=v(),shoulder=v()
  function pose(name,x,y,z){
    const bone=bones[name]
    delta.setFromEuler(euler.set(x,y,z,'YXZ'))
    bone.node.parent.getWorldQuaternion(temp).invert()
    bone.node.quaternion.copy(temp).multiply(worldQ).multiply(delta).multiply(bone.rest)
  }
  function position(name,out){
    return out.setFromMatrixPosition(bones[name].node.matrixWorld).applyMatrix4(inverse)
  }
  const palette=[0xd8d4ce,0x99b5ca,0xd6b789,0xab8f85]
  function animate(f,duel,t,title,dt){
    const {stage,attack}=duel
    const a=f.action, tick=f.time
    const pivoting=enemy?f.spin/duel.boss.turn:0
    weight=T.MathUtils.damp(weight,Math.min(1,f.pace/2.5),12,dt)
    const walk=Math.sin(f.walk)*Math.max(weight,Math.abs(pivoting)*.51)
    const heavy=a==='heavy',striking=heavy||a==='slash'
    const wind=a==='wind'?clamp(tick/attack.wind):0
    const ready=a==='wind'?smooth(wind*1.33):0
    const cut=a==='strike'?smooth(tick/.28):0
    const recover=a==='recover'?1-smooth(tick/.66):0
    const hurt=a==='stagger'?Math.sin(tick*8.7):0
    const heal=a==='heal'?Math.sin(tick*3.3):0
    const blow=striking?tick/(heavy?1.04:.54):0
    const lift=striking?smooth(blow*3.5)*(1-smooth((blow-.29)*3.1)):0
    const release=striking?smooth((blow-.29)*3.2)*(1-smooth((blow-.65)*2.86)):0
    const raised=ready+(a==='strike'?1-cut:0)+lift
    const down=cut+recover+release
    const overhead=enemy&&!duel.online?attack?.kind==='cleave':heavy
    const thrust=enemy&&attack?.kind==='thrust'
    const swing=raised-down
    const lean=(title?.018:.08)+.12*weight+down*.29-.19*hurt
    const twist=(title?.08:.18)+swing*(overhead?.28:.79)+pivoting*.25
    root.position.set(f.x,0,f.z)
    const dodge=duel.online?f:duel
    const yaw=title?-.48:a==='roll'&&dodge.tumble?dodge.rollAngle:f.yaw
    const reset=actor!==f
    actor=f
    const deltaYaw=Math.atan2(Math.sin(yaw-orientation),Math.cos(yaw-orientation))
    orientation=reset||enemy?yaw:orientation+deltaYaw*(1-Math.exp(-dt*(a==='roll'?26:16)))
    root.rotation.y=orientation
    root.scale.setScalar(enemy&&!duel.online?1.11+stage*.09:1.055)
    if(enemy) root.scale.x*=1+stage*.046
    for(const bone of bind) bone.node.quaternion.copy(bone.local)
    body.getWorldQuaternion(worldQ)
    pose('Spine02',lean*.4,twist*.32,0)
    pose('Spine01',lean*.8,twist*.68,0)
    pose('Spine',lean+Math.sin(t*2.4)*.016,twist,0)
    const nod=title?.14+Math.sin(t*.57)*.024:lean*.48
    const glance=title?-.19+.041*Math.sin(t*.48):twist*.24+pivoting*.4
    pose('Head',nod,glance,hurt*.15)
    for(const sign of [-1,1]){
      const s=sign<0?'Right':'Left'
      const drop=enemy?.16:1.11
      if(sign===1){
        pose('LeftArm',walk*.29-.23+.53*raised-.83*heal,twist, -drop+.09+raised*.42)
        pose('LeftForeArm',walk*.23-.68-1.71*heal,.32+twist,-drop-.18)
      }else{
        pose('RightArm',-.29-walk*.13-raised*(thrust?-.38:overhead?1.96:.82)-down*1.18,twist,
          drop-.06-raised*(overhead?.24:.74))
        pose('RightForeArm',-.98-walk*.18-raised*(thrust?.04:overhead?1.77:.49)-down*.78,twist*.93,drop+.19)
        if(title){
          pose('RightArm',-.31,.34,1.18)
          pose('RightForeArm',-1.38,1.08,1.27)
        }
      }
    }
    aim.set(-.72-raised*(overhead?-.7:.95)+down*1.68,
      .56+raised*(thrust?-.69:1.5)-down*.81,1.1+down*.84-raised*(thrust?-.37:1.55)).normalize()
    if(title){
      aim.set(-.39,1,-.07).normalize()
      headRotation.setFromEuler(euler.set(nod,glance,0))
    }else motion(f,duel,t,dt,aim,headRotation)
    if(flow) flow(f,t,dt,orientation,twist)
    if(title){
      bones.Head.node.updateWorldMatrix(true,false)
      bones.RightHand.node.updateWorldMatrix(true,false)
    }
    inverse.copy(body.matrixWorld).invert()
    smoothAim.lerp(aim,reset?1:1-Math.exp(-dt*(striking||a==='strike'?78:31))).normalize()
    position('Head',head)
    helm.visible=!enemy||stage===3
    helm.position.copy(head).add(aim.set(0,enemy?.192:.158,enemy?-.018:.04).applyQuaternion(headRotation))
    helm.quaternion.copy(headRotation)
    if(enemy){
      dress(helm,stage,duel.enraged,t,position('neck',shoulder),twist,f.pace,dt)
    }
    if(enemy && stage===2 && a!=='dead'){
      polearm(hand,smoothAim,raised,down,attack?.kind,walk)
    }else{
      position('RightHand',hand);position('RightForeArm',elbow)
      hand.addScaledVector(aim.subVectors(hand,elbow).normalize(),.09)
    }
    const weapon=weapons[enemy?stage:0]
    for(const w of weapons) w.visible=w===weapon
    weapon.position.copy(hand)
    weapon.quaternion.setFromUnitVectors(up,smoothAim)
    if(title) weapon.rotateY(-.32)
    tip.copy(hand).addScaledVector(smoothAim,enemy?[1.37,1.23,1.65,1.65][stage]:1.37)
    trail(hand,tip,a==='strike'||(striking&&blow>.26&&blow<.71))
    halo.position.copy(hand).addScaledVector(smoothAim,1.09)
    const warning=a==='wind'||a==='strike'||(enemy&&duel.online&&striking&&blow<.55)
    halo.visible=warning;halo.scale.setScalar(.68+wind*1.37)
    halo.material.opacity=.54+.46*wind
    heat=warning?4+wind*16:0
    if(enemy&&duel.online&&heal) heat=heal*7
    if(healing){
      healing.position.copy(head);healing.position.z-=.36;healing.intensity=heal*7
    }
    if(enemy) material.color.setHex(palette[stage])
    material.emissive.setHex(0xff5621).multiplyScalar(f.flash*.85)
    if(enemy && duel.enraged) material.emissive.r+=.055+.025*Math.sin(t*5)
  }
  return {root,animate,halo,get heat(){return heat}}
}
