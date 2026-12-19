import test from 'node:test'
import assert from 'node:assert/strict'
import {Duel,encounters} from '../src/combat.js'
import {newRun} from '../src/run.js'

function run(duel,seconds){
  for(let i=0;i<seconds*120;i++) duel.update(1/120)
}

test('a swing commits stamina even on a miss, then stamina returns',()=>{
  const d=new Duel()
  assert.ok(d.act('heavy'))
  assert.equal(d.act('roll'),false)
  run(d,.6)
  assert.equal(d.enemy.hp,d.enemy.max)
  assert.equal(d.stamina,61)
  run(d,1.4)
  assert.equal(d.stamina,100)
})

test('a late dodge input carries through recovery once, while an early one expires',()=>{
  for(const late of [true,false]){
    const d=new Duel()
    d.act('slash')
    run(d,late?.49:.18)
    d.act('roll')
    run(d,late?.12:.43)
    assert.equal(d.player.action,late?'roll':'idle')
    assert.equal(d.stamina,late?54:78)
  }
})

test('movement accelerates and brakes without reversing instantly',()=>{
  const d=new Duel()
  d.axis.y=1
  d.update(1/120)
  const first=d.player.pace
  run(d,.3)
  assert.ok(first>0 && first<d.player.pace)
  d.axis.y=-1
  d.update(1/120)
  assert.ok(d.player.vz<0)
  run(d,.22)
  assert.ok(d.player.vz>0)
  d.axis.y=0
  run(d,.35)
  assert.ok(d.player.pace<.01)
})

test('a roll through the impact frame avoids the first cleave',()=>{
  for(const roll of [false,true]){
    const d=new Duel()
    d.enemy.z=d.player.z-1.7
    run(d,1.18)
    assert.equal(d.enemy.action,'wind')
    if(roll) d.act('roll')
    run(d,.36)
    assert.equal(d.player.hp,roll?100:66)
  }
})

test('strafing in either direction maintains range and faces a stationary target',()=>{
  for(const side of [-1,1]){
    const d=new Duel()
    d.enemy.z=0;d.player.z=2
    d.axis.x=side
    run(d,.7)
    assert.ok(d.player.x*side>1.6)
    assert.ok(Math.abs(d.gap-2)<1e-6)
    assert.ok(Math.abs(Math.sin(d.player.yaw)+d.player.x/d.gap)<1e-6)
    assert.equal(d.stamina,100)
    d.axis.x=-side
    run(d,.4)
    assert.ok(Math.abs(d.gap-2)<1e-6)
    assert.ok(d.player.sideways*side<0)
  }
})

test('healing is capped and each draught is consumed once',()=>{
  const d=new Duel()
  assert.equal(d.act('heal'),false)
  d.player.hp=70
  d.act('heal');run(d,1)
  assert.deepEqual([d.player.hp,d.flasks],[100,2])
})

test('death stops combat until a retry',()=>{
  const d=new Duel(newRun(3))
  run(d,20)
  assert.equal(d.result,'defeat')
  assert.equal(d.act('heal'),false)
  assert.equal(d.player.hp,0)
})

test('turning to face a flanking player takes time before winding up',()=>{
  for(const stage of encounters.keys()){
    const d=new Duel(newRun(stage))
    d.player.z=d.enemy.z-1.7
    const initialZ=d.enemy.z
    run(d,.45)
    assert.equal(d.enemy.action,'idle')
    assert.ok(d.enemy.yaw>0 && d.enemy.yaw<Math.PI/2)
    assert.equal(d.enemy.z,initialZ)
    run(d,1)
    assert.equal(d.enemy.action,'wind')
    assert.ok(Math.abs(d.enemy.yaw-Math.PI)<.35)
  }
})

test('a committed cleave misses a player who slips behind the knight',()=>{
  const d=new Duel()
  d.player.z=d.enemy.z+1.7
  run(d,.8)
  assert.equal(d.enemy.action,'wind')
  const locked=d.enemy.yaw
  d.player.z=d.enemy.z-1.7
  run(d,1.1)
  assert.equal(d.enemy.action,'recover')
  assert.equal(d.enemy.yaw,locked)
  assert.equal(d.player.hp,100)
})

test('each successive knight hits harder and gives less warning on the same attack',()=>{
  let previous
  for(const stage of encounters.keys()){
    const d=new Duel(newRun(stage))
    d.cycle=d.boss.attacks.indexOf('cleave')
    d.player.z=d.enemy.z+1.7
    run(d,1.5)
    if(previous){
      assert.ok(d.player.hp<previous.player.hp)
      assert.ok(d.attack.wind<previous.attack.wind)
      assert.ok(d.enemy.hp>previous.enemy.hp)
    }
    previous=d
  }
})

for(const [stage,boss] of encounters.entries()){
  test(`timed rolls and counterattacks can defeat ${boss.name}`,()=>{
    const d=new Duel(newRun(stage))
    for(let frame=0;frame<90*45&&!d.result;frame++){
      const {enemy}=d
      if(enemy.action==='wind' && d.attack.wind-enemy.time<.17){
        d.axis.x=1
        d.act('roll')
      }else{
        d.axis.x=0
        d.axis.y=d.gap>2.25?1:0
        if(enemy.action==='recover' && d.gap<2.7) d.act('heavy')
      }
      d.update(1/90)
      assert.ok(d.stamina>=0 && d.stamina<=100)
      assert.ok(Math.hypot(d.player.x,d.player.z)<7.351)
    }
    assert.equal(d.result,'victory')
  })
}
