import {newRun,stats} from './run.js'

export const encounters = [
  {name:'Gareth, the Forsaken', place:'The Ash Gate', hp:110, speed:1.4, reach:2.45, turn:2.65, power:1, tempo:1, attacks:['cleave','thrust']},
  {name:'The Hollow Seneschal', place:'The Broken Keep', hp:145, speed:1.75, reach:2.56, turn:2.9, power:1.1, tempo:1.05, attacks:['thrust','cleave','sweep']},
  {name:'Gawain, Oathbreaker', place:'The Chapel of Cinders', hp:185, speed:1.92, reach:2.72, turn:3.15, power:1.21, tempo:1.1, attacks:['sweep','thrust','cleave','thrust']},
  {name:'Mordred, Heir of Ruin', place:'The Last Court', hp:235, speed:2.1, reach:2.86, turn:3.4, power:1.33, tempo:1.16, attacks:['thrust','sweep','cleave','thrust','cleave']},
]

const attacks = {
  cleave:{wind:1.22, recovery:1.4, damage:34, angle:1.15, lunge:.36},
  thrust:{wind:.77, recovery:1.04, damage:22, angle:.62, lunge:1.16},
  sweep:{wind:1.05, recovery:1.28, damage:27, angle:2.35, lunge:.22},
}

// Repeat the four silhouettes, but keep building pressure beyond the first court.
// Cap speed and tracking so a well-timed sidestep stays viable on long runs.
function opponent(stage,run){
  const base=encounters[stage]
  const n=run.defeated
  if(n<4) return base
  const depth=n-3
  const last=encounters.at(-1)
  const order=[...base.attacks,'sweep','thrust','cleave']
  let seed=(run.seed+Math.imul(n,2654435761))>>>0
  for(let i=order.length-1;i>0;i--){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0
    const j=Math.floor(seed/2**32*(i+1))
    ;[order[i],order[j]]=[order[j],order[i]]
  }
  return {...base,attacks:order,
    hp:last.hp+24*depth+Math.round(depth**1.4),
    speed:Math.min(2.88,last.speed+.045*depth),
    power:last.power+.055*depth,
    tempo:Math.min(1.4,last.tempo+.013*depth),
    turn:Math.min(3.8,last.turn+.025*depth),
    reach:Math.min(3.04,last.reach+.018*depth),
  }
}
const distance = (a,b) => Math.hypot(a.x-b.x,a.z-b.z)
const direction = (a,b) => Math.atan2(b.x-a.x,b.z-a.z)
const clamp = (v,max) => Math.max(0,Math.min(max,v))

// Turn along the shortest arc. Brake before reaching the target and take a step
// when pivoting, so a knight can't slide backwards while tracking a flank.
function turnToward(enemy,player,rate,dt){
  const delta=direction(enemy,player)-enemy.yaw
  const angle=Math.atan2(Math.sin(delta),Math.cos(delta))
  const target=Math.sign(angle)*Math.min(rate,Math.abs(angle)*6)
  const acceleration=rate*6*dt
  enemy.spin+=Math.max(-acceleration,Math.min(acceleration,target-enemy.spin))
  const step=enemy.spin*dt
  enemy.yaw+=step
  enemy.walk+=Math.abs(step)*3.2
  return Math.abs(angle-step)
}

function advance(unit, angle, step) {
  unit.x += Math.sin(angle)*step
  unit.z += Math.cos(angle)*step
  constrain(unit)
}

function constrain(unit){
  const radius = Math.hypot(unit.x,unit.z)
  if (radius>7.35) {
    unit.x *= 7.35/radius
    unit.z *= 7.35/radius
  }
}

function fighter(hp,z,yaw) {
  return {hp,max:hp,x:0,z,yaw,spin:0,action:'idle',time:0,flash:0,walk:0,
    pace:0,vx:0,vz:0,recoil:0,recoilAngle:0}
}

function travel(f,angle,pace,dt,acceleration){
  const response=1-Math.exp(-dt*acceleration)
  f.vx+=(Math.sin(angle)*pace-f.vx)*response
  f.vz+=(Math.cos(angle)*pace-f.vz)*response
  const {x,z}=f
  if(f.action==='idle') advance(f,Math.atan2(f.vx,f.vz),dt*Math.hypot(f.vx,f.vz))
  f.pace=Math.hypot(f.x-x,f.z-z)/dt
  f.walk+=dt*f.pace*2.7
}

// Smooth in target-relative space. Integrating the sideways component as an
// arc keeps a circle from spiralling outward, even while braking or reversing.
function strafe(p,enemy,input,dt){
  const magnitude=Math.hypot(input.x,input.y)
  const moving=p.action==='idle' && magnitude>.12
  const speed=moving?3.65/Math.max(1,magnitude):0
  const response=1-Math.exp(-dt*(moving?13:20))
  p.forward+=(input.y*speed-p.forward)*response
  p.sideways+=(input.x*speed-p.sideways)*response
  const {x,z}=p
  if(p.action==='idle'){
    const radius=Math.max(1.15,distance(p,enemy)-p.forward*dt)
    const angle=direction(enemy,p)+p.sideways*dt/radius
    p.x=enemy.x+Math.sin(angle)*radius
    p.z=enemy.z+Math.cos(angle)*radius
    constrain(p)
  }
  p.vx=(p.x-x)/dt;p.vz=(p.z-z)/dt
  p.pace=Math.hypot(p.vx,p.vz)
  p.walk+=dt*p.pace*2.7
  if(!p.committed) p.yaw=direction(p,enemy)
}

function impulse(f,angle,distance){
  f.recoil=distance
  f.recoilAngle=angle
}

function set(unit,action) {
  unit.action = action
  unit.time = 0
}

export class Duel {
  constructor(run=newRun(), emit = () => {}) {
    this.stage = run.defeated%encounters.length
    this.wave = run.defeated+1
    this.emit = emit
    this.boss = opponent(this.stage,run)
    this.stats = stats(run)
    this.player = fighter(this.stats.hp,3.7,Math.PI)
    this.player.forward=0
    this.player.sideways=0
    this.player.hp=run.hp
    this.enemy = fighter(this.boss.hp,-4.4,0)
    this.stamina = 100
    this.flasks = run.flasks
    this.regen = 0
    this.cycle = 0
    this.result = ''
    this.axis = {x:0,y:0}
    this.buffer=null
  }

  get gap() { return distance(this.player,this.enemy) }

  get enraged() { return this.stage===3 && this.enemy.hp<this.enemy.max*.5 }

  get movement() {
    return direction(this.player,this.enemy)-Math.atan2(this.axis.x,this.axis.y)
  }

  act(action) {
    const p=this.player
    if (this.result) return false
    if (p.action!=='idle'){
      this.buffer={action,remaining:.15}
      return false
    }
    const cost = {slash:22,heavy:39,roll:this.stats.roll,heal:0}[action]
    if (cost === undefined || (action==='heal' && (!this.flasks || p.hp===p.max))) return false
    if (cost>this.stamina) {
      this.emit('tired')
      return false
    }
    this.stamina-=cost
    this.buffer=null
    this.regen=.63
    this.rollAngle = Math.hypot(this.axis.x,this.axis.y)>.15 ? this.movement : p.yaw+Math.PI
    this.dodgeSide=Math.sin(this.rollAngle-p.yaw)
    this.tumble=Math.cos(this.rollAngle-p.yaw)>.5
    set(p,action)
    this.emit(action)
    return true
  }

  damage(target,amount) {
    if(this.result) return
    target.hp=clamp(target.hp-amount,target.max)
    target.flash=.2
    this.emit(target===this.player ? 'hurt':'hit')
    if (!target.hp) {
      this.result=target===this.player?'defeat':'victory'
      set(target,'dead')
      this.emit(this.result)
    }
  }

  updatePlayer(dt,playerTime){
    const p=this.player,e=this.enemy
    if(this.buffer){
      this.buffer.remaining-=dt
      if(this.buffer.remaining<=0) this.buffer=null
      else if(p.action==='idle'){
        const {action}=this.buffer
        this.buffer=null
        this.act(action)
      }
    }
    this.regen-=dt
    if (this.regen<=0) this.stamina=clamp(this.stamina+dt*this.stats.regen,100)
    strafe(p,e,this.axis,dt)
    if (p.action==='roll') {
      if (p.time<.51){
        const push=Math.sin(Math.PI*p.time/.51)
        advance(p,this.rollAngle,dt*(this.tumble?2.25+6.3*push:10.2*push**1.22))
      }else set(p,'idle')
    } else if (p.action==='heal') {
      if (p.time>=.65 && playerTime<.65) {
        p.hp=clamp(p.hp+this.stats.heal,p.max)
        this.flasks--
        this.emit('restored')
      }
      if (p.time>.95) set(p,'idle')
    } else if (p.action==='slash' || p.action==='heavy') {
      const heavy=p.action==='heavy'
      const impact=heavy?.57:.235
      if (p.time<impact && this.gap>1.32) advance(p,p.yaw,dt*2.67*Math.sin(Math.PI*p.time/impact))
      if (p.time>=impact && playerTime<impact && this.gap<(heavy?2.96:2.54)) {
        this.strike(heavy)
      }
      if (p.time>(heavy?1.04:.54)) set(p,'idle')
    }
  }

  strike(heavy){
    const p=this.player,e=this.enemy
    const behind=Math.cos(e.yaw-direction(e,p))<-.34
    p.hp=clamp(p.hp+this.stats.leech,p.max)
    impulse(e,p.yaw,heavy?.27:.14)
    this.damage(e,this.stats[p.action]+(behind?this.stats.backstab:0))
  }

  update(dt) {
    const p=this.player, e=this.enemy, boss=this.boss
    const playerTime=p.time,enemyTime=e.time
    tickFighter(p,dt);tickFighter(e,dt)
    if (this.result){
      const survivor=this.result==='victory'?p:e
      survivor.pace*=Math.exp(-dt*14)
      const duration=survivor===e?.32:survivor.action==='heavy'?1.04:.54
      if(survivor.action!=='idle' && survivor.time>duration) set(survivor,'idle')
      return
    }
    this.updatePlayer(dt,playerTime)
    if(this.result) return
    if(e.action!=='idle') travel(e,e.yaw,0,dt,17)
    if (e.action==='idle') {
      const angle=turnToward(e,p,boss.turn,dt)
      const remaining=this.gap-(boss.reach-.36)
      const pace=boss.speed*(this.enraged?1.35:1)*Math.max(0,Math.cos(angle))
      travel(e,e.yaw,Math.min(pace,Math.max(0,remaining*5)),dt,10)
      if (remaining<.07 && angle<.32 && Math.abs(e.spin)<1) {
        const kind=boss.attacks[this.cycle++%boss.attacks.length]
        const attack=attacks[kind]
        this.attack={...attack,kind,
          damage:Math.round(attack.damage*boss.power),
          wind:attack.wind/boss.tempo*(this.enraged?.86:1),
          recovery:attack.recovery/boss.tempo*(this.enraged?.79:1),
        }
        set(e,'wind')
        this.emit('wind')
      }
    } else if (e.action==='wind') {
      // Once the weapon is raised, the direction is committed through recovery.
      if (e.time<this.attack.wind*.48) turnToward(e,p,boss.turn*.44,dt)
      else e.spin=0
      if (e.time>=this.attack.wind) {
        set(e,'strike')
        this.emit('swing')
      }
    } else if (e.action==='strike') {
      const a=this.attack
      if (e.time<.15 && this.gap>1.15) advance(e,e.yaw,dt*a.lunge*Math.sin(Math.PI*e.time/.15)*Math.PI/.3)
      if (e.time>=.15 && enemyTime<.15) {
        const evading=p.action==='roll' && p.time<.42
        const aligned=Math.cos(e.yaw-direction(e,p))>=Math.cos(a.angle)
        if (!evading && aligned && this.gap<boss.reach) {
          impulse(p,e.yaw,.46)
          this.damage(p,Math.max(1,a.damage-this.stats.armor))
          if (!this.result) set(p,'stagger')
        } else this.emit('miss')
      }
      if (e.time>.32) set(e,'recover')
    } else if (e.action==='recover' && e.time>this.attack.recovery) set(e,'idle')
    separate(p,e)
  }
}

export function tickFighter(f,dt){
  f.flash=Math.max(0,f.flash-dt)
  f.time+=dt
  if(f.recoil>.0001){
    const step=f.recoil*(1-Math.exp(-dt*14))
    advance(f,f.recoilAngle,step)
    f.recoil-=step
  }
  if(f.action==='stagger' && f.time>.36) set(f,'idle')
}

export function separate(p,e){
  const gap=distance(p,e)
  if(gap>=1.15) return
  const angle=direction(p,e), correction=(1.15-gap)/2
  advance(p,angle,-correction)
  advance(e,angle,correction)
}
