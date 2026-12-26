export type Files=Record<string,string>
const safeTags=new Set(('article aside address blockquote canvas caption code col colgroup dd details div dl dt em figure figcaption footer form h1 h2 h3 h4 h5 h6 header hgroup hr label li main menu nav ol p pre section summary table tbody td tfoot th thead tr ul a abbr b bdi bdo br button cite data del dfn fieldset i input ins kbd legend mark meter option output progress q rp rt ruby s samp select small span strong sub sup textarea time u var wbr img picture style svg path circle rect line ellipse polyline polygon g defs lineargradient radialgradient stop title text tspan clippath').split(' '))
const attributes=new Set(('id class style title alt role aria-label aria-hidden lang dir width height colspan rowspan open checked selected disabled readonly placeholder value max min size rows cols type viewbox d x y dx dy x1 x2 y1 y2 rx ry r cx cy fill fill-opacity fill-rule stroke stroke-width stroke-linecap stroke-linejoin stroke-opacity opacity transform offset stop-color points preserveaspectratio text-anchor font-size xmlns').split(' '))
function asset(files:Files,base:string,href:string){
  const path=base.split('/').slice(0,-1)
  if(href.startsWith('/'))path.length=0
  for(const segment of href.split(/[?#]/)[0].split('/')){
    if(segment==='..')path.pop()
    else if(segment&&segment!=='.')path.push(segment)
  }
  return files[path.join('/')]
}
export function pagePath(files:Files,current:string){
  const paths=Object.keys(files)
  if(/\.html?$/i.test(current)&&Object.hasOwn(files,current))return current
  return paths.find(p=>/^index\.html?$/i.test(p))||paths.find(p=>/\.html?$/i.test(p))||''
}
// Parse in inert template contents only. No source document nodes enter the main document.
export function staticPage(files:Files,path:string){
  const tpl=document.createElement('template')
  tpl.innerHTML=files[path]||''
  const content=tpl.content
  for(const el of Array.from(content.querySelectorAll('*'))){
    const tag=el.localName.toLowerCase()
    if(tag==='link'&&el.getAttribute('rel')?.toLowerCase()==='stylesheet'){
      const css=asset(files,path,el.getAttribute('href')||'')
      if(css){
        const style=document.createElement('style')
        style.textContent=css.replaceAll('<','\\3c ')
        el.replaceWith(style)
      }else el.remove()
      continue
    }
    if(!safeTags.has(tag)){el.remove();continue}
    for(const a of Array.from(el.attributes)){
      const k=a.name.toLowerCase()
      if(k==='src'&&tag==='img'&&/^data:image\/(png|jpeg|webp|gif);base64,[a-z0-9+/=]+$/i.test(a.value))continue
      if(!attributes.has(k)&&!/^data-[\w-]+$/.test(k))el.removeAttribute(a.name)
    }
    if(tag==='input'&&/^(file|image|password|submit)$/i.test(el.getAttribute('type')||''))el.setAttribute('type','text')
    if(tag==='style')el.textContent=(el.textContent||'').replaceAll('<','\\3c ')
  }
  const policy="default-src 'none'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'; object-src 'none'; frame-src 'none'; script-src 'none'"
  return '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="'+policy+'"><meta name="referrer" content="no-referrer"><meta name="viewport" content="width=device-width, initial-scale=1"><style>html{background:white;overflow-wrap:anywhere}body{pointer-events:none}@media(prefers-reduced-motion:reduce){*,*::after,*::before{animation:none!important;transition:none!important}}</style></head><body inert>'+tpl.innerHTML+'</body></html>'
}

