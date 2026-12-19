import * as T from 'three'
import {knight} from './knight.js'
import {court,rand} from './court.js'

function gradient(stops){
  const canvas=document.createElement('canvas');canvas.width=canvas.height=128
  const c=canvas.getContext('2d'),g=c.createRadialGradient(64,64,0,64,64,64)
  for(const [offset,color] of stops) g.addColorStop(offset,color)
  c.fillStyle=g;c.fillRect(0,0,128,128)
  return new T.CanvasTexture(canvas)
}

function fire(lights,glow){
  const flame=gradient([[0,'#ffffe7'],[.2,'#ffdb73'],[.56,'#ff5c0e9a'],[1,'#ff390000']])
  const sprite=(parent,map,color)=>{
    const item=new T.Sprite(new T.SpriteMaterial({map,color,transparent:true,depthWrite:false,blending:T.AdditiveBlending}))
    parent.add(item);return item
  }
  const sources=lights.map(({holder},i)=>{
    const halo=sprite(holder,glow,0xff620e)
    halo.scale.setScalar(4.3);halo.material.opacity=.53
    const tongues=Array.from({length:8},()=>sprite(holder,flame,0xffcb81))
    const light=i%2?null:new T.PointLight(0xff711e,48,9)
    if(light){holder.add(light);light.position.set(0,.24,.25)}
    return {halo,light,tongues}
  })
  return t=>{
    for(const [i,{light,tongues,halo}] of sources.entries()){
      if(light) light.intensity=78+8*Math.sin(t*15+i)+9*Math.cos(27*t)
      halo.material.opacity=.46+.055*Math.sin(t*7+i)
      for(const [j,part] of tongues.entries()){
        const p=(t*1.8+j*.125)%1
        part.position.set(.18*Math.sin(7*t+j+i)*p,.065+p*.7,0)
        part.scale.set(.4-p*.25,.64-p*.4,1)
        part.material.rotation=.4*Math.cos(8*t+i+j)
        part.material.opacity=(1-p)**1.5
      }
    }
  }
}

export function createWorld(canvas,assets){
  const renderer=new T.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'})
  renderer.toneMapping=T.ACESFilmicToneMapping
  renderer.toneMappingExposure=.94
  renderer.shadowMap.enabled=true
  renderer.shadowMap.type=T.PCFSoftShadowMap
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(49,1,.05,112)
  const glow=gradient([[0,'#fff'],[.24,'#ffffff95'],[.6,'#ffffff25'],[1,'#ffffff00']])
  assets.sky.mapping=T.EquirectangularReflectionMapping
  scene.background=scene.environment=assets.sky
  scene.environmentIntensity=1.36;scene.backgroundIntensity=.92
  scene.backgroundRotation.set(.1,1.45,0)
  scene.fog=new T.FogExp2(0x636771,.048)
  const key=new T.DirectionalLight(0xc1d6f3,2.22)
  key.position.set(-10,13,-11);key.castShadow=true
  key.shadow.mapSize.set(1024,1024)
  Object.assign(key.shadow.camera,{left:-10,right:10,top:10,bottom:-10,near:1,far:38})
  key.shadow.normalBias=.025;key.shadow.bias=-.0003
  const fill=new T.HemisphereLight(0x9ebce0,0x706052,.67)
  const rim=new T.DirectionalLight(0xff8442,2.68)
  rim.position.set(3,2.6,-7)
  const firelight=new T.PointLight(0xffba72,8,5)
  const cool=new T.DirectionalLight(0xa6ccff,1.72)
  cool.position.set(4,4,8);scene.add(cool)
  scene.add(key,fill,rim,firelight)
  const lights=court(scene,assets)
  const flicker=fire(lights,glow)
  const hero=knight(scene,assets,glow),foe=knight(scene,assets,glow,true)
  const motes=[]
  for(let i=0;i<790;i++) motes.push((rand()-.5)*23,rand()*8,(rand()-.5)*23)
  const sparks=new T.BufferGeometry();sparks.setAttribute('position',new T.Float32BufferAttribute(motes,3))
  scene.add(new T.Points(sparks,new T.PointsMaterial({color:0xff9b32,size:.046,transparent:true,map:glow,depthWrite:false,blending:T.AdditiveBlending})))
  const contact=new T.PointLight(0xffb135,0,3.2);scene.add(contact)
  const fragments=new T.InstancedMesh(new T.BoxGeometry(.014,.014,.115),new T.MeshBasicMaterial({color:0xffb752}),38)
  fragments.visible=false;fragments.frustumCulled=false;scene.add(fragments)
  const particles=Array.from({length:fragments.count},()=>({particle:new T.Object3D(),velocity:new T.Vector3()}))
  let shake=0,sparkTime=0,angle=0,lastStage=-1
  function impact(f,jolt){
    shake=jolt?.078:0;sparkTime=.36
    contact.position.set(f.x,1.32,f.z)
    fragments.visible=true
    for(const {particle,velocity} of particles){
      particle.position.copy(contact.position)
      velocity.set(rand()-.5,rand()-.27,rand()-.5).multiplyScalar(6)
      particle.lookAt(particle.position.clone().add(velocity))
    }
  }
  function resize(){
    const w=innerWidth,h=innerHeight
    renderer.setPixelRatio(Math.min(devicePixelRatio,1.75,Math.sqrt(2150000/(w*h))))
    renderer.setSize(w,h,false)
    camera.aspect=w/h;camera.fov=w<h?58:47
    camera.updateProjectionMatrix()
  }
  resize();window.addEventListener('resize',resize)
  const target=new T.Vector3(),eye=new T.Vector3(),side=new T.Vector3(),back=new T.Vector3()
  const follow=new T.Vector3(),look=new T.Vector3()
  let current
  function render(duel,t,dt,title){
    const p=duel.player,e=duel.enemy
    if(lastStage!==duel.stage){
      lastStage=duel.stage
      scene.fog.color.set([0x66666a,0x546371,0x836451,0x6c4134][lastStage])
      fill.color.set([0xbccfe0,0x9eb8d9,0xe0c8ae,0xe0937c][lastStage])
      angle=0
    }
    hero.animate(p,duel,t,title,dt)
    foe.root.visible=!title
    if(!title) foe.animate(e,duel,t,false,dt)
    flicker(t)
    const pos=sparks.attributes.position
    for(let i=0;i<pos.count;i++){
      pos.setY(i,(pos.getY(i)+dt*(.19+(i%7)*.067))%8)
      pos.setX(i,pos.getX(i)+.23*dt*Math.sin(t+i))
    }
    pos.needsUpdate=true
    if(sparkTime>0){
      sparkTime-=dt
      particles.forEach(({particle,velocity},i)=>{
        particle.position.addScaledVector(velocity,dt);velocity.y-=dt*9
        particle.updateMatrix();fragments.setMatrixAt(i,particle.matrix)
      })
      fragments.instanceMatrix.needsUpdate=true;fragments.visible=sparkTime>0
      contact.intensity=Math.max(0,sparkTime-.19)*108
    }
    const portrait=camera.aspect<.88
    scene.fog.density=title?.092:.052
    scene.environmentIntensity=title?.76:1.85
    cool.intensity=title?.64:2.14
    if(title){
      const r=portrait?1.61:1.37
      eye.set(.03+Math.sin(t*.18)*.044,portrait?1.52:1.63,p.z+r)
      target.set(portrait?-.08:-camera.aspect*.311,portrait?1.925:1.6,p.z)
      firelight.position.set(-1.39,2.18,p.z+.57);firelight.intensity=3.3+Math.sin(t*9)*.23
    }else{
      firelight.intensity=0
      const desired=Math.atan2(p.x-e.x,p.z-e.z)
      if(current!==duel) angle=desired
      const swivel=Math.atan2(Math.sin(desired-angle),Math.cos(desired-angle))*(1-Math.exp(-dt*11))
      angle+=T.MathUtils.clamp(swivel,-dt*5.9,dt*5.9)
      back.set(Math.sin(angle),0,Math.cos(angle));side.set(back.z,0,-back.x)
      const shift=portrait?.91:1.25
      eye.set(p.x,portrait?3.17:2.66,p.z).addScaledVector(back,portrait?3.98:3.28).addScaledVector(side,shift)
      target.set(p.x,duel.result==='defeat'?.72:1.12+duel.stage*.082,p.z).addScaledVector(back,-Math.min(duel.gap,4.3)).addScaledVector(side,shift*.24)
      const dist=Math.hypot(eye.x,eye.z)
      if(dist>9.72){eye.x*=9.72/dist;eye.z*=9.72/dist}
    }
    for(const {holder,obj} of lights) holder.visible=obj.visible=eye.distanceToSquared(holder.position)>3.85
    const snap=title||current!==duel
    current=duel
    follow.lerp(eye,snap?1:1-Math.exp(-dt*13))
    look.lerp(target,snap?1:1-Math.exp(-dt*17))
    camera.position.copy(follow)
    if(shake>0){
      shake=Math.max(0,shake-dt*.52)
      camera.position.x+=Math.sin(shake*124)*shake*.53
      camera.position.y+=Math.sin(shake*79)*shake*.68
    }
    camera.lookAt(look)
    renderer.render(scene,camera)
  }
  return {render,impact}
}
