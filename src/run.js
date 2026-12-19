export const gifts={
  edge:{name:'Honed Excalibur',icon:'sword',text:'Slashes deal 6 more damage.'},
  weight:{name:'Giant’s strength',icon:'heavy',text:'Heavy blows deal 12 more damage.'},
  heart:{name:'Lionheart',icon:'heart',text:'Gain 20 max health and recover 30 HP.'},
  spring:{name:'Avalon’s spring',icon:'flask',text:'Gain 2 flasks. Each flask heals 8 more HP.'},
  breath:{name:'Second wind',icon:'wind',text:'Recover 7 more stamina each second.',limit:6},
  mail:{name:'Dragon scales',icon:'shield',text:'Block 4 damage from every hit.',limit:5},
  step:{name:'Phantom step',icon:'roll',text:'Dodging costs 5 less stamina.',limit:3},
  blood:{name:'Blood oath',icon:'drop',text:'Restore 2 HP each time you land a hit.',limit:4},
  vengeance:{name:'Oathbreaker',icon:'sword',text:'Deal 15 extra damage when striking from behind.'},
}

export const heirlooms={
  pendant:{name:'Pendragon’s heart',icon:'heart',kills:1,text:'Start with 15 extra max HP.'},
  grail:{name:'Chalice of Avalon',icon:'flask',kills:3,text:'Start with one extra healing flask.'},
  spur:{name:'Silver spurs',icon:'roll',kills:6,text:'Every dodge costs 4 less stamina.'},
  fang:{name:'Dragon’s fang',icon:'sword',kills:10,text:'Deal 8 extra damage when striking from behind.'},
}

export function newRun(defeated=0,heirloom=null){
  const run={defeated,heirloom,flasks:heirloom==='grail'?4:3,levels:{},offers:[],seed:Math.floor(Math.random()*2**32)}
  return {...run,hp:stats(run).hp}
}

export function stats({levels,heirloom}){
  const rank=key=>levels[key]||0
  return {
    hp:100+(heirloom==='pendant'?15:0)+20*rank('heart'),heal:44+8*rank('spring'),
    slash:20+6*rank('edge'),heavy:40+12*rank('weight'),
    regen:32+7*rank('breath'),armor:4*rank('mail'),roll:24-(heirloom==='spur'?4:0)-5*rank('step'),
    leech:2*rank('blood'),backstab:15*rank('vengeance')+(heirloom==='fang'?8:0),
  }
}

// Roll once on victory. Reloading a shrine keeps the same three choices.
export function victory(run,duel){
  const pool=Object.keys(gifts).filter(key=>(run.levels[key]||0)<(gifts[key].limit??Infinity))
  const offers=[]
  while(offers.length<3) offers.push(pool.splice(Math.floor(Math.random()*pool.length),1)[0])
  return {...run,defeated:run.defeated+1,hp:duel.player.hp,flasks:duel.flasks,offers}
}

export function claim(run,key){
  if(!run.offers.includes(key)) throw new Error('Gift not offered')
  const levels={...run.levels,[key]:(run.levels[key]||0)+1}
  const next={...run,levels,offers:[]}
  next.hp=Math.min(stats(next).hp,run.hp+(key==='heart'?30:0))
  if(key==='spring') next.flasks+=2
  return next
}

export function restore(data,legacyStage){
  const fromLegacy=[1,2,3].includes(legacyStage)?legacyStage:0
  const {run,best,kills=best,equipped=kills?'pendant':null}=data?JSON.parse(data):{run:newRun(fromLegacy),best:fromLegacy}
  if(!Number.isSafeInteger(best)||best<0||!Number.isSafeInteger(run.defeated)||run.defeated<0||
    !Number.isInteger(run.seed)||!Number.isInteger(run.flasks)||run.flasks<0||
    ![0,3].includes(run.offers.length)||!run.offers.every(k=>Object.hasOwn(gifts,k))||
    !Object.entries(run.levels).every(([k,n])=>Object.hasOwn(gifts,k)&&Number.isSafeInteger(n)&&n>0)||
    !Number.isFinite(run.hp)||run.hp<=0||run.hp>stats(run).hp) throw new Error('Invalid run')
  const total=Number.isSafeInteger(kills)?Math.max(kills,best,run.defeated):Math.max(best,run.defeated)
  const choice=heirlooms[equipped]?.kills<=total?equipped:total?'pendant':null
  return {run:run.defeated?run:newRun(0,choice),best,kills:total,equipped:choice}
}
