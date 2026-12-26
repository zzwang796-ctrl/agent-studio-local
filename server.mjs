import {createAntigravity} from './antigravity.mjs'
import { createServer } from 'node:http'
import { randomBytes } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { readFileSync,mkdirSync,existsSync } from 'node:fs'
import { join,resolve } from 'node:path'
import { Studio } from './studio.mjs'
import { Keyring,adapter } from './providers.mjs'
import { check,Problem,field } from './domain.mjs'
import { inspectAccount,listCodexModels,listThreads,readThread } from './codex.mjs'

const base=fileURLToPath(new URL('.',import.meta.url))
const defaults=join(base,'local')
export async function listen({port=3217,dir=defaults,allowShutdown=true,loadCodexModels=listCodexModels}={}){
  const index=readFileSync(join(base,'dist','index.html'),'utf8')
  const token=randomBytes(24).toString('hex')
  const peers=new Set()
  const available=new Set()
  let studio,ring,gravity,gravityCheck,host,interval,closing=false,revision=1,accountRequest,modelRequest
  const cwd=join(dir,'codex-work')
  const ui={'/app.js':'text/javascript','/app.css':'text/css','/icon.svg':'image/svg+xml'}
  function notify(){revision++;for(const res of peers)res.write('data: '+revision+'\n\n')}
  function account(info){studio.account=info;notify()}
  const refresh=()=>{
    if(!accountRequest)accountRequest=inspectAccount(cwd).then(account).catch(e=>account({ready:false,windows:[],at:Date.now(),reason:e instanceof Problem?e.message:'无法读取本地登录。'})).finally(()=>{accountRequest=null})
    return accountRequest
  }
  function snapshot(){return {...studio.snapshot(),keys:ring.status(),antigravity:studio.antigravity,revision}}
  function close(){
    if(closing)return
    closing=true;clearInterval(interval)
    for(const r of peers)r.end()
    server.close()
    studio?.close()
  }
  const server=createServer(async(req,res)=>{
    function send(status,data,mime='application/json'){
      res.writeHead(status,{'Content-Type':mime+'; charset=utf-8'})
      res.end(mime==='application/json'?JSON.stringify(data):data)
    }
    res.setHeader('Cache-Control','no-store')
    res.setHeader('X-Content-Type-Options','nosniff')
    res.setHeader('X-Frame-Options','DENY')
    res.setHeader('Referrer-Policy','no-referrer')
    res.setHeader('Cross-Origin-Resource-Policy','same-origin')
    res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-src 'self'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'; form-action 'none'")
    try{
      check(req.headers.host===host,'只允许从本机地址打开',403)
      check(!req.headers.origin||req.headers.origin==='http://'+host,'来源不匹配',403)
      check(!req.headers['sec-fetch-site']||['same-origin','none'].includes(req.headers['sec-fetch-site'])||req.method==='GET'&&req.url==='/','请从工作台内访问',403)
      const url=req.url
      if(req.method==='GET'&&url==='/health')return send(200,{status:'ok',app:'AgentStudio'})
      if(req.method==='GET'&&(url==='/'||url==='/index.html'))return send(200,index.replace('__SESSION__',token),'text/html')
      if(req.method==='GET'&&Object.hasOwn(ui,url))return send(200,readFileSync(join(base,'dist',url.slice(1))),ui[url])
      if(req.method==='GET'&&url==='/events'){
        res.writeHead(200,{'Content-Type':'text/event-stream','Connection':'keep-alive'})
        res.write('retry: 2000\ndata: '+revision+'\n\n')
        peers.add(res)
        res.once('close',()=>peers.delete(res))
        return
      }
      check(req.headers['x-studio-session']===token,'会话已刷新，请重新加载页面。',403)
      if(req.method==='GET'&&url==='/state')return send(200,snapshot())
      check(req.method==='POST'&&url==='/action','找不到此操作',404)
      check(req.headers['content-type']?.split(';')[0]==='application/json','需要 JSON 请求',415)
      const body=[]
      let size=0
      for await(const c of req){
        size+=c.length;check(size<=350000,'请求太长',413)
        body.push(c)
      }
      let b
      try{b=JSON.parse(Buffer.concat(body).toString())}catch{throw new Problem('请求内容无效')}
      check(typeof b?.type==='string','缺少操作名')
      if(b.revision!==undefined&&['preview','run','dispatchPreview','dispatch'].includes(b.type))
        check(b.revision===revision,'工作台已更新，本次未运行。请查看最新步骤后再试。',409)
      let out={}
      switch(b.type){
        case 'thread':return send(200,studio.inbox.thread(b))
        case 'proposal':return send(200,studio.inbox.view(b.draftId))
        case 'dispatchPreview':return send(200,studio.dispatch.preview(b))
        case 'gravityConnection':
          gravityCheck??=gravity.refresh().finally(()=>{gravityCheck=null})
          await gravityCheck
          break
        case 'connection': await refresh();break
        case 'codexModels':
          modelRequest??=loadCodexModels(cwd).finally(()=>{modelRequest=null})
          return send(200,{models:await modelRequest})
        case 'threads':{
          const list=await listThreads(cwd,field(b.search,'查询',128,true))
          for(const item of list)available.add(item.id)
          return send(200,{list})
        }
        case 'turns':{
          check(available.has(b.id),'请先选择本机可见的 Codex 会话。',403)
          return send(200,{turns:await readThread(cwd,b.id)})
        }
        case 'key':
          check(!studio.busy,'请先等任务结束再变更密钥')
          await ring.set(b.provider,b.key,b.remember===true)
          notify();break
        case 'revision':return send(200,studio.book.inspect(studio.project(b.projectId),b.id))
        case 'export':return send(200,studio.book.export(studio.project(b.projectId),b.id,join(dir,'exports')))
        case 'preview':return send(200,studio.preview(b))
        case 'run':out=studio.run(b);break
        case 'shutdown':
          check(allowShutdown&&!studio.busy,'请先暂停运行中的任务')
          send(200,{closed:true});setTimeout(close,30);return
        default:out=studio.change(b)
      }
      send(200,{...out,state:snapshot()})
    }catch(e){
      if(!res.headersSent)send(e instanceof Problem?e.status:500,{error:e instanceof Problem?e.message:'操作失败，请检查本地服务和磁盘空间。'})
    }
  })
  server.requestTimeout=30000
  await new Promise((ok,err)=>{
    server.once('error',err)
    server.listen(port,'127.0.0.1',()=>{server.removeListener('error',err);ok()})
  })
  host='127.0.0.1:'+server.address().port
  try{
    mkdirSync(dir,{recursive:true})
    studio=new Studio(join(dir,'studio.sqlite'))
    ring=new Keyring(studio.db)
    studio.alert=notify
    studio.hasKey=k=>!!ring.status()[k]
    gravity=createAntigravity({update:info=>{studio.antigravity=info;notify()}})
    studio.antigravity=gravity.initial
    studio.generate=adapter({keyring:ring,cwd,account,antigravity:gravity})
    interval=setInterval(()=>{for(const peer of peers)peer.write(': alive\n\n')},20000)
    interval.unref()
  }catch(e){server.close();throw e}
  return {url:'http://'+host,server,close,studio}
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  try{
    const app=await listen()
    console.log('Agent Studio  '+app.url+'   |   Ctrl+C to stop')
    for(const sig of ['SIGINT','SIGTERM'])process.once(sig,()=>app.close())
  }catch(err){
    console.error(err.code==='EADDRINUSE'?'Port 3217 is already in use.':'Unable to open Agent Studio. '+(err.code||'Check installation.'))
    process.exitCode=1
  }
}

