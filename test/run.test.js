import test from 'node:test'
import assert from 'node:assert/strict'
import {Duel} from '../src/combat.js'
import {newRun,restore,claim,victory,stats,gifts} from '../src/run.js'

test('after Mordred the next opponent is stronger and the run continues',()=>{
  let run=newRun(),hp=0
  for(let i=0;i<80;i++){
    const duel=new Duel(run)
    assert.equal(duel.wave,i+1)
    assert.equal(duel.stage===3,(i+1)%4===0)
    assert.ok(duel.enemy.hp>hp)
    hp=duel.enemy.hp
    run=victory(run,duel)
    assert.equal(new Set(run.offers).size,3)
    for(const key of run.offers) assert.ok((run.levels[key]||0)<(gifts[key].limit??Infinity))
    run=claim(run,run.offers[0])
  }
})

test('a saved shrine preserves supplies, choices and upgrades without a reroll',()=>{
  const run=newRun(3), duel=new Duel(run)
  duel.player.hp=36;duel.flasks=1
  const shrine=victory(run,duel)
  const saved=restore(JSON.stringify({run:shrine,best:4}))
  assert.deepEqual(saved.run,shrine)
  assert.equal(saved.run.hp,36)
  assert.equal(saved.run.flasks,1)
  const chosen=shrine.offers[0],next=claim(saved.run,chosen)
  assert.equal(next.levels[chosen],1)
  assert.throws(()=>claim(next,chosen))
  assert.deepEqual(new Duel(next).stats,stats(next))
})

test('healing upgrades carry over and the next fight starts with actual remaining HP',()=>{
  const run=claim({...newRun(),hp:66,flasks:0,offers:['heart']},'heart')
  const d=new Duel(claim({...run,offers:['spring']},'spring'))
  assert.deepEqual([d.player.hp,d.player.max,d.flasks],[96,120,2])
  assert.ok(d.act('heal'))
  for(let i=0;i<120;i++) d.update(1/120)
  assert.deepEqual([d.player.hp,d.flasks],[120,1])
})

test('a legacy checkpoint migrates only once and death keeps the record',()=>{
  const migrated=restore(null,3)
  assert.equal(migrated.run.defeated,3)
  const restart=restore(JSON.stringify({run:newRun(),best:migrated.best}),3)
  assert.equal(restart.run.defeated,0)
  assert.equal(restart.best,3)
})

test('old records grant heirlooms without altering a saved fight',()=>{
  const active={...newRun(2),hp:43,flasks:1,levels:{weight:1}}
  const migrated=restore(JSON.stringify({run:active,best:4}))
  assert.equal(migrated.kills,4)
  assert.equal(migrated.equipped,'pendant')
  assert.deepEqual(migrated.run,active)
  assert.equal(restore(JSON.stringify(migrated)).kills,4)
})

test('earned heirlooms persist independently of blessings and best streak',()=>{
  const saved={run:newRun(),best:2,kills:3,equipped:'grail'}
  const {run,kills,equipped}=restore(JSON.stringify(saved))
  assert.equal(kills,3)
  assert.equal(equipped,'grail')
  assert.equal(new Duel(run).flasks,4)
  assert.equal(run.hp,100)
  assert.deepEqual(run.levels,{})
  const locked=restore(JSON.stringify({...saved,equipped:'fang'}))
  assert.equal(locked.run.hp,115)
  assert.equal(stats(locked.run).backstab,0)
})

test('heirlooms modify dodge costs and attacks from behind in combat',()=>{
  const agile=new Duel(newRun(0,'spur'))
  agile.act('roll')
  assert.equal(agile.stamina,80)
  const ambush=new Duel(newRun(0,'fang'))
  ambush.player.z=ambush.enemy.z-1.6
  ambush.act('slash')
  for(let i=0;i<30;i++) ambush.update(1/120)
  assert.equal(ambush.enemy.max-ambush.enemy.hp,28)
})
