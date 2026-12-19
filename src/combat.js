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
  const radius = Math.hypot(unit.x,unit.z)
  if (radius>7.35) {
    unit.x *= 7.35/radius
    unit.z *= 7.35/radius
  }
}

function fighter(hp,z,yaw) {
  return {hp,max:hp,x:0,z,yaw,spin:0,action:'idle',time:0,flash:0,walk:0,moving:false}
}

function set(unit,action) {
  unit.action = action
  unit.time = 0
}

export class Duel {
  constructor(stage, emit = () => {}) {
    this.stage = stage
    this.emit = emit
    this.boss = encounters[stage]
    this.player = fighter(100,3.7,Math.PI)
    this.enemy = fighter(this.boss.hp,-4.4,0)
    this.stamina = 100
    this.flasks = 3
    this.regen = 0
    this.cycle = 0
    this.result = ''
    this.axis = {x:0,y:0}
  }

  get gap() { return distance(this.player,this.enemy) }

  get enraged() { return this.stage===3 && this.enemy.hp<this.enemy.max*.5 }

  get movement() {
    return direction(this.player,this.enemy)-Math.atan2(this.axis.x,this.axis.y)
  }

  act(action) {
    const p=this.player
    if (this.result || p.action!=='idle') return false
    const cost = {slash:22,heavy:39,roll:24,heal:0}[action]
    if (cost === undefined || (action==='heal' && (!this.flasks || p.hp===100))) return false
    if (cost>this.stamina) {
      this.emit('tired')
      return false
    }
    this.stamina-=cost
    this.regen=.63
    this.rollAngle = Math.hypot(this.axis.x,this.axis.y)>.15 ? this.movement : p.yaw+Math.PI
    set(p,action)
    this.emit(action)
    return true
  }

  damage(target,amount) {
    target.hp=clamp(target.hp-amount,target.max)
    target.flash=.2
    this.emit(target===this.player ? 'hurt':'hit')
    if (!target.hp) {
      this.result=target===this.player?'defeat':'victory'
      set(target,'dead')
      this.emit(this.result)
    }
  }

  update(dt) {
    const p=this.player, e=this.enemy, boss=this.boss
    const playerTime=p.time,enemyTime=e.time
    for (const f of [p,e]) {
      f.flash=Math.max(0,f.flash-dt)
      f.time+=dt
      f.moving=false
    }
    if (this.result) return
    this.regen-=dt
    if (this.regen<=0) this.stamina=clamp(this.stamina+dt*32,100)
    p.yaw=direction(p,e)
    const speed=Math.min(1,Math.hypot(this.axis.x,this.axis.y))
    if (p.action==='idle' && speed>.12) {
      advance(p,this.movement,dt*speed*3.65)
      p.walk+=dt*10*speed
      p.moving=true
    } else if (p.action==='roll') {
      if (p.time<.51) advance(p,this.rollAngle,dt*6.25)
      else set(p,'idle')
    } else if (p.action==='heal') {
      if (p.time>=.65 && playerTime<.65) {
        p.hp=clamp(p.hp+44,100)
        this.flasks--
        this.emit('restored')
      }
      if (p.time>.95) set(p,'idle')
    } else if (p.action==='slash' || p.action==='heavy') {
      const heavy=p.action==='heavy'
      const impact=heavy?.57:.235
      if (p.time<impact && this.gap>1.32) advance(p,p.yaw,dt*1.7)
      if (p.time>=impact && playerTime<impact && this.gap<(heavy?2.96:2.54)) {
        this.damage(e,heavy?40:20)
        if (this.result) return
        advance(e,p.yaw,.18)
      }
      if (p.time>(heavy?1.04:.54)) set(p,'idle')
    }

    if (e.action==='idle') {
      const angle=turnToward(e,p,boss.turn,dt)
      if (this.gap>boss.reach-.36) {
        const pace=boss.speed*(this.enraged?1.35:1)*Math.max(0,Math.cos(angle))
        advance(e,e.yaw,dt*pace)
        e.walk+=dt*pace*3.8
        e.moving=pace>.1
      } else if (angle<.32 && Math.abs(e.spin)<1) {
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
      if (e.time<.15 && this.gap>1.15) advance(e,e.yaw,dt*a.lunge/.15)
      if (e.time>=.15 && enemyTime<.15) {
        const evading=p.action==='roll' && p.time<.42
        const aligned=Math.cos(e.yaw-direction(e,p))>=Math.cos(a.angle)
        if (!evading && aligned && this.gap<boss.reach) {
          this.damage(p,a.damage)
          advance(p,e.yaw,.46)
          if (!this.result) set(p,'stagger')
        } else this.emit('miss')
      }
      if (e.time>.32) set(e,'recover')
    } else if (e.action==='recover' && e.time>this.attack.recovery) set(e,'idle')
    if (p.action==='stagger' && p.time>.36) set(p,'idle')
    if (this.gap<1.15) {
      const angle=direction(p,e), correction=(1.15-this.gap)/2
      advance(p,angle,-correction)
      advance(e,angle,correction)
    }
  }
}
