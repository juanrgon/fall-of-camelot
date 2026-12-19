import {DurableObject} from 'cloudflare:workers'
import {Match,step} from '../src/versus.js'

export default {
  fetch(request,env){
    const origin=request.headers.get('Origin')
    const local=env.LOCAL==='yes'&&/^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin)
    if(!local && origin!==env.ORIGIN) return new Response('Wrong origin',{status:403})
    if(request.headers.get('Upgrade')?.toLowerCase()!=='websocket') return new Response('WebSocket required',{status:426})
    const path=new URL(request.url).pathname
    const id=path==='/host'?crypto.randomUUID():path.match(/^\/join\/([a-f0-9-]{36})$/)?.[1]
    if(!id) return new Response('Invalid invitation',{status:404})
    const headers=new Headers({Upgrade:'websocket','X-Duel-Role':path==='/host'?'host':'guest'})
    return env.DUELS.getByName(id).fetch(`https://room/${id}`,{headers})
  }
}

const send=(socket,data)=>{
  if(socket?.readyState===1) socket.send(JSON.stringify(data))
}

export class Arena extends DurableObject {
  constructor(ctx,env){
    super(ctx,env)
    this.seats=[]
    this.score=[0,0]
    this.ready=[false,false]
    this.phase='empty'
    this.lastSeen=[0,0]
  }

  fetch(request){
    const [client,socket]=Object.values(new WebSocketPair())
    socket.accept()
    const id=new URL(request.url).pathname.slice(1)
    const host=request.headers.get('X-Duel-Role')==='host'
    if((host&&this.phase!=='empty')||(!host&&this.phase!=='waiting')){
      send(socket,{type:'error',reason:['empty','closed'].includes(this.phase)?'expired':'full'})
      socket.close(1000,'Unavailable')
      return new Response(null,{status:101,webSocket:client})
    }
    const seat=host?0:1
    this.seats[seat]=socket
    this.lastSeen[seat]=Date.now()
    let windowStart=Date.now(),messages=0
    socket.addEventListener('message',event=>{
      const now=Date.now()
      if(now-windowStart>=1000){windowStart=now;messages=0}
      if(++messages>100||typeof event.data!=='string'||event.data.length>180) return this.close('invalid')
      this.lastSeen[seat]=now
      let data
      try{data=JSON.parse(event.data)}catch{return}
      if(data?.type==='ping') return send(socket,{type:'pong'})
      if(data?.type==='leave') return this.close('left')
      if(data?.type==='ready' && (this.phase==='lobby'||this.phase==='result')){
        this.ready[seat]=true
        if(this.ready.every(Boolean)) this.countdown()
        else this.broadcast({type:'ready',ready:this.ready})
      }
      if(data?.type==='input'&&this.phase==='fight') this.match.input(seat,data.x,data.y,data.action)
    })
    for(const type of ['close','error']) socket.addEventListener(type,()=>this.close('left'))
    send(socket,{type:'seat',seat,id})
    if(host){
      this.phase='waiting'
      this.deadline=Date.now()+10*60*1000
      this.expiry=setInterval(()=>{
        const now=Date.now()
        // Mobile browsers may suspend timers while the host shares the link.
        if(now>this.deadline) this.close('expired')
        else if(this.phase==='fight'&&this.seats.some((_,i)=>now-this.lastSeen[i]>25000)) this.close('lost')
      },5000)
    }else{
      this.phase='lobby'
      this.deadline=Date.now()+120000
      this.broadcast({type:'lobby'})
    }
    return new Response(null,{status:101,webSocket:client})
  }

  broadcast(message){
    for(const socket of this.seats) send(socket,message)
  }

  countdown(){
    this.phase='countdown'
    this.match=new Match()
    this.ready=[false,false]
    this.broadcast({type:'countdown',score:this.score})
    this.startTimer=setTimeout(()=>{
      this.phase='fight'
      const start=Date.now()
      this.deadline=start+10*60*1000
      this.broadcast(this.match.snapshot())
      this.timer=setInterval(()=>{
        const match=this.match
        const until=Math.min(match.ticks+24,Math.floor((Date.now()-start)/(step*1000)))
        while(match.ticks<until && match.winner===null) match.update()
        this.broadcast(match.snapshot())
        if(match.winner!==null){
          clearInterval(this.timer)
          this.phase='result'
          this.deadline=Date.now()+120000
          if(match.winner>=0) this.score[match.winner]++
          this.broadcast({type:'result',winner:match.winner,score:this.score})
        }
      },1000/30)
    },3000)
  }

  close(reason){
    if(this.phase==='closed') return
    this.phase='closed'
    clearInterval(this.expiry);clearTimeout(this.startTimer);clearInterval(this.timer)
    for(const socket of this.seats){
      if(socket.readyState!==1) continue
      send(socket,{type:'error',reason})
      socket.close(1000,'Match ended')
    }
    this.seats=[]
  }
}
