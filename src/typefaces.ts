import inter from './assets/InterVariable.woff2'
import mono from './assets/PaperMono-Variable.woff2'

// Load local font data with the rest of the UI, including offline on Windows.
function register(family:string,bytes:Uint8Array<ArrayBuffer>,weight:string){
  if(!('FontFace' in window))return
  const font=new FontFace(family,bytes,{weight,display:'swap'})
  document.fonts.add(font)
  font.load().catch(()=>document.fonts.delete(font))
}
register('InterVariable',inter,'100 900')
register('Paper Mono',mono,'100 800')
