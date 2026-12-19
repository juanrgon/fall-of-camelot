import test from 'node:test'
import assert from 'node:assert/strict'
import {Match} from '../src/versus.js'

function closeFight(){
  const match=new Match()
  match.sides[0].player.z=1
  match.sides[1].player.z=-1
  return match
}

function advance(match,ticks){
  for(let i=0;i<ticks;i++) match.update()
}

test('both seats use the same attack, stamina and healing rules',()=>{
  for(const seat of [0,1]){
    const m=closeFight()
    m.input(seat,0,0,'heavy')
    advance(m,80)
    assert.equal(m.sides[1-seat].player.hp,60)
    assert.ok(m.sides[seat].stamina<100)
    advance(m,40)
    m.input(1-seat,0,0,'heal')
    advance(m,120)
    assert.equal(m.sides[1-seat].player.hp,100)
    assert.equal(m.sides[1-seat].flasks,0)
  }
})

test('same-tick lethal strikes draw, and late inputs cannot change the result',()=>{
  const m=closeFight()
  for(const seat of [0,1]){
    m.sides[seat].player.hp=20
    m.input(seat,0,0,'slash')
  }
  advance(m,60)
  assert.equal(m.winner,-1)
  assert.equal(m.snapshot().events.filter(([,type])=>type==='hit').length,2)
  assert.deepEqual(m.snapshot().events,[])
  m.input(0,0,1,'heal')
  advance(m,120)
  assert.equal(m.sides[0].player.hp,0)
})

test('a well-timed dodge avoids a player hit even at point blank',()=>{
  const m=closeFight()
  m.input(0,0,0,'heavy');advance(m,62)
  m.input(1,1,0,'roll');advance(m,12)
  assert.equal(m.sides[1].player.hp,100)
  assert.ok(m.sides[1].player.x<0)
})

test('the referee rejects invalid controls and awards the win only once',()=>{
  const m=closeFight()
  m.input(1,5,0,'slash');m.input(0,0,0,'victory')
  advance(m,60)
  assert.deepEqual(m.snapshot().events,[])
  m.sides[0].player.hp=20
  m.input(1,0,0,'slash');advance(m,60)
  assert.equal(m.winner,1)
  assert.equal(m.sides[0].player.action,'dead')
})

test('a paused fight restores both seats, spent supplies and an in-flight dodge',()=>{
  const m=closeFight()
  m.input(0,0,0,'heavy')
  advance(m,125)
  m.input(1,0,0,'heal')
  advance(m,120)
  m.input(1,1,0,'roll')
  advance(m,15)
  const saved=JSON.parse(JSON.stringify(m.checkpoint()))
  const resumed=Match.restore(saved)
  const before=m.snapshot(),after=resumed.snapshot()
  assert.deepEqual(after.players,before.players)
  assert.equal(after.ticks,before.ticks)
  assert.equal(after.players[1].flasks,0)
  assert.equal(after.players[1].action,'roll')
  assert.deepEqual(after.events,[])
  assert.deepEqual(resumed.sides[1].axis,{x:0,y:0})
  m.input(1,0,0)
  advance(m,90);advance(resumed,90)
  assert.deepEqual(resumed.snapshot(),m.snapshot())
})
