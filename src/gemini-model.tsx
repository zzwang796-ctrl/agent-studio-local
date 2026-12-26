import {useState} from 'react'
import {Select,Icon} from './core'
import {List} from 'lucide-react'
import {geminiChoice,geminiModels,defaultGemini} from './gemini'
const preference='studio.gemini.model'
export function preferredGemini(){
  try{return geminiChoice(localStorage.getItem(preference))}catch{return defaultGemini}
}
export function rememberGemini(id:string){
  try{localStorage.setItem(preference,geminiChoice(id))}catch{/* browser storage unavailable */}
}
type Props={value:string,onChange:(value:string)=>void,label?:string,custom?:boolean}
export function GeminiModel({value,onChange,label='Gemini 模型',custom=true}:Props){
  const [manual,edit]=useState(false)
  return <span className="codex-picker">
    {manual?<><input aria-label={label+' ID'} autoFocus maxLength={100} value={value} onChange={e=>onChange(e.target.value)}/>
      <Icon title="返回 Gemini 模型列表" onClick={()=>edit(false)}><List/></Icon></>:
      <Select aria-label={label} value={value} title={value} onChange={e=>e.target.value==='@manual'?edit(true):onChange(e.target.value)}>
        {!geminiModels.some(m=>m.id===value)&&<option value={value}>{value} · 自定义</option>}
        <optgroup label="支持免费层">
          {geminiModels.map(m=><option value={m.id} key={m.id}>{m.name}</option>)}
        </optgroup>
        {custom&&<option value="@manual">自定义 ID（可能收费）…</option>}
      </Select>}
  </span>
}
export function GeminiPreference(){
  const [model,set]=useState(preferredGemini)
  return <div className="codex-preference">
    <div className="line"><span>默认模型</span><GeminiModel custom={false} label="Gemini 默认模型" value={model} onChange={id=>{rememberGemini(id);set(id)}}/></div>
    <small>用于本浏览器的私聊和新任务。请在 <a href="https://aistudio.google.com/api-keys" target="_blank" rel="noreferrer">Google AI Studio</a> 选择 Free Tier 项目的密钥。已开通计费的项目可能收费，工作台无法核实套餐。<a href="https://aistudio.google.com/rate-limit" target="_blank" rel="noreferrer">查看额度</a></small>
  </div>
}
