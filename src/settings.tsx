import {GeminiPreference} from './gemini-model'
import {profiles,limits} from './capabilities'
import {CodexPreference} from './codex-model'
import {useState,useEffect} from 'react'
import {ArrowLeft, ArrowRight, LockKeyhole, KeyRound, RefreshCw, Power, Check, ChevronRight, Search, ShieldCheck, Terminal, UserRound, MessageSquare, Plus, X, Eye, EyeOff} from 'lucide-react'
import {Avatar,Icon,BusyButton,Empty,Meter,date,request,messageOf,useApp,sources, type Provider} from './core'
type Conversation={id:string,name:string,updated:number}
type Turn={author:string,text:string}
function KeyInput({provider}:{provider:Provider}){
  const {data,act,report}=useApp()
  const [open,setOpen]=useState(false),[remember,setRemember]=useState(false)
  const [text,setText]=useState(''),[clear,setClear]=useState(false)
  const status=data.keys[provider]
  const label=status==='saved'?'已加密保存':status==='session'?'仅本次可用':'未配置'
  const submit=async(remove=false)=>{
    await act({type:'key',provider,key:remove?null:text,remember})
    setText('');setOpen(false);setRemember(false);setClear(false)
    report(remove?'已移除本机密钥':'已配置，尚未发送模型请求')
  }
  return <div className="connection-item">
    <div className="line"><Avatar person={{id:'',name:'',role:'',provider,model:'',instructions:''}} size={38}/>
      <div className="grow"><b>{sources[provider].name}</b><small>{sources[provider].service} · {label}</small></div>
      <button className="secondary" onClick={()=>{setText('');setOpen(!open);setClear(false)}}>{open?'收起':status?'管理':'配置'}</button>
    </div>
    {provider==='gemini'&&<GeminiPreference/>}
    {open&&<div className="key-area">
      <label>{status?'更换':'输入'} API Key<input className="key" type="password" autoComplete="new-password" spellCheck={false} value={text} placeholder="不会回显已保存的密钥" onChange={e=>setText(e.target.value)}/></label>
      <label className="line checkbox"><input type="checkbox" checked={remember} onChange={e=>setRemember(e.target.checked)}/>用 Windows 用户加密保存，下次启动仍可使用</label>
      {status==='saved'&&!remember&&<small>保存临时密钥会同时移除之前保存的版本。</small>}
      <div className="line">
        {status&&(clear?<BusyButton className="plain danger" run={()=>submit(true)}>确认移除密钥</BusyButton>:<button className="plain danger" onClick={()=>setClear(true)}>移除</button>)}<div className="grow"/>
        <BusyButton className="primary" disabled={!text.trim()} run={()=>submit()}>保存配置</BusyButton>
      </div>
    </div>}
  </div>
}
export function Settings(){
  const {data,act,show,report,p,reduced,toggleMotion,confirmRuns,toggleRunConfirmation}=useApp()
  const [reserve,set]=useState(data.reserve)
  const account=data.account,g=data.antigravity
  return <div className="form-body settings">
    <label className="line motion-setting"><span className="grow"><b>运行前再次确认</b><small>关闭后，点击运行、连续交接或执行本轮即开始。仅影响本浏览器，额度保护仍生效。</small></span>
      <input type="checkbox" role="switch" aria-label="运行前再次确认" checked={confirmRuns} onChange={toggleRunConfirmation}/>
    </label>
    <label className="line motion-setting"><span className="grow"><b>减少动态效果</b><small>保留交接方向、进度和回放控制。关闭时跟随系统设置。</small></span>
      <input type="checkbox" role="switch" aria-label="减少动态效果" checked={reduced} onChange={toggleMotion}/>
    </label>
    <details className="ability-guide"><summary>Agent 全局专长与派工规则</summary>
      <small>所有项目共用。手动指定优先，自动派工先匹配交付物，再用岗位区分同一服务的成员。{limits}</small>
      {(Object.keys(sources) as Provider[]).map(k=><section key={k}>
        <div className="line"><Avatar size={22} person={{id:k,name:sources[k].name,provider:k,role:'',instructions:'',model:''}}/><b>{sources[k].name}</b><span>{profiles[k].focus}</span></div>
        <p>交付 · {profiles[k].deliver}</p><small>{profiles[k].boundary}</small>
      </section>)}
    </details>
    <p className="muted">连接设置在本机项目间共用。点击左下角 Agent 可单独会话，进入公司后点「当前团队」可编辑岗位和模型。</p>
    <div className="connection-item">
      <div className="line">
        <Avatar size={40} person={{id:'',provider:'codex',name:'',role:'',model:'',instructions:''}}/>
        <div className="grow"><b>Codex</b><small>{account?.ready?'已登录 ChatGPT · 本机 CLI':'使用本机 ChatGPT 订阅'}</small></div>
        <BusyButton className="secondary" run={()=>act({type:'connection'})}><RefreshCw size={14}/>{account?'刷新':'检查登录'}</BusyButton>
      </div>
      <CodexPreference/>
      {account?.reason&&<p className="hint">{account.reason}</p>}
      {account?.ready&&<div className="quota">
        {account.windows.map((w,i)=><div key={i}>
          <div className="line"><span>{w.minutes===300?'五小时':w.minutes===10080?'本周':w.minutes+' 分钟'}剩余</span><b>{w.remaining}%</b></div><Meter value={w.remaining} max={100}/><small>{w.resets?date(w.resets)+' 刷新':'暂无刷新时间'}</small>
        </div>)}
      </div>}
      {!!account&&<small>最近读取 {date(account.at)} · 每次启动 Codex 前重新检查</small>}
      <label className="reserve"><div className="line">五小时保留线<div className="grow"/><b>{reserve}%</b></div>
        <input aria-label="五小时保留线" type="range" min="0" max="95" value={reserve} onChange={e=>set(Number(e.target.value))}/>
      </label>
      <small>{reserve?'低于或等于此值时，不再启动下一步。无法读取额度也会暂停。':'保留线已关闭，无法读取额度时也会运行。'} 不限制单次用量。</small>
      <div className="line">
        <button className="plain" onClick={()=>show({type:'import'})}><Terminal size={14}/>查看本机 Codex 会话</button>
        <div className="grow"/>
        {reserve!==data.reserve&&<BusyButton className="primary" run={async()=>{await act({type:'reserve',value:reserve});report('已保存保护设置')}}>保存保留线</BusyButton>}
      </div>
    </div>
    <div className="connection-item">
      <div className="line">
        <Avatar size={38} person={{id:'',provider:'antigravity',name:'',role:'',model:'',instructions:''}}/>
        <div className="grow"><b>Antigravity · 反重力</b><small>{g.ready?'Google 个人方案 · 已连接':g.installed?'官方 CLI · 已安装':'需要安装官方 CLI'}</small></div>
        <BusyButton className="secondary" disabled={!g.installed} run={()=>act({type:'gravityConnection'})}><RefreshCw size={14}/>{g.ready?'刷新':'检查额度'}</BusyButton>
      </div>
      {g.ready&&g.remaining!==undefined&&<div className="quota"><div>
        <div className="line"><span>Gemini 本周剩余</span><b>{g.remaining}%</b></div>
        <Meter value={g.remaining} max={100}/><small>{g.resets?date(g.resets)+' 刷新':'暂无刷新时间'}</small>
      </div></div>}
      {g.reason&&<p className="hint">{g.reason}</p>}
      <small>{g.at?'最近检查 '+date(g.at)+' · ':''}每次运行前检查额度。仅使用方案配额，不使用额外积分或 Gemini API 密钥。</small>
    </div>
    {(['claude','gemini','deepseek'] as const).map(v=><KeyInput key={v} provider={v}/>)}
    <div className="hint"><div className="line"><LockKeyhole size={14}/> 本机使用</div>真实模式下，发送私聊、请主管组队或执行任务会请求模型。API Key 默认随服务退出清除，不会写入聊天。请勿粘贴在消息中。</div>
    <button className="plain danger" onClick={()=>show({type:'shutdown'})}><Power size={15}/>关闭本地服务</button>
  </div>
}
export function ImportThreads({draft}:{draft:{title?:string,text?:string}}){
  const {show,p,choose,my}=useApp()
  const [all,setAll]=useState<Conversation[]>([]),[turns,setTurns]=useState<Turn[]>([]),[q,setQ]=useState(''),[sel,setSel]=useState<Conversation>()
  const [selected,setSelected]=useState<number[]>([])
  const [error,setError]=useState(''),[pending,setPending]=useState(false)
  const [body,setBody]=useState(''),[title,setTitle]=useState('')
  useEffect(()=>{setBody(draft?.text||'');setTitle(draft?.title||'');void load()},[])
  async function load(thread?:Conversation){
    setPending(true);setError('');setSel(thread);setSelected([]);setTurns([])
    try{
      if(thread){const r=await request({type:'turns',id:thread.id});setTurns(r.turns)}
      else setAll((await request({type:'threads',search:q})).list)
    }catch(e){setError(messageOf(e))}finally{setPending(false)}
  }
  const combined=[body,...turns.filter((_,i)=>selected.includes(i)).map(t=>t.author+'：'+t.text)].filter(Boolean).join('\n\n')
  return <div className="form-body">
    <p className="muted">只读查看本机当前账号的最近会话。选中的公开文字会进入新任务草稿，确认前不会发送给任何模型。</p>
    {!sel?<div className="line"><label className="query grow"><Search size={15}/><input value={q} onChange={e=>setQ(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&!pending)void load()}} placeholder="搜索本机会话标题"/></label><button className="secondary" disabled={pending} onClick={()=>void load()}>搜索</button></div>:
      <button className="plain" onClick={()=>{setSel(undefined);setTurns([]);setError('')}} disabled={pending}><ArrowLeft size={15}/>返回会话</button>}
    {pending?<p className="muted">正在读取本地会话…</p>:error?<p className="error-box">{error}</p>:!sel?<div className="results">
      {all.map(t=><button key={t.id} onClick={()=>void load(t)}><MessageSquare size={16}/><span className="grow">{t.name}</span><small>{date(t.updated)}</small><ChevronRight size={14}/></button>)}
      {!all.length&&<Empty title="没有匹配的本机会话" desc="仅可引用当前 CLI 可见的历史会话。"/>}
    </div>:<>
      <b>{sel.name}</b><small className="muted">最近 8 轮，每条最多显示和引用 5000 字。</small>
      {turns.map((t,i)=><label className="turn" key={i}><div className="line"><input type="checkbox" checked={selected.includes(i)} onChange={e=>setSelected(e.target.checked?[...selected,i]:selected.filter(x=>x!==i))}/><b>{t.author}</b></div><pre>{t.text}</pre></label>)}
      {!turns.length&&<Empty title="这段会话没有可引用的消息"/>}
      <div className="line import-action"><small>{combined.length} / 16000 字</small><div className="grow"/>
        <button className="primary" disabled={!selected.length||combined.length>16000} onClick={()=>{show({type:'assign',demo:false,text:combined,title:title||sel.name.slice(0,76)})}}>引用到新任务 <ArrowRight size={14}/></button>
      </div>
    </>}
  </div>
}

