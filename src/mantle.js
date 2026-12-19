import {Euler,MathUtils,Quaternion} from 'three'

// The five panels are skinned into guard.glb, with bilinear weights across
// neighbouring rows and columns. The GPU deforms the cloth in both passes.
const rows=7,columns=5
const clamp=MathUtils.clamp

export function mantle(bones){
  const joints=Array.from({length:columns*rows},(_,i)=>bones[`Hem_${Math.floor(i/rows)}_${i%rows}`])
  const pitch=new Float64Array(joints.length),sway=pitch.slice()
  const liftSpeed=pitch.slice(),swaySpeed=pitch.slice()
  const rotation=new Quaternion(),angles=new Euler()
  let actor,lastX,lastZ,lastAngle,wind=0,drift=0,turn=0

  return (f,t,dt,yaw,twist)=>{
    const heading=yaw+twist*.68
    if(actor!==f){
      actor=f;lastX=f.x;lastZ=f.z;lastAngle=heading
      wind=drift=turn=0
      pitch.fill(0);sway.fill(0);liftSpeed.fill(0);swaySpeed.fill(0)
    }
    const inv=dt>0?1/dt:0
    const vx=(f.x-lastX)*inv,vz=(f.z-lastZ)*inv
    const sin=Math.sin(yaw),cos=Math.cos(yaw)
    const rate=Math.sin(heading-lastAngle)*inv
    lastX=f.x;lastZ=f.z;lastAngle=heading
    // Inertia is driven by actual displacement, including lunges, dodges and
    // knockback. Short substeps keep the springs stable on variable refresh rates.
    wind=MathUtils.damp(wind,clamp((vx*sin+vz*cos)/3.65,-.35,1.42),10,dt)
    drift=MathUtils.damp(drift,clamp((vx*cos-vz*sin)/3.65,-1.35,1.35),11,dt)
    turn=MathUtils.damp(turn,clamp(rate/5,-1.3,1.3),10,dt)
    const roll=f.action==='roll'?Math.sin(f.time*Math.PI/.51):0
    const steps=Math.max(1,Math.ceil(dt*90)),h=dt/steps
    for(let step=0;step<steps;step++){
      const clock=t-dt+(step+1)*h
      for(let i=0;i<joints.length;i++){
        const row=i%rows,side=Math.floor(i/rows)*.5-1,depth=row/(rows-1)
        const flutter=Math.sin(clock*4.6-row*1.22+side*2.18)+.52*Math.sin(clock*7.5-row*.74-side*3.6)
        const gust=flutter*(.09+.18*depth+.085*Math.abs(wind))
        const fullness=Math.sin(depth*Math.PI)
        const lift=.13+wind*(.32+.32*fullness)+Math.abs(drift)*.21+Math.abs(turn)*.13+side*turn*.17+gust-roll*.12
        const cross=depth*(-.72*drift+.63*turn+.24*Math.cos(clock*3.7-row*.98+side)+side*.17*wind)
        const k=22-depth*11
        const targetLift=row?pitch[i-1]*.44+lift*.56:0
        const targetSway=row?sway[i-1]*.46+cross*.54:0
        const left=i<rows?i:i-rows,right=i>=joints.length-rows?i:i+rows
        // Neighbour coupling keeps the fabric continuous while allowing the
        // two corners to curl and settle at different times.
        liftSpeed[i]+=h*((targetLift-pitch[i])*k*k-1.31*k*liftSpeed[i]+48*(pitch[left]+pitch[right]-2*pitch[i]))
        swaySpeed[i]+=h*((targetSway-sway[i])*k*k-1.32*k*swaySpeed[i]+61*(sway[left]+sway[right]-2*sway[i]))
      }
      for(let i=0;i<joints.length;i++){
        pitch[i]=clamp(pitch[i]+h*liftSpeed[i],-.08,1.25)
        sway[i]=clamp(sway[i]+h*swaySpeed[i],-.77,.77)
      }
    }
    for(let i=0;i<joints.length;i++){
      const row=i%rows,side=Math.floor(i/rows)*.5-1
      const x=row?pitch[i]-pitch[i-1]:pitch[i]
      const z=row?sway[i]-sway[i-1]:sway[i]
      const curl=row?.059*Math.sin(t*4.2+side*3-row*.93)+.021*side:0
      rotation.setFromEuler(angles.set(x,curl,z))
      const joint=joints[i]
      joint.node.quaternion.copy(joint.local).multiply(rotation)
    }
  }
}
