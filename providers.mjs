import {spawn} from 'node:child_process'
import {join} from 'node:path'
import {check,Problem,providers,field} from './domain.mjs'
import {setTimeout as delay} from 'node:timers/promises'
import {guardAccount,inspectAccount,execCodex} from './codex.mjs'

export function protect(value,encrypt=true){
  check(process.platform==='win32','持久保存需要 Windows DPAPI，请改用临时密钥。')
  const ps=[
    "$ErrorActionPreference='Stop'; Add-Type -AssemblyName System.Security;",
    '$raw=[Console]::In.ReadToEnd(); $data=[Convert]::FromBase64String($raw);',
    '$entropy=[Text.Encoding]::UTF8.GetBytes("AgentStudio/local/v1");',
    '$result=[Security.Cryptography.ProtectedData]::'+(encrypt?'Protect':'Unprotect')+'($data,$entropy,[Security.Cryptography.DataProtectionScope]::CurrentUser);',
    '[Console]::Out.Write([Convert]::ToBase64String($result))'
  ].join(' ')
  return new Promise((resolve,reject)=>{
    const child=spawn(join(process.env.SystemRoot||'C:\\Windows','System32','WindowsPowerShell','v1.0','powershell.exe'),
      ['-NonInteractive','-NoProfile','-Command',ps],{windowsHide:true,timeout:12000,stdio:['pipe','pipe','ignore']})
    let out=''
    const fail=()=>reject(new Problem('Windows 用户加密服务不可用，请重新输入并选择仅本次运行使用。'))
    child.once('error',fail)
    child.stdout.on('data',x=>{out+=x})
    child.once('close',code=>{
      if(code||!out.trim())return fail()
      resolve(encrypt?out.trim():Buffer.from(out.trim(),'base64').toString('utf8'))
    })
    child.stdin.on('error',fail)
    child.stdin.end(encrypt?Buffer.from(value).toString('base64'):value)
  })
}
export class Keyring {
  temporary=new Map()
  constructor(db){
    this.db=db
    db.exec('CREATE TABLE IF NOT EXISTS credentials (provider TEXT PRIMARY KEY, protected TEXT NOT NULL)')
  }
  status(){
    const rows=this.db.prepare('SELECT provider FROM credentials').all()
    return Object.fromEntries(Object.keys(providers).filter(x=>x!=='codex'&&x!=='antigravity').map(k=>[k,this.temporary.has(k)?'session':rows.some(r=>r.provider===k)?'saved':null]))
  }
  async set(k,key,remember){
    check(['claude','deepseek','gemini'].includes(k),'服务不支持 API Key')
    if(key===null){
      this.db.prepare('DELETE FROM credentials WHERE provider=?').run(k)
      this.temporary.delete(k)
      return
    }
    key=field(key,'API Key',2048)
    check(/^[\x21-\x7e]{8,2048}$/.test(key),'请检查密钥长度、空格或非法字符')
    if(remember){
      const encrypted=await protect(key)
      this.db.prepare('INSERT OR REPLACE INTO credentials VALUES (?,?)').run(k,encrypted)
      this.temporary.delete(k)
    }else{
      this.db.prepare('DELETE FROM credentials WHERE provider=?').run(k)
      this.temporary.set(k,key)
    }
  }
  async get(k){
    if(this.temporary.has(k))return this.temporary.get(k)
    const row=this.db.prepare('SELECT protected FROM credentials WHERE provider=?').get(k)
    check(row,'请在「模型连接」中配置 '+providers[k].name+' 的 API Key。')
    return protect(row.protected,false)
  }
}
export function providerRequest(provider,model,prompt,key) {
  const h={'content-type':'application/json'}
  const messages=[{role:'user',content:prompt}]
  check(/^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,99}$/.test(model),'请设置有效的模型 ID')
  if(provider==='claude')return {
    url:'https://api.anthropic.com/v1/messages',headers:{...h,'x-api-key':key,'anthropic-version':'2023-06-01'},
    body:{model,max_tokens:4096,messages}
  }
  if(provider==='gemini')return {
    url:'https://generativelanguage.googleapis.com/v1beta/models/'+encodeURIComponent(model)+':generateContent',
    headers:{...h,'x-goog-api-key':key},body:{contents:[{role:'user',parts:[{text:prompt}]}],generationConfig:{maxOutputTokens:4096}}
  }
  check(provider==='deepseek','不支持该服务')
  return {url:'https://api.deepseek.com/chat/completions',headers:{...h,authorization:'Bearer '+key},body:{model,messages,max_tokens:4096,stream:false}}
}
export function parseReply(k,r){
  let text,usage,stop
  if(k==='gemini'){
    const c=r.candidates?.[0]
    text=c?.content?.parts?.filter(p=>!p.thought).map(p=>p.text||'').join('\n')
    usage={input:r.usageMetadata?.promptTokenCount,output:r.usageMetadata?.candidatesTokenCount}
    stop=c?.finishReason
  }else if(k==='claude'){
    text=r.content?.filter(p=>p.type==='text').map(p=>p.text).join('\n')
    usage={input:r.usage?.input_tokens,output:r.usage?.output_tokens}
    stop=r.stop_reason
  }else{
    text=r.choices?.[0]?.message?.content
    usage={input:r.usage?.prompt_tokens,output:r.usage?.completion_tokens}
    stop=r.choices?.[0]?.finish_reason
  }
  check(typeof text==='string'&&text.trim(),'模型没有返回文本，请检查模型 ID、输出限制和服务状态。')
  const truncated=['MAX_TOKENS','max_tokens','length','model_context_window_exceeded'].includes(stop)
  return {text:text.trim(),usage,truncated}
}
export async function callCloud({provider,model,prompt,key,signal},http=fetch){
  const {url,headers,body}=providerRequest(provider,model,prompt,key)
  const res=await http(url,{method:'POST',headers,body:JSON.stringify(body),signal,redirect:'error'})
  if(!res.ok){
    const hint=({400:'请求参数或模型 ID 有误',401:'密钥无效',402:'余额不足',403:'权限不足',404:'找不到模型',429:'已达到服务的额度或频率限制',529:'服务繁忙'})[res.status]||'服务暂时不可用'
    await res.body?.cancel()
    throw new Problem(providers[provider].name+' 返回 '+res.status+'，'+hint+'。请检查设置后重试。')
  }
  const reply=parseReply(provider,await res.json())
  if(reply.text.includes(key))reply.text=reply.text.replaceAll(key,'[密钥已隐藏]')
  return reply
}
export function adapter({keyring,cwd,account,antigravity}){
  return async function generate({agent,prompt,signal,reserve,demo,progress=()=>{}}) {
    if(demo){
      progress('demo')
      await delay(2500,null,{signal})
      return {text:demo}
    }
    const {provider,model}=agent
    if(provider==='antigravity'){
      check(antigravity,'反重力 CLI 未连接')
      return antigravity.generate({model,prompt,signal,progress})
    }
    if(provider==='codex'){
      progress('account')
      const current=await inspectAccount(cwd,signal)
      account(current)
      guardAccount(current,reserve)
      progress('launching')
      return execCodex({model,prompt,signal,cwd,progress})
    }
    const key=await keyring.get(provider)
    signal.throwIfAborted()
    progress('generating')
    return callCloud({provider,model,prompt,key,signal})
  }
}

