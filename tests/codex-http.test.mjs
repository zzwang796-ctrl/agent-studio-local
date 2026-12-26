import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync,existsSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {spawn} from 'node:child_process'
import {createServer} from 'node:http'
import {execCodex} from '../codex.mjs'

// Test the installed CLI's choice of transport against loopback with no access to user credentials.
const cli=process.env.STUDIO_TEST_CLI
for(const model of ['','gpt-6.2-sol'])test('本机 Codex 使用 HTTP 且请求体采用'+(model?'指定模型':'默认模型'),{skip:!cli||!existsSync(cli)},async ctx=>{
  const dir=mkdtempSync(join(tmpdir(),'as-codex-'))
  const http=[],ws=[],requested=[]
  const server=createServer((req,res)=>{
    const path=req.url.split('?')[0]
    if(!path.endsWith('/responses')){req.resume();res.writeHead(404);res.end();return}
    http.push(req.method)
    let body=''
    req.setEncoding('utf8')
    req.on('data',c=>{body+=c})
    req.on('end',()=>{requested.push(JSON.parse(body).model);respond(res)})
  })
  function respond(res){
    const item={id:'msg_ok',type:'message',role:'assistant',status:'completed',content:[{type:'output_text',text:'OK'}]}
    const events=[
      {type:'response.created',response:{id:'resp_ok',status:'in_progress',output:[]}},
      {type:'response.output_item.added',output_index:0,item:{...item,content:[]}},
      {type:'response.output_text.delta',item_id:'msg_ok',output_index:0,content_index:0,delta:'OK'},
      {type:'response.output_item.done',output_index:0,item},
      {type:'response.completed',response:{id:'resp_ok',status:'completed',output:[item],usage:{input_tokens:5,output_tokens:1,total_tokens:6}}}
    ]
    res.writeHead(200,{'Content-Type':'text/event-stream'})
    res.end(events.map(e=>'event: '+e.type+'\ndata: '+JSON.stringify(e)+'\n\n').join(''))
  }
  server.on('upgrade',(req,socket)=>{ws.push('upgrade');socket.end('HTTP/1.1 426 Upgrade Required\r\nConnection: close\r\nContent-Length: 0\r\n\r\n')})
  await new Promise(ok=>server.listen(0,'127.0.0.1',ok))
  let stopped=Promise.resolve()
  ctx.after(async()=>{server.close();await stopped;rmSync(dir,{force:true,recursive:true,maxRetries:3})})
  const url='http://127.0.0.1:'+server.address().port+'/v1'
  const events=[],startTime=Date.now()
  const start=args=>{
    assert.equal(args.includes('--model'),!!model)
    const env={CODEX_HOME:dir,HOME:dir,USERPROFILE:dir,OPENAI_BASE_URL:url,CODEX_API_KEY:'offline-test-only',OPENAI_API_KEY:'offline-test-only',NO_PROXY:'127.0.0.1'}
    for(const key of ['SystemRoot','WINDIR','ComSpec','TEMP','TMP','PATH','PATHEXT','SystemDrive'])env[key]=process.env[key]
    const provider=args.find(x=>x.startsWith('model_provider='))?.split('=')[1].replaceAll('"','')||'openai'
    assert.match(provider,/^[a-z_]+$/)
    const base=provider==='openai'?'openai_base_url':'model_providers.'+provider+'.base_url'
    const input=[...args.slice(0,-1),'-c','forced_login_method="api"','-c',base+'="'+url+'"','-']
    const child=spawn(cli,input,{cwd:dir,env,windowsHide:true})
    stopped=new Promise(resolve=>child.once('close',resolve))
    child.stderr.resume()
    return child
  }
  let error
  const response=await execCodex({model,signal:AbortSignal.timeout(13000),prompt:'Reply OK.',cwd:dir,progress:p=>events.push([p,Date.now()-startTime])},start).catch(e=>{error=e.message})
  if(error)ctx.diagnostic(JSON.stringify({events,error,http,ws}))
  assert.deepEqual(ws,[])
  assert.deepEqual(http,['POST'])
  assert.equal(response?.text,'OK')
  assert.ok(requested[0])
  if(model)assert.deepEqual(requested,[model])
})

