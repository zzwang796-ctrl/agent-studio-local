import {spawn} from 'node:child_process'
import {existsSync,mkdtempSync,rmdirSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {createInterface} from 'node:readline'
import {Problem,check,checkGravityModel} from './domain.mjs'

const settings={useG1Credits:false,permissions:{deny:['read_file(*)','write_file(*)','command(*)','read_url(*)','execute_url(*)','download_url(*)','mcp(*)']}}
const bundled=fileURLToPath(new URL('./runtime/agy.exe',import.meta.url))
const installed=process.env.LOCALAPPDATA&&join(process.env.LOCALAPPDATA,'agy','bin','agy.exe')
const missing='未找到反重力 CLI，请安装官方 agy 后重启工作台。'
const unavailable='无法确认反重力周额度，请检查 Google 登录和网络。仅支持个人方案，不使用 API Key。'
export function parseUsage(envelope){
  const cmd=envelope?.command
  check(envelope?.status==='SUCCESS'&&cmd?.name==='usage'&&Array.isArray(cmd.data?.groups),unavailable)
  const buckets=cmd.data.groups.flatMap(g=>Array.isArray(g?.buckets)?g.buckets:[])
  const w=buckets.find(b=>b?.id==='gemini-weekly'&&b.window==='weekly')
  const fraction=w?.remaining_fraction
  check(Number.isFinite(fraction)&&fraction>=0&&fraction<=1,unavailable)
  const resets=Date.parse(w.reset_time)
  const blocked=buckets.some(b=>b?.id?.startsWith('gemini-')&&b.remaining_fraction===0)
  return {installed:true,ready:true,at:Date.now(),remaining:Math.round(fraction*10000)/100,resets:Number.isFinite(resets)?resets:null,blocked}
}
function failure(text,meta){
  if(/not (?:currently )?available in your (?:location|country|region)|user location is not supported/i.test(text))
    return new Problem('Google 提示当前地区暂不支持个人服务（403）。请核对 Google 账号所属地区，确认服务可用后再检查额度。')
  if(/api.key|unauthenticated|sign.in|login|not logged/i.test(text))return new Problem('请在反重力 CLI 使用个人 Google 账号登录后刷新额度。')
  if(/permission_denied|code 403/i.test(text))return new Problem('Google 拒绝访问（403），请核对反重力账号的使用资格。')
  if(meta)return new Problem(unavailable)
  if(/quota|resource.exhausted|rate.limit|429/i.test(text))return new Problem('反重力额度不足或触发限流，请刷新额度并稍后再试。')
  if(/unavailable|high demand|503|timeout/i.test(text))return new Problem('反重力连接超时或服务繁忙，请稍后再试。')
  if(/model/i.test(text))return new Problem('反重力当前无法使用该模型，请检查账号或切换模型。')
  return new Problem('反重力未返回完整回复，请检查 CLI 登录和网络。')
}
export function createAntigravity({binary=[bundled,installed].find(p=>p&&existsSync(p)),run=spawn,update=()=>{}}={}){
  const initial={installed:!!binary,reason:binary?'':missing}
  function invoke(args,signal,prompt,progress=()=>{}){
    signal.throwIfAborted()
    check(binary,missing)
    const meta=prompt===undefined
    const env={...process.env}
    for(const k of Object.keys(env))if(/KEY|TOKEN|SECRET|GOOGLE|GEMINI|ANTIGRAVITY|^AGY_|^CODEX_|^AGENT_STUDIO_/i.test(k))delete env[k]
    const cwd=mkdtempSync(join(tmpdir(),'agent-studio-agy-'))
    const tidy=()=>{try{rmdirSync(cwd)}catch{/* Never recursively delete a nonempty workspace. */}}
    return new Promise((resolve,reject)=>{
      let child
      try{child=run(binary,args,{cwd,env,shell:false,windowsHide:true,stdio:['pipe','pipe','pipe']})}
      catch{tidy();reject(new Problem(missing));return}
      let done=false,diagnostic='',raw=''
      const lines=createInterface({input:child.stdout})
      const stop=()=>{if(child.exitCode===null&&!child.signalCode)child.kill()}
      const abort=()=>{stop();end(signal.reason)}
      function end(error,value){
        if(done)return
        done=true
        signal.removeEventListener('abort',abort)
        lines.close()
        child.stdout.resume()
        if(child.exitCode===null){
          const timer=setTimeout(stop,2000)
          timer.unref()
          child.once('exit',()=>clearTimeout(timer))
        }
        if(error)reject(error)
        else resolve(value)
      }
      child.stdin.on('error',()=>{})
      child.stderr.setEncoding('utf8').on('data',s=>{diagnostic=(diagnostic+s).slice(-3000)})
      child.once('error',()=>end(new Problem('反重力 CLI 启动失败，请检查安装。')))
      child.once('close',code=>{
        tidy()
        if(done)return
        if(meta&&code===0){
          try{return end(null,parseUsage(JSON.parse(raw)))}catch{return end(new Problem(unavailable))}
        }
        end(failure(diagnostic+raw,meta))
      })
      lines.on('line',s=>{
        if(done)return
        if(meta){
          if(raw.length+s.length>1000000)return end(new Problem(unavailable))
          raw+=s
          return
        }
        let event
        try{event=JSON.parse(s)}catch{return}
        if(event.event==='init')progress('generating')
        if(event.event!=='result')return
        const r=event.result
        if(r?.status!=='SUCCESS'||typeof r.response!=='string'||!r.response.trim())return end(failure(String(r?.error||''),false))
        progress('received')
        end(null,{text:r.response.trim(),usage:{input:r.usage?.input_tokens,output:r.usage?.output_tokens}})
      })
      signal.addEventListener('abort',abort,{once:true})
      if(signal.aborted)return abort()
      child.stdin.end(meta?'':JSON.stringify({event:'user',message:{content:prompt}})+'\n','utf8')
    })
  }
  async function refresh(signal){
    const timeout=AbortSignal.timeout(25000)
    try{
      const info=await invoke(['usage','--json'],signal?AbortSignal.any([signal,timeout]):timeout)
      update(info)
      return info
    }catch(e){
      if(signal?.aborted)throw signal.reason
      const info={...initial,ready:false,at:Date.now(),reason:e instanceof Problem?e.message:unavailable}
      update(info)
      return info
    }
  }
  async function generate({model,prompt,signal,progress=()=>{}}){
    checkGravityModel(model)
    progress('gravityQuota')
    const info=await refresh(signal)
    signal.throwIfAborted()
    check(info.ready,info.reason)
    check(!info.blocked&&info.remaining>0,'反重力额度已用完，已暂停。不会使用额外积分或 API Key。')
    progress('gravityLaunch')
    const args=['--settings',JSON.stringify(settings),'--no-server','--model',model,'--input-format','stream-json','--output-format','stream-json','--print-timeout','145s','--disable-slash-commands','--mode','plan']
    return invoke(args,signal,prompt,progress)
  }
  return {initial,refresh,generate}
}
