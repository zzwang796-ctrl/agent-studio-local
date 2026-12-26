import {demoOutput,findMember} from './domain.mjs'

// Offline examples only. Every version is attached to the corresponding demo handoff.
const escape=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
const html=(title,mode)=>[
  '<!doctype html>',
  '<html lang="zh-CN">',
  '<head>',
  '  <meta charset="utf-8">',
  '  <meta name="viewport" content="width=device-width, initial-scale=1">',
  '  <title>Orbit · '+escape(title)+'</title>',
  '  <link rel="stylesheet" href="styles/orbit.css">',
  '</head>',
  '<body>',
  '  <header><span><i></i> Orbit</span><nav>产品　 解决方案　 价格　 帮助</nav><strong>☰</strong></header>',
  '  <main>',
  '    <section>',
  '      <small>✳　ORBIT WORKSPACE</small>',
  '      <h1>一个工作台，<br>连接整个团队。</h1>',
  '      <p>把想法、讨论和每一次交付，放在同一个地方。</p>',
  mode==='form'?'      <label>工作邮箱<input type="email" required placeholder="name@company.com"></label>':'',
  mode==='form'?'      <em>请输入有效的工作邮箱</em>':'',
  '      <button>'+ (mode==='form'?'创建工作区':'开始使用') +'　 ↗</button>',
  '    </section>',
  '    <aside aria-hidden="true"><div><b>✳</b></div></aside>',
  '  </main>',
  '</body>',
  '</html>'
].filter(Boolean).join('\n')
const style=n=>[
  '* { box-sizing: border-box; }',
  'body { margin: 0; background: '+(n>1?'#f3f0fd':'#f3f3f6')+'; color: #191b30; font: 15px Arial, "Microsoft YaHei", sans-serif; }',
  'header, main { display: flex; align-items: center; justify-content: space-between; padding: 0 7%; }',
  'header { height: 76px; border-bottom: 1px solid #2420441a; }',
  'header span { font-weight: 800; font-size: 23px; letter-spacing: -1px; }',
  'i { display: inline-block; width: 21px; height: 21px; background: #5d50d2; border-radius: 50%; vertical-align: -2px; }',
  'nav { font-size: 13px; } strong { display: none; }',
  'main { min-height: 72vh; padding-block: 48px; gap: 28px; }',
  'section { flex: 1; z-index: 1; }',
  'small { font-size: 12px; letter-spacing: 2px; font-weight: bold; color: #5d50d2; }',
  'h1 { font-size: clamp(29px,4.8vw,74px); letter-spacing: -.055em; line-height: 1.17; margin: 20px 0; }',
  'p { color: #625f74; line-height: 1.8; margin: 0 0 30px; }',
  'button { padding: 15px 26px; border: 0; background: '+(n>1?'#5856d6':'#353548')+'; color: white; font: inherit; font-weight: bold; border-radius: '+(n>1?'30px':'6px')+'; }',
  'input { display: block; width: 100%; max-width: 380px; margin-top: 6px; padding: 14px; border-radius: 10px; border: 1px solid #c4615f; }',
  'em { display: block; font-size: 13px; color: #a32c45; font-style: normal; margin: 8px 0 20px; }',
  'aside { width: 36vw; aspect-ratio: 1; display: grid; place-items: center; }',
  'aside div { position: relative; width: 74%; aspect-ratio: 1; border-radius: 50%; display: grid; place-items: center; background: '+(n>1?'radial-gradient(circle at 28% 24%,#faf8ff 1%,#b4a8ff 20%,#7965e8 50%,#4236ad 73%,#242261 96%)':'#cbcad9')+'; }',
  'b { color: white; font-size: 10vw; }',
  ...(n>1?[
    'aside div::before, aside div::after { content: ""; position: absolute; inset: 34% -19%; border: 2px solid #201947; border-radius: 50%; transform: rotate(-32deg); }',
    'aside div::after { border-color: #fff; inset: 27% -14%; transform: rotate(24deg); }',
    '@media (max-width: 768px) {',
    '  main { flex-direction: column; align-items: stretch; padding-block: 36px; }',
    '  aside { width: 60vw; margin: auto; }',
    '  nav { display: none; } strong { display: block; }',
    '  h1 { font-size: clamp(34px,8vw,54px); }',
    '  button { width: 100%; }',
    '}'
  ]:[]),
  ...(n>2?['@media (max-width: 390px) { main { padding-top: 24px; } h1 { font-size: 32px; } }','button:focus-visible { outline: 3px solid #2b208c; outline-offset: 4px; }']:[])
].join('\n')
function sampleFiles(t,n){
  const mode=t.code==='ORB-16'?'form':'hero'
  if(t.code==='ORB-14')return [{path:'analytics/events.json',content:JSON.stringify({events:['page_view','signup_start','signup_done'],oncePerView:true},null,2)}]
  if(t.code==='ORB-12')return [{path:'design/tokens.json',content:JSON.stringify({primary:'#5856D6',fontSizes:[48,16,13],leading:1.5},null,2)}]
  if(t.code==='ORB-13')return [{path:'docs/导航结构.md',content:'# Orbit 站点导航\n\n- 产品\n- 解决方案\n- 价格\n- 帮助\n'+(n>1?'\n## 移动端\n\n宽度在 768px 以内时，将导航折叠至右上角的菜单按钮。':'')}]
  return [{path:'index.html',content:html(t.title,mode)},{path:'styles/orbit.css',content:style(mode==='form'?2:n)}]
}

export function seedPreviews(p,book){
  if(!p.demo||p.previewSeeded)return
  for(const t of p.tasks){
    if(!/^ORB-1[2-8]$/.test(t.code))continue
    t.fileMode=true
    for(const m of p.messages.filter(m=>m.taskId===t.id&&m.example&&['handoff','result'].includes(m.kind))){
      if(m.from==='deepseek')continue
      const files=sampleFiles(t,(m.step??0)+1)
      book.record(p,t,m,Object.fromEntries(files.map(f=>[f.path,f.content])))
    }
  }
  p.previewSeeded=true
}
export function demoResponse(p,t){
  if(t.depends)return sampleCompanyOutput(p,t)
  const text=demoOutput(p,t)
  const step=t.steps[t.index]
  if(step.plan&&p.company)return JSON.stringify({summary:'使用现有公司成员完成演练。',steps:p.members.slice(0,3).map(m=>({agent:m.id,note:m.role}))})
  if(!t.fileMode||step.plan)return text
  const reviewer=findMember(p,step.agent).provider==='deepseek'
  const files=reviewer?[]:sampleFiles(t,Math.max(1,(t.versions||0)+1))
  return JSON.stringify({text:reviewer?'已复核本次演示稿。建议检查窄屏换行、键盘焦点与按钮间距。本步只提交评审意见，没有运行浏览器测试。':text,files})
}


export function sampleReply(text,recent,agent){
  const topic=text.replace(/\s+/g,' ').slice(0,90)
  const last=recent.findLast(x=>x.from==='me')?.text.slice(0,44)
  return '「'+topic+'」'+(last?'\n\n上次你提到「'+last+'」。':'')+
    '\n\n这是本机演练。你可以继续补充目标、受众和交付格式，再选择「指派任务」，由 '+agent.name+' 演示如何组队。普通消息不会创建公司。'
}
export function samplePlan({goal,agent}){
  const web=/网页|网站|官网|页面|首页|开发|网站|前端|html|app|web/i.test(goal)
  const small=/单人|独立完成|一个人|不用组队|翻译|取名|改标题|一句话/.test(goal)
  const title=goal.replace(/^(请|帮我|制作|创建|做一个|做一份|做个|\s)+/g,'').replace(/\s+/g,' ').slice(0,18)||'新项目'
  const person=(key,name,role,provider,instructions)=>({key,name,role,provider:provider===agent.provider?'deepseek':provider,instructions})
  const task=(key,title,owner,brief,depends=[])=>({key,title,owner,brief,depends})
  const people=small?[]:web?[
    person('design','视觉设计','交互与布局','gemini','明确视觉层级、布局和交互状态。'),
    person('copy','文案','信息架构','claude','梳理页面重点与核心文案。'),
    person('dev','前端','网页实现','codex','整合布局与文案，交付静态网页。')
  ]:[
    person('outline','策划','结构与提纲','claude','按需求拆分内容，列出大纲。'),
    person('editor','编辑','撰写与整理','codex','检查信息完整性，整理成可读的文稿。')
  ]
  const chapters=small?[{title:'独立交付',tasks:[task('only',title,'lead','按原始需求整理一份简洁的文字交付。')]}]:web?[
    {title:'页面规划',tasks:[task('layout','绘制页面布局','design','规划导航、主内容与移动端布局。'),task('text','梳理首屏文案','copy','给出标题和关键操作文案。')]},
    {title:'网页实现',tasks:[task('site','整合静态网页','dev','根据两份上游交付，生成可直接预览的 HTML 与 CSS。',['layout','text'])]}
  ]:[
    {title:'内容准备',tasks:[task('outline','拟定提纲','outline','明确目标、受众和重点。'),task('check','整理验收要点','editor','列出需核对的信息和文字规范。')]},
    {title:'编辑交付',tasks:[task('final','汇编文稿','editor','结合提纲与验收要点整理 Markdown 文稿。',['outline','check'])]}
  ]
  return JSON.stringify({name:title,summary:small?'主管独立处理并检查成果。':'先并行准备两份材料，主管审核后再合并交付。每一步都保留原文和文件版本。',people,chapters})
}
export function sampleCompanyOutput(p,t){
  if(t.steps[t.index].review){
    if(!t.reworks&&/退回一次|演示返工/.test(p.company.goal)&&t.code.endsWith('-01'))return JSON.stringify({verdict:'changes',text:'请补上验收条件并注明本次修改范围。'})
    return JSON.stringify({verdict:'approve',text:'「'+t.title+'」的演练交付已收到。请在预览里核对内容，最后由你验收。'})
  }
  const goal=p.company.goal.slice(0,1200)
  const isPage=t.title==='整合静态网页'
  const text='这是「'+t.title+'」的本机演练样稿。'+(t.depends.length?'已收到 '+t.depends.length+' 份上游交付。':'')+(t.reworks?'已按主管要求补充验收条件。':'')
  const files=isPage?[{path:'index.html',content:html(p.name,'hero').replaceAll('Orbit',escape(p.name)).replace('一个工作台，<br>连接整个团队。',escape(p.name)).replace('ORBIT WORKSPACE','LOCAL DEMO')},{path:'styles/orbit.css',content:style(3)}]:
    [{path:'交付/'+t.code+'.md',content:['# '+t.title,'> 本机演练文件，未调用模型。',goal,'## 本步要求',t.brief,
      t.depends.length?'## 参考交付\n'+t.depends.map(k=>'- '+p.tasks.find(d=>d.id===k).title).join('\n'):'',
      t.reworks?'## 验收条件\n- 对照目标核对内容\n- 检查展示与导出\n\n本次补充了验收条件。':''].filter(Boolean).join('\n\n')}]
  return JSON.stringify({text,files})
}

