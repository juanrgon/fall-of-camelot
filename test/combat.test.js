import test from 'node:test'
import assert from 'node:assert/strict'
import {Duel,encounters} from '../src/combat.js'

function run(duel,seconds){
  for(let i=0;i<seconds*120;i++) duel.update(1/120)
}

test('a swing commits stamina even on a miss, then stamina returns',()=>{
  const d=new Duel(0)
  assert.ok(d.act('heavy'))
  assert.equal(d.act('roll'),false)
  run(d,.6)
  assert.equal(d.enemy.hp,d.enemy.max)
  assert.equal(d.stamina,61)
  run(d,1.4)
  assert.equal(d.stamina,100)
})

test('a roll through the impact frame avoids the first cleave',()=>{
  for(const roll of [false,true]){
    const d=new Duel(0)
    d.enemy.z=d.player.z-1.7
    run(d,1.18)
    assert.equal(d.enemy.action,'wind')
    if(roll) d.act('roll')
    run(d,.36)
    assert.equal(d.player.hp,roll?100:66)
  }
})

test('healing is capped and each draught is consumed once',()=>{
  const d=new Duel(0)
  assert.equal(d.act('heal'),false)
  d.player.hp=70
  d.act('heal');run(d,1)
  assert.deepEqual([d.player.hp,d.flasks],[100,2])
})

test('death stops combat until a retry',()=>{
  const d=new Duel(3)
  run(d,20)
  assert.equal(d.result,'defeat')
  assert.equal(d.act('heal'),false)
  assert.equal(d.player.hp,0)
})

for(const [stage,boss] of encounters.entries()){
  test(`timed rolls and counterattacks can defeat ${boss.name}`,()=>{
    const d=new Duel(stage)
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
