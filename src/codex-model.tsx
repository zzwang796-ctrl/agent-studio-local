import {preferredGemini,rememberGemini} from './gemini-model'
import {createContext,useCallback,useContext,useEffect,useRef,useState,type ReactNode} from 'react'
import {List,RefreshCw} from 'lucide-react'
import {Icon,Select,messageOf,request,sources,type Provider} from './core'

type Model={id:string,name:string,recommended:boolean}
type Catalog={models:Model[],loading:boolean,error:string,refresh:(force?:boolean)=>void,preferred:string,remember:(id:string)=>void}
const Models=createContext<Catalog>(null!)
const key='as:codex-model'
const valid=/^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,99}$/
export function CodexModels({children}:{children:ReactNode}){
  const [preferred,setPreferred]=useState(()=>{
    try{const id=localStorage.getItem(key)||'';return valid.test(id)?id:''}catch{return ''}
  })
  const [models,setModels]=useState<Model[]>([])
  const [loading,setLoading]=useState(false),[error,setError]=useState('')
  const busy=useRef(false),expires=useRef(0)
  const refresh=useCallback(async(force=false)=>{
    if(busy.current||(!force&&Date.now()<expires.current))return
    busy.current=true
    setLoading(true);setError('')
    try{
      const result=await request({type:'codexModels'})
      setModels(result.models)
      expires.current=Date.now()+300000
    }catch(e){setError(messageOf(e))}
    finally{busy.current=false;setLoading(false)}
  },[])
  function remember(id:string){
    setPreferred(id)
    if(!id||valid.test(id))try{localStorage.setItem(key,id)}catch{/* Keep the selection in this tab. */}
  }
  return <Models.Provider value={{models,loading,error,refresh,preferred,remember}}>{children}</Models.Provider>
}

// Private conversations and new assignments share a browser preference.
// Existing members and explicit draft choices have their own stored model.
export function useAgentModel(provider:Provider,initial:string|undefined,demo:boolean){
  const {preferred,remember}=useContext(Models)
  const simulated=(provider==='codex'||provider==='gemini')&&demo
  const [override,setOverride]=useState(simulated?undefined:initial)
  const [practice,setPractice]=useState(simulated?initial:undefined)
  const model=(simulated?practice:override)??(provider==='codex'?preferred:provider==='gemini'?preferredGemini():sources[provider].default)
  function change(value:string){
    if(simulated)setPractice(value)
    else if(provider==='codex'){remember(value);setOverride(undefined)}
    else {if(provider==='gemini')rememberGemini(value);setOverride(value)}
  }
  function resetModel(){setOverride(undefined);setPractice(undefined)}
  return {model,setModel:change,resetModel}
}
type Props={value:string,onChange:(id:string)=>void,label?:string,withRefresh?:boolean}
export function CodexModel({value,onChange,label='Codex 模型',withRefresh=false}:Props){
  const {models,loading,error,refresh}=useContext(Models)
  const [manual,setManual]=useState(false)
  useEffect(()=>{refresh()},[refresh])
  const selected=models.find(m=>m.id===value)
  return <span className="codex-picker">
    {manual?<><input aria-label={label+' ID'} value={value} maxLength={100} placeholder="留空跟随 CLI 默认" autoFocus autoComplete="off" spellCheck={false}
      onFocus={e=>e.target.select()} onChange={e=>onChange(e.target.value)}/>
      <Icon title="返回 Codex 模型列表" onClick={()=>setManual(false)}><List/></Icon></>:
      <Select aria-label={label} value={value} title={value||'跟随 Codex CLI 默认模型'} onChange={e=>{
        const id=e.target.value
        if(id==='@manual')setManual(true)
        else onChange(id)
      }}>
        <option value="">跟随 CLI 默认</option>
        {value&&!selected&&<option value={value}>{value}{!loading&&!error?' · 自定义':''}</option>}
        {loading&&<option disabled value="@loading">正在读取模型…</option>}
        {models.map(m=><option value={m.id} key={m.id}>{m.name}{m.recommended?'（推荐）':''}</option>)}
        {error&&<option disabled value="@error">列表读取失败，点击刷新重试</option>}
        <option value="@manual">手动输入模型 ID…</option>
      </Select>}
    {(withRefresh||error||loading)&&<Icon title={error?'重新读取 Codex 模型':'刷新 Codex 模型'} disabled={loading} onClick={()=>refresh(true)}>
      {loading?<i className="spinner"/>:<RefreshCw/>}
    </Icon>}
    {error&&<small role="status">{error}</small>}
  </span>
}
export function CodexPreference(){
  const {preferred,remember}=useContext(Models)
  return <div className="codex-preference">
    <div className="line"><span>默认模型</span><CodexModel value={preferred} onChange={remember} label="Codex 默认模型" withRefresh/></div>
    <small>本浏览器的 Codex 私聊与新任务共用此选择。已保存的团队成员保持原设置。</small>
  </div>
}
