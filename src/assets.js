import * as T from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js'

export async function loadAssets(progress){
  const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
  const images=new T.TextureLoader()
  const models=['guard','gothic','blade','axe','halberd','mace','large_castle_door','rock_moss_set_01','modular_fort_01','torch','tree']
  const motion=fetch('/assets/motion.bin').then(async response=>{
    if(!response.ok) throw new Error('Motion data unavailable')
    return Float32Array.from(new Int16Array(await response.arrayBuffer()),v=>v/32767)
  })
  const maps=['sky','court-base','court-norm','court-arm','court-height','ruin-base','ruin-norm','ruin-arm']
  let loaded=0
  const items=await Promise.all([...models,...maps].map(async key=>{
    let asset
    if(models.includes(key)){
      asset=(await loader.loadAsync(`/assets/${key}.glb`)).scene
      asset.traverse(o=>{
        if(!o.isMesh) return
        o.material.shadowSide=T.FrontSide
        if(o.isSkinnedMesh) o.frustumCulled=false
      })
    }else{
      asset=await images.loadAsync(`/assets/${key}.webp`)
      asset.wrapS=asset.wrapT=T.RepeatWrapping
      if(key.endsWith('base')||key==='sky') asset.colorSpace=T.SRGBColorSpace
      asset.anisotropy=4
    }
    progress(++loaded/(models.length+maps.length))
    return [key,asset]
  }))
  return {...Object.fromEntries(items),motion:await motion}
}
