import {useLayoutEffect,useRef} from 'react'
import {flushSync} from 'react-dom'

export const allowMotion=()=>!document.documentElement.hasAttribute('data-reduce')&&!matchMedia('(prefers-reduced-motion: reduce)').matches

// A single indicator moves between real control bounds. The font and labels can change width.
export function Segments({value,label,className='seg',children}:{value:string|number|boolean,label:string,className?:string,children:React.ReactNode}){
  const ref=useRef<HTMLDivElement>(null)
  useLayoutEffect(()=>{
    const box=ref.current!
    const active=box.querySelector<HTMLElement>('button[aria-pressed=true]')
    if(!active){delete box.dataset.aligned;return}
    const align=()=>{
      if(!active.offsetWidth)return
      box.style.setProperty('--indicator-left',active.offsetLeft+'px')
      box.style.setProperty('--indicator-width',active.offsetWidth+'px')
      box.dataset.aligned='true'
    }
    const observer=new ResizeObserver(align)
    align()
    observer.observe(box)
    for(const item of box.querySelectorAll('button'))observer.observe(item)
    return()=>observer.disconnect()
  },[value])
  return <div ref={ref} role="group" aria-label={label} className={className+' segments'}>{children}</div>
}

// Capture only a user-initiated layout change. Incoming messages and form input stay synchronous.
let active:ViewTransition|undefined
export function transition(kind:'pane'|'page'|'layout'|'theme',commit:()=>void){
  if(!document.startViewTransition||!allowMotion()||document.hidden||document.querySelector('dialog[open]')){
    commit()
    return
  }
  if(active){active.skipTransition();commit();return}
  const root=document.documentElement
  root.dataset.scene=kind
  const next=document.startViewTransition(()=>flushSync(commit))
  active=next
  next.finished.finally(()=>{
    if(active===next){active=undefined;delete root.dataset.scene}
  })
}
