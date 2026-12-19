import {Duel,separate,tickFighter} from './combat.js'

export const step=1/120
export const actions=['slash','heavy','roll','heal']

// Reuse Arthur's moves, equipment and animation state for both sides. Queue
// contact until both actions have advanced so simultaneous hits can trade.
class Challenger extends Duel {
  constructor(index,emit){
    super(undefined,event=>emit(index,event))
    this.player.z=index===0?3.2:-3.2
    this.player.yaw=index===0?Math.PI:0
    this.flasks=1
    this.pending=0
    this.rollAngle=0
    this.dodgeSide=0
    this.tumble=false
  }

  strike(heavy){
    this.pending=heavy?this.stats.heavy:this.stats.slash
  }

  progress(dt){
    const p=this.player,previous=p.time
    tickFighter(p,dt)
    this.pending=0
    p.committed=(p.action==='heavy'&&p.time>.31)||(p.action==='slash'&&p.time>.11)
    this.updatePlayer(dt,previous)
    if(p.action==='roll') Object.assign(p,{tumble:this.tumble,rollAngle:this.rollAngle,dodgeSide:this.dodgeSide})
  }
}

export class Match {
  constructor(){
    this.events=[]
    const emit=(seat,event)=>this.events.push([seat,event])
    this.sides=[new Challenger(0,emit),new Challenger(1,emit)]
    const [a,b]=this.sides
    a.enemy=b.player;b.enemy=a.player
    this.winner=null
    this.ticks=0
  }

  // Keep simulation state across a suspended room, but never replay held
  // controls, queued actions or sound events after a player comes back.
  checkpoint(){
    return {ticks:this.ticks,winner:this.winner,sides:this.sides.map(side=>({
      player:{...side.player},stamina:side.stamina,regen:side.regen,flasks:side.flasks,
      rollAngle:side.rollAngle,dodgeSide:side.dodgeSide,tumble:side.tumble,
    }))}
  }

  static restore(saved){
    const match=new Match()
    match.ticks=saved.ticks;match.winner=saved.winner
    saved.sides.forEach(({player,...state},i)=>{
      Object.assign(match.sides[i].player,player)
      Object.assign(match.sides[i],state)
    })
    return match
  }

  input(seat,x,y,action){
    const side=this.sides[seat]
    if(this.winner!==null||!side||!Number.isFinite(x)||!Number.isFinite(y)||Math.abs(x)>1||Math.abs(y)>1) return
    side.axis.x=x;side.axis.y=y
    if(actions.includes(action)) side.act(action)
  }

  update(){
    if(this.winner!==null) return
    this.ticks++
    const [a,b]=this.sides
    // Alternate movement order to share the sub-frame priority on diagonal runs.
    const first=this.ticks%2
    this.sides[first].progress(step)
    this.sides[1-first].progress(step)
    separate(a.player,b.player)
    for(const side of this.sides){
      const damage=side.pending
      if(!damage) continue
      const p=side.player,e=side.enemy
      const angle=Math.atan2(e.x-p.x,e.z-p.z)
      if((e.action==='roll'&&e.time<.42)||Math.cos(p.yaw-angle)<.45) continue
      e.hp=Math.max(0,e.hp-damage)
      e.flash=.2;e.recoil=damage===40?.27:.14;e.recoilAngle=angle
      e.action=e.hp?'stagger':'dead';e.time=0
      side.emit('hit')
    }
    if(!a.player.hp||!b.player.hp) this.winner=a.player.hp===b.player.hp?-1:a.player.hp?0:1
  }

  snapshot(){
    return {type:'state',ticks:this.ticks,winner:this.winner,events:this.events.splice(0),
      players:this.sides.map(({player:p,stamina,flasks})=>({
        x:p.x,z:p.z,yaw:p.yaw,vx:p.vx,vz:p.vz,pace:p.pace,walk:p.walk,
        hp:p.hp,flash:p.flash,action:p.action,time:p.time,stamina,flasks,
        ...(p.action==='roll'?{tumble:p.tumble,rollAngle:p.rollAngle,dodgeSide:p.dodgeSide}:{}),
      }))}
  }
}
