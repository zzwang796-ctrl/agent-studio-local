type Profile={focus:string,skills:string[],deliver:string,boundary:string}
export const profiles:Record<string,Profile>={
  codex:{focus:'工程实现与排错',skills:['代码','开发','编程','集成','联调','后端','接口','实现','修复','调试','报错','重构','单元测试','脚本','数据库','架构','性能优化','API','Python','TypeScript','SQL','bug'],deliver:'代码改动、测试用例和复现步骤',boundary:'需要实际运行或部署时交给有执行环境的人，不把推断写成实测结果。'},
  antigravity:{focus:'界面设计与前端原型',skills:['界面','页面','网站','原型','交互','前端','视觉','布局','网页','动效','动画','响应式','配色','排版','UI','UX','CSS','HTML'],deliver:'页面原型、样式和交互状态说明',boundary:'本机接入不提供浏览器操作，实际渲染和设备适配需要另行验证。'},
  claude:{focus:'需求分析与长文编辑',skills:['需求','产品','用户故事','策划','文档','方案','规范','写作','长文','文案','润色','编辑','提纲','说明书','PRD','验收标准'],deliver:'需求文档、流程说明和验收标准',boundary:'缺失的业务规则需标为待确认，技术可行性由实现岗位复核。'},
  gemini:{focus:'资料整理与方案对比',skills:['资料','调研报告','归纳','总结','摘要','提取','分类','信息整理','对比','调研','翻译','多语言','会议纪要','对照表'],deliver:'带出处的摘要、对照表和信息缺口',boundary:'仅依据已提供的文本，不能实时检索网页或直接查看原图和视频。'},
  deepseek:{focus:'逻辑推演与质量复核',skills:['逻辑','推理','算法','计算','复核','审核','审查','评审','检查','边界','质量','风险','校验','反例','一致性','测试用例','验收清单','验收要点','测试'],deliver:'问题清单、边界用例和可复核的推导',boundary:'静态分析无法证明程序已通过测试，关键结论要附验证方法。'}
}
export const limits='当前接入仅处理传入的文本和任务文件内容，可交付文本或静态文件。不能直接操作桌面、联网检索、运行命令或部署。'
export const policy='按全局专长分工。先遵循用户明确指定的负责人，再按子任务的主要交付物选择服务，同一服务的成员之间按岗位区分。主管拆解、协调和验收，不自行重定义各服务的专长。跨专业的交付拆为独立任务，注明依赖。只选可用服务，缺少专长时说明替代安排和验证缺口。'
export function catalog(keys:string[]){
  return Object.fromEntries([...new Set(keys)].map(key=>[key,profiles[key]]))
}
export function specialty(provider:string){
  const p=profiles[provider]
  return '全局专长为'+p.focus+'。典型交付包括'+p.deliver+'。'+p.boundary+'按本步要求交付，超出能力范围时说明需要谁接手。'
}

type Candidate={id:string,provider:string,role:string,name:string}
const namedPattern=/(?:@|交给|分配给|指定|安排|请|让|由)\s*(codex|antigravity|反重力|gemini|claude|deepseek)(?![a-z])|(codex|antigravity|gemini|claude|deepseek|反重力)\s*(?:来做|负责|处理|执行|来写)/ig
export function namedProviders(text:string){
  const names=new Set<string>()
  for(const hit of text.matchAll(namedPattern)){
    const value=(hit[1]||hit[2]).toLowerCase()
    names.add(value==='反重力'?'antigravity':value)
  }
  return [...names]
}
function matches(text:string,skill:string){
  return /^[a-z]+$/i.test(skill)
    ?new RegExp('(?<![a-z])'+skill+'(?![a-z])','i').test(text)
    :text.includes(skill)
}
// Prefer the requested deliverable over incidental nouns in the task description.
const priorities:Record<string,RegExp>={
  codex:/单元测试|修复.{0,6}(?:故障|报错|错误|bug)|后端接口|数据库迁移|集成测试|整合.{0,5}(网页|页面|模块|代码)|接口联调|编写代码|调试|重构/i,
  antigravity:/视觉设计|前端页面|(?:开发|设计).{0,5}(?:页面|界面|网站)|交互设计|动效|动画|配色|布局|界面原型|页面原型|UI设计/i,
  claude:/验收标准|技术文档|需求文档|接口文档|需求分析|需求规格|产品规划|产品流程|文案|润色|协作规范|撰写/,
  gemini:/会议纪要|整理资料|资料整理|信息提取|对照表|翻译|归纳|对比分析|资料汇总/,
  deepseek:/测试用例|边界测试|审查|评审|复核|风险评估|验收清单|验收要点/
}
export function suggest<T extends Candidate>(text:string,members:T[]){
  const named=namedProviders(text)
  if(/不要|不让|别让|不交给|不使用|不要用|排除|禁止/.test(text)&&named.length)return null
  if(named.length&&!members.some(m=>named.includes(m.provider)))return null
  const explicit=members.filter(m=>named.includes(m.provider)||text.includes('@'+m.name+' '))
  if(explicit.length===1)return {member:explicit[0],reason:'指定负责人'}
  if(named.length>1)return null
  const group=explicit.length?explicit:members
  const requested=Object.values(profiles).flatMap(p=>p.skills).filter(s=>matches(text,s))
  const review=/^(?:请|帮我)?(?:审查|评审|复核|审核|检查)/.test(text.trim())
  const ranked=group.map(member=>{
    const key=member.provider
    const matched=profiles[key].skills.filter(s=>requested.includes(s))
    const primary=priorities[key].exec(text)?.[0]
    const role=requested.filter(s=>matches(member.role,s))
    const signals=[...new Set([...(primary?[primary]:[]),...matched,...role])]
    const priority=review&&key==='deepseek'?2:primary?1:0
    const score=priority*(requested.length+1)+matched.length
    return {member,score,role:role.length,reason:signals.slice(0,3).join('、')}
  }).sort((a,b)=>b.score-a.score||b.role-a.role)
  const best=ranked[0]
  if(!best||(!best.score&&!best.role))return null
  const tied=ranked.filter(x=>x.score===best.score)
  if(tied.some(x=>x.member.provider!==best.member.provider)||tied[1]?.role===best.role)return null
  return {member:best.member,reason:best.reason}
}

export function specialist(text:string,allowed:string[]){
  const candidates=allowed.map(provider=>({id:provider,provider,name:provider,role:''}))
  return suggest(text,candidates)?.member.provider
}

type ConnectionState={
  account?:{ready:boolean,windows?:{minutes:number,remaining:number}[]}|null
  reserve?:number
  antigravity?:{installed:boolean,ready?:boolean,blocked?:boolean,remaining?:number}
}
export function available(provider:string,state:ConnectionState,hasKey:boolean){
  if(provider==='codex'){
    const account=state.account
    const window=account?.windows?.find(w=>w.minutes===300)
    return !!account?.ready&&!account.windows?.some(w=>w.remaining<=0)&&(window?window.remaining>(state.reserve||0):!state.reserve)
  }
  if(provider==='antigravity'){
    const g=state.antigravity
    return !!g?.installed&&g.ready===true&&!g.blocked&&g.remaining!==0
  }
  return hasKey
}
