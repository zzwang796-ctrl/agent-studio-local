import { spawn,execFileSync } from 'node:child_process'
import { existsSync, mkdirSync } from 'node:fs'
import { join,delimiter,isAbsolute } from 'node:path'
import { createInterface } from 'node:readline'
import { check, Problem } from './domain.mjs'

let appBinary
function cmd(){
  if(appBinary&&existsSync(appBinary))return [appBinary,[]]
  if(process.platform==='win32'&&appBinary!==null){
    try{
      const ps=join(process.env.SystemRoot||'C:\\Windows','System32','WindowsPowerShell','v1.0','powershell.exe')
      const root=execFileSync(ps,['-NoProfile','-NonInteractive','-Command','Get-AppxPackage -Name OpenAI.Codex | Select-Object -First 1 -ExpandProperty InstallLocation'],{windowsHide:true,encoding:'utf8',timeout:8000,stdio:['ignore','pipe','ignore']}).trim()
      const candidate=join(root,'app','resources','codex.exe')
      if(isAbsolute(root)&&existsSync(candidate)){appBinary=candidate;return [candidate,[]]}
    }catch{/* Standalone Codex installations have no AppX package. */}
    appBinary=null
  }
  const names=process.platform==='win32'?['codex.exe']:['codex']
  const folders=(process.env.PATH||'').split(delimiter).filter(isAbsolute)
  for(const folder of folders)for(const n of names){
    const file=join(folder,n)
    if(existsSync(file)) return [file,[]]
  }
  if(process.env.APPDATA)folders.push(join(process.env.APPDATA,'npm'))
  for(const folder of folders){
    const file=join(folder,'node_modules','@openai','codex','bin','codex.js')
    if(existsSync(file))return [process.execPath,[file]]
  }
  throw new Problem('未找到本机 Codex CLI。安装并运行 codex login 后，重启工作台。')
}
function launch(args,cwd) {
  mkdirSync(cwd,{recursive:true})
  const [file,prefix]=cmd()
  const env={...process.env}
  for(const name of Object.keys(env)) if(/(API_KEY|ACCESS_TOKEN|AUTH_TOKEN|SECRET|^OPENAI_|^CODEX_(THREAD|INTERNAL|CI|API)|^AGENT_STUDIO_)/i.test(name))delete env[name]
  const child=spawn(file,[...prefix,...args],{cwd,windowsHide:true,shell:false,env,stdio:['pipe','pipe','pipe']})
  child.stdin.on('error',()=>{})
  child.stderr.resume()
  return child
}
function kill(child){
  if(!child.pid||child.exitCode!==null||child.signalCode)return
  if(process.platform==='win32'){
    const proc=spawn(join(process.env.SystemRoot||'C:\\Windows','System32','taskkill.exe'),['/PID',String(child.pid),'/T','/F'],{windowsHide:true,stdio:'ignore'})
    proc.once('error',()=>child.kill())
    proc.once('exit',c=>{if(c)child.kill()})
  }else child.kill()
}
// One short-lived, stdio-only app-server per explicit metadata request. No HTTP RPC proxy.
async function metadata(cwd,work,signal) {
  const child=launch(['app-server','--listen','stdio://'],cwd)
  let counter=0,ended=false
  const waiting=new Map()
  function fail(){
    ended=true
    for(const f of waiting.values()) f.reject(new Problem('Codex 本机连接已关闭，请检查 CLI 版本和登录状态。'))
    waiting.clear()
  }
  function ask(method,params) {
    if(ended||signal?.aborted)throw new Problem('已取消本机连接')
    return new Promise((resolve,reject)=>{
      const id=++counter
      const timer=setTimeout(()=>{
        waiting.delete(id)
        reject(new Problem('读取 Codex 信息超时，请检查网络或稍后重试。'))
      },16000)
      waiting.set(id,{resolve:x=>{clearTimeout(timer);resolve(x)},reject:x=>{clearTimeout(timer);reject(x)}})
      child.stdin.write(JSON.stringify({id,method,params})+'\n')
    })
  }
  const abort=()=>{fail();kill(child)}
  signal?.addEventListener('abort',abort,{once:true})
  child.on('error',fail);child.on('exit',fail)
  const lines=createInterface({input:child.stdout})
  lines.on('line',line=>{
    let packet;try{packet=JSON.parse(line)}catch{return}
    const w=waiting.get(packet.id)
    if(!w||packet.method)return
    waiting.delete(packet.id)
    if(packet.error)w.reject(Object.assign(new Problem('Codex 未提供这项信息。请检查 CLI 版本、账号或会话是否仍可用。'),{rpcCode:packet.error.code}))
    else w.resolve(packet.result)
  })
  try{
    await ask('initialize',{clientInfo:{name:'agent_studio_local',title:'Agent Studio',version:'0.2.0'}})
    child.stdin.write(JSON.stringify({method:'initialized',params:{}})+'\n')
    return await work(ask)
  }finally{
    signal?.removeEventListener('abort',abort)
    child.stdin.end()
    lines.close()
    const timeout=setTimeout(()=>kill(child),1200)
    timeout.unref()
    child.on('exit',()=>clearTimeout(timeout))
  }
}
export async function inspectAccount(cwd,signal) {
  return metadata(cwd,async ask=>{
    const {account}=await ask('account/read',{refreshToken:false})
    const valid=account?.type==='chatgpt'
    const result={ready:valid,at:Date.now(),windows:[],reason:valid?'':account?.type==='apiKey'?'本机当前使用 API Key。请选择使用 ChatGPT 登录。':'请先在终端运行 codex login，用 ChatGPT 登录。'}
    if(valid){
      try{
        const r=await ask('account/rateLimits/read',{excludeResetCreditDetails:true})
        const b=r.rateLimitsByLimitId?.codex||r.rateLimits||{}
        for(const w of [b.primary,b.secondary])if(w&&Number.isFinite(w.usedPercent))
          result.windows.push({minutes:w.windowDurationMins,remaining:Math.max(0,Math.min(100,100-w.usedPercent)),resets:w.resetsAt?1000*w.resetsAt:null})
      }catch{result.reason='已登录，暂时无法读取额度'}
    }
    return result
  },signal)
}
export function guardAccount(acct,reserve){
  check(acct.ready,acct.reason||'Codex 尚未登录')
  const short=acct.windows.find(w=>w.minutes===300)
  check(!reserve||short,'暂时无法确认五小时额度，为防止超限，已暂停。请刷新模型连接。')
  check(!short||short.remaining>reserve,'五小时额度已达到保留线，已暂停。刷新后可手动继续。')
  check(!acct.windows.some(w=>w.remaining<=0),'当前订阅窗口已无剩余额度，已暂停。')
}
// Only expose names usable with exec --model. Other app-server fields stay private.
export async function readCodexModels(ask){
  const models=new Map(),seen=new Set()
  let cursor
  do{
    const page=await ask('model/list',{modelProvider:'openai',includeHidden:false,limit:50,...(cursor?{cursor}:{})})
    check(Array.isArray(page?.data),'无法读取 Codex 模型列表，请检查 CLI 版本。')
    for(const row of page.data){
      const id=row?.model??row?.id
      if(row?.hidden||typeof id!=='string'||!/^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,99}$/.test(id)||models.has(id))continue
      if(Array.isArray(row.inputModalities)&&row.inputModalities.length&&!row.inputModalities.includes('text'))continue
      const label=typeof row.displayName==='string'?row.displayName.trim().slice(0,100):''
      models.set(id,{id,name:label||id,recommended:row.isDefault===true})
    }
    cursor=page.nextCursor
    if(cursor){
      check(typeof cursor==='string'&&!seen.has(cursor)&&seen.size<10,'Codex 模型列表分页异常，请刷新。')
      seen.add(cursor)
    }
  }while(cursor)
  check(models.size,'本机 Codex 没有返回可选模型，请检查登录和 CLI 版本。')
  return [...models.values()]
}
export function listCodexModels(cwd){
  return metadata(cwd,readCodexModels)
}
export function listThreads(cwd,search=''){
  return metadata(cwd,async ask=>{
    const r=await ask('thread/list',{limit:30,currentAccountOnly:true,useStateDbOnly:true,sortKey:'updated_at',...(search?{searchTerm:search}:{})})
    return r.data.map(t=>({id:t.id,name:(t.name||t.preview||'未命名会话').slice(0,90),updated:t.updatedAt*1000}))
  })
}
export function readThread(cwd,threadId){
  check(/^[a-f0-9-]{30,40}$/i.test(threadId),'无效会话编号')
  return metadata(cwd,async ask=>{
    let turns
    try{
      const r=await ask('thread/turns/list',{threadId,limit:8,sortDirection:'desc',itemsView:'full'})
      turns=r.data.slice().reverse()
    }catch(error){
      if(![-32600,-32601,-32602].includes(error.rpcCode))throw error
      const r=await ask('thread/read',{threadId,includeTurns:true})
      turns=r.thread.turns.slice(-8)
    }
    const out=[]
    for(const turn of turns){
      for(const it of turn.items||[]) {
        if(it.type==='userMessage'){
          const text=it.content.filter(x=>x.type==='text').map(x=>x.text).join('\n')
          if(text)out.push({author:'我',text:text.slice(0,5000)})
        }else if(it.type==='agentMessage'&&it.phase!=='commentary'&&it.text){
          out.push({author:'Codex',text:it.text.slice(0,5000)})
        }
      }
    }
    return out.slice(-16)
  })
}
export function parseEvent(c,r){
  if(r.type==='item.completed'&&r.item?.type==='agent_message'&&r.item.text)c.text=r.item.text
  if(r.type==='turn.completed'&&r.usage)c.usage={input:r.usage.input_tokens,output:r.usage.output_tokens}
  if(r.type==='turn.failed')c.failed=true
  if(r.type==='error'||r.type==='turn.failed'){
    const m=r.message||r.error?.message||''
    if(/rate limit|usage limit|quota/i.test(m))c.error='Codex 当前额度不足，请稍后再试。'
    else if(/auth|login|401/i.test(m))c.error='Codex 登录失效，请在终端运行 codex login。'
    else if(/timed? ?out|disconnected|reconnect|connection (?:closed|reset)|network|dns error|error sending request/i.test(m))c.error='Codex 网络连接中断或超时，请检查网络或代理后重试。'
    else if(/sandbox/i.test(m))c.error='Codex 沙箱不可用，请检查 Windows 下的 Codex 设置。'
    else if(/not supported|invalid[ _-]model|model.*not[ _-]found/i.test(m))c.error='当前账号无法使用此模型，请重新选择 Codex 模型或切回「跟随 CLI 默认」。'
  }
}
export function execCodex({model,prompt,signal,cwd,progress=()=>{}},start=launch){
  signal.throwIfAborted()
  const args=['exec','--ephemeral','--sandbox','read-only','--skip-git-repo-check','--json','--ignore-user-config',
    // Keep OpenAI authentication and the default endpoint. Avoid waiting on a blocked WebSocket upgrade.
    '-c','model_provider="studio_http"','-c','model_providers.studio_http.name="OpenAI"',
    '-c','model_providers.studio_http.requires_openai_auth=true','-c','model_providers.studio_http.wire_api="responses"',
    '-c','model_providers.studio_http.supports_websockets=false',
    '-c','model_reasoning_effort="low"','-c','web_search="disabled"','-c','forced_login_method="chatgpt"',
    '-c','features.apps=false','-c','features.plugins=false','-c','features.multi_agent=false',
    '-c','features.shell_tool=false','-c','features.unified_exec=false','-c','features.hooks=false']
  if(model)args.push('--model',model)
  args.push('-')
  const child=start(args,cwd)
  return new Promise((resolve,reject)=>{
    const result={text:'',usage:null}
    let settled=false
    const lines=createInterface({input:child.stdout})
    function finish(error){
      if(settled)return
      settled=true
      signal.removeEventListener('abort',abort)
      lines.close()
      child.stdout.resume()
      progress('closed')
      // A CLI can wait for background cleanup long after its terminal JSON event.
      if(child.exitCode===null&&!child.signalCode){
        const timeout=setTimeout(()=>kill(child),2500)
        timeout.unref()
        child.once('exit',()=>clearTimeout(timeout))
      }
      if(signal.aborted)return reject(signal.reason)
      if(error)return reject(error)
      if(result.failed||!result.text?.trim())return reject(new Problem(result.error||'Codex 没有返回交付内容。请检查 CLI 登录、连接与模型设置。'))
      resolve({text:result.text,usage:result.usage})
    }
    const abort=()=>{kill(child);finish(signal.reason)}
    signal.addEventListener('abort',abort,{once:true})
    lines.on('line',line=>{
      if(settled||!line.startsWith('{'))return
      let event
      try{event=JSON.parse(line)}catch{return}
      parseEvent(result,event)
      if(event.type==='thread.started')progress('connected')
      if(event.type==='turn.started')progress('generating')
      if(event.type==='error'&&/retry|reconnect/i.test(event.message||''))progress('reconnecting')
      if(event.type==='item.completed'&&event.item?.type==='agent_message')progress('received')
      if(event.type==='turn.completed'){progress('finalizing');finish()}
      if(event.type==='turn.failed')finish()
    })
    child.once('error',()=>finish(new Problem('无法启动本机 Codex CLI，请检查安装路径与权限。')))
    child.once('close',code=>{
      if(code!==0)result.failed=true
      finish()
    })
    if(signal.aborted)return abort()
    child.stdin.end(prompt,'utf8')
  })
}

