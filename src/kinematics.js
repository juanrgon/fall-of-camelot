import {MathUtils,Matrix4,Quaternion,Vector3} from 'three'

const point=()=>new Vector3()
const axis=point(),pole=point(),joint=point(),delta=point()
const start=point(),mid=point(),end=point()
const rotate=new Quaternion(),parent=new Quaternion(),orientation=new Quaternion()
const translation=point(),size=point()

// Rotate in world space without imposing either rig's local bone conventions.
function aimBone(bone,from,to){
  rotate.setFromUnitVectors(from.normalize(),to.normalize())
  bone.parent.matrixWorld.decompose(translation,parent,size)
  rotate.multiply(parent)
  bone.quaternion.premultiply(rotate.premultiply(parent.invert()))
}

function solve(upper,lower,tip,target,bend){
  start.setFromMatrixPosition(upper.matrixWorld);mid.setFromMatrixPosition(lower.matrixWorld)
  tip.matrixWorld.decompose(end,orientation,size)
  const a=start.distanceTo(mid),b=mid.distanceTo(end)
  axis.subVectors(target,start)
  const reach=MathUtils.clamp(axis.length(),Math.abs(a-b)+.001,a+b-.0002)
  axis.normalize()
  const along=(a*a-b*b+reach*reach)/(2*reach)
  pole.copy(bend).addScaledVector(axis,-bend.dot(axis)).normalize()
  joint.copy(axis).multiplyScalar(along).addScaledVector(pole,Math.sqrt(Math.max(0,a*a-along*along)))
  aimBone(upper,delta.subVectors(mid,start),joint)
  upper.updateWorldMatrix(false,false);lower.updateWorldMatrix(false,false);tip.updateWorldMatrix(false,false)
  mid.setFromMatrixPosition(lower.matrixWorld);end.setFromMatrixPosition(tip.matrixWorld)
  aimBone(lower,delta.subVectors(end,mid),joint.copy(start).addScaledVector(axis,reach).sub(mid))
  // Preserve the sampled wrist/ankle angle after repositioning the elbow/knee.
  lower.updateWorldMatrix(false,false)
  lower.matrixWorld.decompose(translation,parent,size)
  tip.quaternion.copy(parent.invert()).multiply(orientation)
  tip.updateWorldMatrix(false,false)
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
    body.matrixWorld.decompose(translation,world,scale)
    const floor=.147*scale.y
    const moving=speed>.28
    for(const foot of feet){
      const {side,hip,knee,ankle,anchor}=foot
      // The two feet plant half a cycle apart. Release before the heel lifts
      // or the character moves too far from a pinned contact.
      const cycle=(phase+(side<0?.5:0))%1
      target.setFromMatrixPosition(ankle.matrixWorld)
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
    sample.setFromMatrixPosition(wrist.matrixWorld)
    target.copy(reach).applyMatrix4(body.matrixWorld)
    target.lerp(sample,1-weight)
    body.matrixWorld.decompose(translation,world,size)
    bend.set(-1,-.71,-.35).applyQuaternion(world)
    solve(arm,elbow,wrist,target,bend)
  }
}

// The polearm is gripped across the body. Solve for both wrists, then use
// the actual palm positions to keep the shaft seated even at full extension.
export function polearmGrip(bones,body){
  const arms=['Right','Left'].map((side,i)=>({
    upper:bones[side+'Arm'].node,lower:bones[side+'ForeArm'].node,
    hand:bones[side+'Hand'].node,rest:bones[side+'Hand'].rest,
    palm:point(),side:i?1:-1,
  }))
  const center=point(),target=point(),bend=point(),wrist=point(),direction=point()
  const world=new Quaternion(),rotation=new Quaternion(),inverse=new Matrix4(),bodyScale=point()
  return (position,aim,raised,down,kind,walk)=>{
    const thrust=kind==='thrust',cleave=kind==='cleave'
    const follow=raised+down
    const contact=4*raised*down
    // During the sweep the blade travels from the weapon side across the chest.
    const swing=down-raised
    center.set(-.04+.11*swing,1.22+.025*walk,.34)
    if(thrust){
      center.x-=.11*follow
      center.z+=.14*contact-.09*raised
      aim.set(.77-.62*follow,.49-.43*follow,.48+.52*follow)
    }else if(cleave){
      center.y+=.54*raised-.27*down-.08*contact
      center.z+=.13*contact
      aim.set(.77-.62*follow,.49+.47*raised-1.08*down-.15*contact,.48-.72*raised+.43*down+.55*contact)
    }else{
      // Start on the lead-hand side, sweep across the target and finish low.
      center.x-=.42*swing
      center.z+=.108*contact
      const arc=1.013+.37*raised-1.89*down-.24*contact
      aim.set(Math.sin(arc),.54-.36*raised-.74*down,Math.cos(arc))
    }
    aim.normalize()
    body.matrixWorld.decompose(translation,world,bodyScale)
    inverse.copy(body.matrixWorld).invert()
    for(const arm of arms){
      const {upper,lower,hand,side,palm}=arm
      target.copy(center).addScaledVector(aim,side*(.265-.06*follow)).applyMatrix4(body.matrixWorld)
      // Offset the wrist from the shaft by the depth of the gauntlet.
      direction.copy(target).sub(start.setFromMatrixPosition(upper.matrixWorld)).normalize()
      target.addScaledVector(direction,-.105*bodyScale.y)
      bend.set(side,-.92,-.24).applyQuaternion(world)
      solve(upper,lower,hand,target,bend)
      wrist.setFromMatrixPosition(hand.matrixWorld).applyMatrix4(inverse)
      direction.subVectors(wrist,mid.setFromMatrixPosition(lower.matrixWorld).applyMatrix4(inverse)).normalize()
      palm.copy(wrist).addScaledVector(direction,.106)
      rotation.setFromUnitVectors(delta.set(side*.17,-.89,.42).normalize(),direction)
      lower.matrixWorld.decompose(translation,parent,size)
      hand.quaternion.copy(parent.invert()).multiply(world).multiply(rotation).multiply(arm.rest)
      hand.updateWorldMatrix(false,false)
    }
    position.copy(arms[0].palm)
    aim.subVectors(arms[1].palm,position).normalize()
  }
}
