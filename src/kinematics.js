import {MathUtils,Quaternion,Vector3} from 'three'

const point=()=>new Vector3()
const axis=point(),pole=point(),joint=point(),delta=point()
const start=point(),mid=point(),end=point()
const rotate=new Quaternion(),parent=new Quaternion(),orientation=new Quaternion()

// Rotate in world space without imposing either rig's local bone conventions.
function aimBone(bone,from,to){
  rotate.setFromUnitVectors(from.normalize(),to.normalize())
  bone.parent.getWorldQuaternion(parent)
  rotate.multiply(parent)
  bone.quaternion.premultiply(rotate.premultiply(parent.invert()))
}

function solve(upper,lower,tip,target,bend){
  upper.getWorldPosition(start);lower.getWorldPosition(mid);tip.getWorldPosition(end)
  tip.getWorldQuaternion(orientation)
  const a=start.distanceTo(mid),b=mid.distanceTo(end)
  axis.subVectors(target,start)
  const reach=MathUtils.clamp(axis.length(),Math.abs(a-b)+.001,a+b-.0002)
  axis.normalize()
  const along=(a*a-b*b+reach*reach)/(2*reach)
  pole.copy(bend).addScaledVector(axis,-bend.dot(axis)).normalize()
  joint.copy(axis).multiplyScalar(along).addScaledVector(pole,Math.sqrt(Math.max(0,a*a-along*along)))
  aimBone(upper,delta.subVectors(mid,start),joint)
  lower.getWorldPosition(mid);tip.getWorldPosition(end)
  aimBone(lower,delta.subVectors(end,mid),joint.copy(start).addScaledVector(axis,reach).sub(mid))
  // Preserve the sampled wrist/ankle angle after repositioning the elbow/knee.
  tip.quaternion.copy(lower.getWorldQuaternion(parent).invert()).multiply(orientation)
}

export function footwork(bones,body){
  const feet=['Left','Right'].map((side,i)=>({
    hip:bones[side+'UpLeg'].node,knee:bones[side+'Leg'].node,ankle:bones[side+'Foot'].node,
    side:i?-1:1,anchor:point(),planted:false,weight:0,
  }))
  const bend=point(),target=point(),world=new Quaternion(),scale=point()
  let actor
  return (f,dt,phase,speed)=>{
    const reset=f!==actor
    actor=f
    body.getWorldQuaternion(world);body.getWorldScale(scale)
    const floor=.147*scale.y
    const moving=speed>.28
    for(const foot of feet){
      const {side,hip,knee,ankle,anchor}=foot
      // The two feet plant half a cycle apart. Release before the heel lifts
      // or the character moves too far from a pinned contact.
      const cycle=(phase+(side<0?.5:0))%1
      ankle.getWorldPosition(target)
      if(reset){foot.weight=0;foot.planted=false}
      if(f.action==='roll'||f.action==='dead'){
        foot.weight=0;foot.planted=false
        continue
      }
      const stance=moving?cycle<(speed>2.5?.26:.4):target.y<floor+.093
      const supported=stance && target.y<floor+.17 && (f.action==='idle'||f.action==='wind'||f.action==='recover')
      if(!supported||anchor.distanceToSquared(target)>.083) foot.planted=false
      if(!foot.planted && supported && foot.weight<.32){
        anchor.copy(target);anchor.y=floor;foot.planted=true
      }
      foot.weight=MathUtils.damp(foot.weight,foot.planted?1:0,32,dt)
      const buried=target.y<floor
      if(!buried && foot.weight<.01) continue
      target.lerp(anchor,foot.weight)
      target.y=Math.max(target.y,floor)
      bend.set(side*.16,0,1).applyQuaternion(world)
      solve(hip,knee,ankle,target,bend)
    }
  }
}

export function weaponArm(bones,body){
  const arm=bones.RightArm.node,elbow=bones.RightForeArm.node,wrist=bones.RightHand.node
  const target=point(),bend=point(),world=new Quaternion(),sample=point()
  return (reach,weight)=>{
    if(weight<=.001) return
    wrist.getWorldPosition(sample)
    body.localToWorld(target.copy(reach))
    target.lerp(sample,1-weight)
    bend.set(-1,-.71,-.35).applyQuaternion(body.getWorldQuaternion(world))
    solve(arm,elbow,wrist,target,bend)
  }
}
