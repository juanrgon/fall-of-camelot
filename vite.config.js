import {defineConfig} from 'vite'

// Crawlers don't see URL fragments. Serve the same game with a separate static
// head for /duel/, leaving the room identifier entirely on the client.
function duelPage(html){
  return html
    .replace('<title>Fall of Camelot</title>','<title>Fight me in Fall of Camelot</title>')
    .replaceAll('content="Fall of Camelot"','content="Fight me in Fall of Camelot"')
    .replace('property="og:url" content="https://fall-of-camelot.vercel.app/"',
      'property="og:url" content="https://fall-of-camelot.vercel.app/duel/"')
    .replaceAll('/fall-of-camelot.jpg','/fight-me.jpg')
    .replaceAll(/(<meta (?:property|name)="(?:og:|twitter:)?description" content=")[^"]+/g,
      '$1You’ve been challenged to a private duel. Open the link on your phone or computer to join.')
    .replaceAll(/(<meta (?:property|name)="(?:og|twitter):image:alt" content=")[^"]+/g,
      '$1King Arthur raises Excalibur beside crossed swords and the words Fight me.')
}

export default defineConfig({
  plugins:[{
    name:'duel-preview',
    enforce:'post',
    transformIndexHtml(html,ctx){
      if(ctx.server && ctx.originalUrl?.split('?')[0]==='/duel/') return duelPage(html)
    },
    generateBundle(_,bundle){
      this.emitFile({type:'asset',fileName:'duel/index.html',source:duelPage(bundle['index.html'].source)})
    },
  }],
})
