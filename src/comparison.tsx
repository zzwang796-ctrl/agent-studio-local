import {useState,useRef} from 'react'
import {ChevronsLeftRight} from 'lucide-react'

type Frames={before?:string,after:string,size:number,scale:number}
// The two renderings have exactly the same viewport. Moving the separator only clips them.
export function PageFrames({before,after,size,scale}:Frames){
  const stage=useRef<HTMLDivElement>(null)
  const [percent,setPercent]=useState(50)
  const [dragging,setDragging]=useState(false)
  const comparing=before!==undefined
  const move=(next:number)=>setPercent(Math.min(100,Math.max(0,Math.round(next))))
  function pointer(e:React.PointerEvent<HTMLButtonElement>){
    if(!e.currentTarget.hasPointerCapture(e.pointerId))return
    const r=stage.current!.getBoundingClientRect()
    move(100*(e.clientX-r.left)/Math.max(1,r.width))
  }
  function key(e:React.KeyboardEvent){
    const step=e.shiftKey?10:2
    const target:Record<string,number>={ArrowRight:percent+step,ArrowLeft:percent-step,ArrowUp:percent+step,ArrowDown:percent-step,Home:0,End:100,PageUp:percent+10,PageDown:percent-10}
    if(Object.hasOwn(target,e.key)){
      e.preventDefault()
      move(target[e.key])
    }
  }
  const frame=(markup:string,title:string)=><iframe sandbox="" referrerPolicy="no-referrer" title={title} srcDoc={markup}
    style={{width:size,height:100/scale+'%',transform:'translateX(-50%) scale('+scale+')'}}/>
  return <div ref={stage} className={'page-frames'+(comparing?' comparing':'')+(dragging?' dragging':'')}
    style={{width:size*scale,'--cut':percent+'%'} as React.CSSProperties}>
    <div className="render-layer after">{frame(after,comparing?'改后页面':'静态页面效果')}</div>
    {comparing&&<>
      <div className="render-layer before">{frame(before,'改前页面')}</div>
      <div className="curtain" aria-hidden="true"/>
      <button className="compare-handle" type="button" role="slider" aria-label="拖动对照改前和改后" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}
        aria-valuetext={'左侧改前 '+percent+'%，右侧改后 '+(100-percent)+'%'} title="左右拖动或使用方向键，双击居中"
        onPointerDown={e=>{if(!e.isPrimary||e.button!==0)return;e.currentTarget.setPointerCapture(e.pointerId);setDragging(true)}}
        onPointerMove={pointer} onLostPointerCapture={()=>setDragging(false)} onDoubleClick={()=>move(50)} onKeyDown={key}>
        <ChevronsLeftRight size={18}/>
      </button>
      <span className="frame-badge left" hidden={percent<18}>改前</span>
      <span className="frame-badge right" hidden={percent>82}>改后</span>
    </>}
  </div>
}
