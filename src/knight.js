import * as T from 'three'

const v=(x=0,y=0,z=0)=>new T.Vector3(x,y,z)
const up=v(0,1,0)
const clamp=x=>Math.min(1,Math.max(0,x))
const smooth=x=>clamp(x)**2*(3-2*clamp(x))

// Sample the actual moving blade instead of drawing a fixed arc around the fighter.
function makeTrail(parent,enemy){
  const samples=11,positions=new T.BufferAttribute(new Float32Array(samples*6),3)
  const geometry=new T.BufferGeometry(),indices=[],colors=[]
  for(let i=0;i<samples;i++){
    const fade=1-i/(samples-1),j=i*2
    colors.push(.04*fade,.03*fade,.01*fade,fade,fade,fade)
    if(i) indices.push(j-2,j-1,j,j,j-1,j+1)
  }
  geometry.setIndex(indices)
  geometry.setAttribute('position',positions)
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  const mat=new T.MeshBasicMaterial({color:enemy?0xff7125:0xffdf9b,vertexColors:true,side:T.DoubleSide,blending:T.AdditiveBlending,transparent:true,depthWrite:false})
  const strip=new T.Mesh(geometry,mat)
  strip.frustumCulled=false;strip.visible=false;parent.add(strip)
  mat.opacity=.42
  const point=v()
  return (from,to,active)=>{
    const starting=!strip.visible
    strip.visible=active
    if(!active) return
    positions.array.copyWithin(6,0,-6)
    for(const [i,u] of [[0,.23],[1,1]]){
      point.copy(from).lerp(to,u)
      positions.setXYZ(i,point.x,point.y,point.z)
    }
    if(starting){
      for(let i=1;i<samples;i++) positions.array.copyWithin(i*6,0,6)
    }
    positions.needsUpdate=true
  }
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
    point.position.set(0,.014,.103);point.scale.y=i%2?.56:1
    node.add(point)
    const jewel=new T.Mesh(gem,i%2?gold:inset)
    jewel.position.z=.106;jewel.scale.set(.76,1,.65);node.add(jewel)
  }
  crown.scale.z=1.18
  return crown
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
  const root=new T.Group(),pivot=new T.Group(),body=new T.Group()
  parent.add(root);root.add(pivot);pivot.add(body)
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
    if(o.isBone) bones[o.name]={node:o,rest:o.getWorldQuaternion(new T.Quaternion()),offset:o.getWorldPosition(v())}
  })
  const material=model.getObjectByName('char1').material
  const helm=circlet(enemy)
  body.add(helm)
  if(enemy) helm.scale.multiplyScalar(1.27)
  const kinds=enemy?['blade','mace','halberd','axe']:['blade']
  const weapons=kinds.map(kind=>weapon(assets[kind],kind))
  body.add(...weapons)
  const trail=makeTrail(body,enemy)
  const tip=v()
  const halo=new T.Sprite(new T.SpriteMaterial({map:glow,color:0xff6c24,blending:T.AdditiveBlending,depthWrite:false}))
  const heat=new T.PointLight(0xff6529,0,2.7)
  const healing=new T.PointLight(0xffb948,0,2.4)
  body.add(halo,heat,healing)
  const shade=new T.Mesh(new T.PlaneGeometry(1.8,1.34),new T.MeshBasicMaterial({map:glow,color:0x000000,transparent:true,depthWrite:false,opacity:.85}))
  shade.rotation.x=-Math.PI/2;shade.position.y=.028;root.add(shade)

  const worldQ=new T.Quaternion(),temp=new T.Quaternion(),delta=new T.Quaternion()
  const euler=new T.Euler(),aim=v(),hand=v(),elbow=v(),head=v()
  function pose(name,x,y,z){
    const bone=bones[name]
    delta.setFromEuler(euler.set(x,y,z,'YXZ'))
    bone.node.parent.getWorldQuaternion(temp).invert()
    bone.node.quaternion.copy(temp).multiply(worldQ).multiply(delta).multiply(bone.rest)
  }
  function position(name,out){
    return body.worldToLocal(bones[name].node.getWorldPosition(out))
  }
  const palette=[0xd8d4ce,0x99b5ca,0xd6b789,0xab8f85]
  function animate(f,duel,t,title){
    const {stage,attack}=duel
    const a=f.action, tick=f.time
    const walking=f.moving, walk=walking?Math.sin(f.walk):0
    const roll=a==='roll'?clamp(tick/.51):0
    const tuck=Math.sin(Math.PI*roll)
    const fall=a==='dead'?smooth(tick/.95):0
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
    const overhead=enemy?attack?.kind==='cleave':heavy
    const thrust=enemy&&attack?.kind==='thrust'
    const swing=raised-down
    const lean=(title?.018:.08)+.12*Number(walking)+down*.29-.19*hurt+.56*fall
    const twist=(title?.08:.18)+swing*(overhead?.28:.79)
    root.position.set(f.x,0,f.z)
    root.rotation.y=title?-.48:roll?duel.rollAngle:f.yaw
    root.scale.setScalar(enemy?1.17+stage*.034:1.055)
    pivot.position.y=1-.045*Math.abs(walk)-tuck*.49-.71*fall-.04*down
    pivot.rotation.x=roll*2*Math.PI+fall*1.12
    body.position.y=-1
    body.getWorldQuaternion(worldQ)
    pose('Spine02',lean*.4,twist*.32,0)
    pose('Spine01',lean*.8,twist*.68,0)
    pose('Spine',lean+Math.sin(t*2.4)*.016,twist,0)
    const nod=title?.14+Math.sin(t*.57)*.024:lean*.48
    const glance=title?-.19+.041*Math.sin(t*.48):twist*.24
    pose('Head',nod,glance,hurt*.15)
    for(const sign of [-1,1]){
      const s=sign<0?'Right':'Left'
      const stride=sign*walk*.58
      pose(s+'UpLeg',stride-sign*.11-tuck*1.35-fall*.7,sign*.06,sign*.055)
      pose(s+'Leg',stride*.84+Math.max(0,stride)*.49+tuck*1.16,sign*.06,sign*.054)
      pose(s+'Foot',stride*.33,sign*.085,0)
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
    position('Head',head)
    helm.visible=!enemy||stage===3
    helm.position.copy(head).add(aim.set(0,enemy?.192:.158,enemy?-.018:.04).applyEuler(euler.set(nod,glance,0)))
    helm.rotation.set(nod,glance,0)
    position('RightHand',hand);position('RightForeArm',elbow)
    hand.addScaledVector(aim.subVectors(hand,elbow).normalize(),.09)
    const weapon=weapons[enemy?stage:0]
    for(const w of weapons) w.visible=w===weapon
    weapon.position.copy(hand)
    aim.set(-.72-raised*(overhead?-.7:.95)+down*1.68,
      .56+raised*(thrust?-.69:1.5)-down*.81,1.1+down*.84-raised*(thrust?-.37:1.55)).normalize()
    if(title) aim.set(-.39,1,-.07).normalize()
    weapon.quaternion.setFromUnitVectors(up,aim)
    if(title) weapon.rotateY(-.32)
    tip.copy(hand).addScaledVector(aim,enemy?[1.37,1.23,1.65,1.65][stage]:1.37)
    trail(hand,tip,a==='strike'||(striking&&blow>.26&&blow<.71))
    heat.position.copy(hand).addScaledVector(aim,1.09)
    halo.position.copy(heat.position)
    const warning=a==='wind'||a==='strike'
    halo.visible=warning;halo.scale.setScalar(.68+wind*1.37)
    halo.material.opacity=.54+.46*wind
    heat.intensity=warning?4+wind*16:0
    healing.position.copy(head);healing.position.z-=.36;healing.intensity=heal*7
    if(enemy) material.color.setHex(palette[stage])
    material.emissive.setHex(0xff5621).multiplyScalar(f.flash*.85)
  }
  return {root,animate}
}
