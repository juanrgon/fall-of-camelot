import {Euler,Quaternion,Vector3,MathUtils} from 'three'
import {footwork,weaponArm} from './kinematics.js'

// Baked 30 Hz samples: pelvis displacement, grip axis, then world-space
// rotation offsets from the reference T-pose. Each fighter has its own bind pose.
const names=['Hips','Spine02','Spine01','Spine','neck','Head',
  'LeftShoulder','LeftArm','LeftForeArm','LeftHand','LeftUpLeg','LeftLeg','LeftFoot','LeftToeBase',
  'RightShoulder','RightArm','RightForeArm','RightHand','RightUpLeg','RightLeg','RightFoot','RightToeBase']
const clips={stand:75,guard:50,walk:40,jog:28,hit:10,fall:72,roll:44,cut:46}
const stride=6+names.length*4
const offsets={}
let offset=0
for(const [name,count] of Object.entries(clips)){
  offsets[name]=offset
  offset+=stride*(count+1)
}
const clamp=x=>MathUtils.clamp(x,0,1)
const ramp=x=>MathUtils.smoothstep(x,0,1)
const wrap=angle=>Math.atan2(Math.sin(angle),Math.cos(angle))

export function movement(data,body,bones,enemy){
  const pose=names.map(()=>new Quaternion())
  const rig=names.map(name=>bones[name])
  const scale=new Vector3(),translation=new Vector3(),euler=new Euler()
  const inverseRest=rig.map(bone=>bone.rest.clone().invert())
  const corrections=names.map(name=>{
    // The Gothic rig starts with lowered arms instead of the captain's T-pose.
    if(!enemy||!/(Arm|Hand)$/.test(name)) return new Quaternion()
    const side=name.startsWith('Left')?1:-1
    return new Quaternion().setFromEuler(new Euler(0,0,side*1.16))
  })
  const origin=new Vector3(),axis=new Vector3(),a=new Vector3(),b=new Vector3()
  const qa=new Quaternion(),qb=new Quaternion(),parent=new Quaternion(),base=new Quaternion()
  const last=names.map(()=>new Quaternion())
  const idle=bones.Hips.node.position.clone()
  const upper=names.map(n=>/(Shoulder|Arm|Hand)$/.test(n))
  const leg=names.map(n=>/(Leg|Foot|ToeBase)$/.test(n))
  const facing=new Quaternion(),yAxis=new Vector3(0,1,0)
  const plant=footwork(bones,body),grip=weaponArm(bones,body)
  const hipsOffset=new Vector3(),reach=new Vector3(),blade=new Vector3()
  let travel=0,weight=0,heading=0,turn=0,current=null

  function sample(clip,phase,amount=1,armWeight=amount){
    if(amount<=0) return
    const frame=clamp(phase)*clips[clip]
    const i=offsets[clip]+Math.floor(frame)*stride
    const j=offsets[clip]+Math.ceil(frame)*stride
    const fraction=frame%1
    origin.lerp(a.fromArray(data,i).lerp(b.fromArray(data,j),fraction),amount)
    axis.lerp(a.fromArray(data,i+3).lerp(b.fromArray(data,j+3),fraction),armWeight)
    for(let k=0;k<names.length;k++){
      const index=6+k*4
      qa.fromArray(data,i+index).slerp(qb.fromArray(data,j+index),fraction)
      if(leg[k] && (clip==='walk'||clip==='jog')) qa.premultiply(facing)
      pose[k].slerp(qa,upper[k]?armWeight:amount)
    }
  }

  return function update(f,duel,t,dt,aim,headRotation){
    const action=f.action,time=f.time
    const reset=f!==current
    if(reset){
      current=f;weight=travel=heading=turn=0
    }
    const speed=f.pace
    const pivot=enemy?f.spin/duel.boss.turn:0
    const inputAngle=(enemy&&!duel.online)||speed<.1?0:wrap(Math.atan2(f.vx,f.vz)-f.yaw)
    const reverse=Math.abs(inputAngle)>Math.PI*.56
    const target=wrap(inputAngle-(reverse?Math.PI:0))
    heading+=wrap(target-heading)*(1-Math.exp(-dt*13))
    const lateral=Math.abs(Math.sin(heading))
    facing.setFromAxisAngle(yAxis,heading*.66)
    const amount=Math.max(clamp(speed/1.35),Math.abs(pivot)*.42)
    weight=MathUtils.damp(weight,amount,14,dt)
    const jogging=clamp((speed-1.95)/1.45)*(1-lateral*.65)
    const cycle=(1.39+1.84*jogging)*(enemy?1.11+duel.stage*.09:1.055)
    const prior=travel
    travel=(travel+dt*(reverse?-1:1)*(speed+.75*Math.abs(pivot))/cycle+1)%1
    if(Math.floor(prior*2)!==Math.floor(travel*2)&&speed>.6) duel.emit(enemy?'armorStep':'step')
    sample('stand',t%2.5/2.5)
    sample('guard',(t*.58)%1,.42,.32)
    sample('walk',travel,weight,weight*.45)
    sample('jog',(travel+.05)%1,weight*jogging*.83,weight*jogging*.27)
    // Keep the procedural guard and the independent thrust/sweep telegraphs.
    // Locomotion drives the legs while the right arm retains the weapon pose.
    // Refresh the two arm branches and head once. Reading each world quaternion
    // separately would recompose the entire spine for every shoulder and wrist.
    bones.LeftHand.node.updateWorldMatrix(true,false)
    bones.RightHand.node.updateWorldMatrix(true,false)
    bones.Head.node.updateWorldMatrix(true,false)
    body.matrixWorld.decompose(translation,base,scale)
    parent.copy(base).invert()
    for(let i=0;i<names.length;i++){
      const name=names[i]
      if(leg[i]||name==='Hips') continue
      rig[i].node.matrixWorld.decompose(translation,qa,scale)
      const procedural=qa.premultiply(parent).multiply(inverseRest[i]).multiply(qb.copy(corrections[i]).invert())
      const mix=upper[i]?(name.startsWith('Right')?.94:.76):.64
      pose[i].slerp(procedural,mix)
    }
    origin.y*=.66
    origin.x+=Math.sin(travel*2*Math.PI)*lateral*weight*.045
    const armed=action==='wind'||action==='strike'||action==='recover'
    const physical=armed||action==='slash'||action==='heavy'
    let contact=0
    if(physical){
      const heavy=action==='heavy'||(armed&&duel.attack.kind==='cleave')
      const stab=armed&&duel.attack.kind==='thrust'
      const sweep=armed&&duel.attack.kind==='sweep'
      const impact=heavy?.57:.235
      // Match the authored contact (frame 13) to the simulation. Stretch the
      // backswing, pass rapidly through contact, then let the weight settle.
      let phase,blend,relative
      if(armed){
        relative=action==='wind'?time-duel.attack.wind-.15:action==='strike'?time-.15:time+.17
        phase=action==='wind'?.207*ramp(time/duel.attack.wind):action==='strike'?.207+time*.54:.38+time*.75
        blend=action==='wind'?ramp(time/(duel.attack.wind*.8)):action==='recover'?1-ramp(time/.62):1
      }else{
        relative=time-impact
        phase=relative<0?.289*time/impact:.289+.57*relative/((heavy?1.04:.54)-impact)
        blend=ramp(time/.095)*(1-ramp((phase-.54)/.32))
      }
      const strength=blend*(stab?.28:heavy?.74:.64)
      sample('cut',phase,strength,stab?0:strength*.84)
      const through=ramp((relative+.153)/.274)
      contact=blend*(1-ramp((relative-.11)/.26))
      if(stab){
        const extension=ramp((relative+.15)/.15)*(1-ramp(relative/.26))
        reach.set(-.39+.24*extension,1.17+.14*extension,-.14+.95*extension)
        blade.set(.05,.04,1)
      }else if(heavy){
        const arc=(through-.52)*2.48-.42*ramp((-relative-.15)/.63)
        reach.set(-.24+.36*through,1.33-.65*Math.sin(arc),.02+.68*Math.cos(arc))
        blade.set(.18*(through-.56),-Math.sin(arc),Math.cos(arc))
      }else{
        const arc=(through-.53)*(sweep?3.9:2.92)
        reach.set(-.16+.55*Math.sin(arc),1.53-through*(sweep?.25:.53),.12+.59*Math.cos(arc))
        blade.set(Math.sin(arc),sweep?-.04:.45-through*.8,Math.cos(arc))
      }
      aim.lerp(axis,strength*.38).lerp(blade.normalize(),contact).normalize()
    }
    if(action==='heal') sample('stand',time*.3,.7,0)
    if(enemy && f.flash>0 && action!=='dead'){
      const hit=1-f.flash/.2
      sample('hit',hit,Math.sin(hit*Math.PI)*(armed?.18:.62))
    }
    if(action==='stagger') sample('hit',time/.36,1-ramp((time-.23)/.13))
    const dodge=duel.online?f:duel
    if(action==='roll'&&dodge.tumble){
      const phase=clamp(time/.51)
      const tuck=ramp(phase/.12)*(1-ramp((phase-.77)/.23))
      sample('roll',phase*.88,tuck)
      origin.y+=.115*tuck
      aim.lerp(a.set(-.75,.06,-.63),tuck).normalize()
    }else if(action==='roll'){
      // Keep the guard facing the opponent on a backstep or lateral dodge.
      // The trailing foot pushes off, then the lead knee flexes on landing.
      const phase=clamp(time/.51),air=Math.sin(phase*Math.PI)
      const side=dodge.dodgeSide,forward=-Math.sqrt(Math.max(0,1-side*side))
      const push=Math.sin(phase*Math.PI*2)
      origin.y+=air*.17-push*push*.073
      origin.x+=side*air*.084
      pose[1].premultiply(qa.setFromEuler(euler.set(.24*air,0,-side*push*.2)))
      for(let index=10;index<=18;index+=8){
        const foot=index===10?1:-1
        const lead=foot*(side<-.15?-1:1)
        const stretch=air*(.43+.46*push*lead)
        const bend=air*(.53-.31*lead*push)
        pose[index].premultiply(qa.setFromEuler(euler.set(-forward*stretch*lead-bend,0,side*stretch*lead)))
        pose[index+1].premultiply(qa.setFromEuler(euler.set(bend*.82,0,side*air*.12)))
        pose[index+2].premultiply(qa.setFromEuler(euler.set(air*.38,0,-side*air*.14)))
      }
      aim.y+=air*.36;aim.normalize()
    }
    if(action==='dead'){
      sample('fall',time/.99,ramp(time/.22))
      aim.lerp(a.set(-1,.04,.18),ramp(time/.5)).normalize()
    }
    if(action!=='roll' && action!=='dead') origin.y+=.026
    const response=reset?1:1-Math.exp(-dt*(action==='roll'||physical?56:21))
    turn=MathUtils.damp(turn,pivot*.25,16,dt)
    const hips=bones.Hips.node
    hipsOffset.lerp(origin,response)
    hips.position.copy(idle).addScaledVector(hipsOffset,100)
    // The rig is ordered parent first. A single forward pass keeps each parent
    // current, including the non-uniform scale on later knights.
    for(let i=0;i<rig.length;i++){
      const bone=rig[i]
      const q=pose[i].multiply(corrections[i]).multiply(bone.rest)
      if(leg[i]) q.premultiply(qa.setFromAxisAngle(yAxis,-turn))
      last[i].slerp(q,response)
      bone.node.parent.matrixWorld.decompose(translation,parent,scale)
      bone.node.quaternion.copy(parent.invert()).multiply(base).multiply(last[i])
      bone.node.updateWorldMatrix(false,false)
    }
    headRotation.copy(last[5]).multiply(inverseRest[5])
    plant(f,dt,travel,speed)
    if(!enemy||duel.stage!==2) grip(reach,contact)
  }
}
