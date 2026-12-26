type Person={id:string,name:string,provider:string}
type Audience={prefix:string,ids:string[],error?:string}
const everyone=new Set(['全体','全体成员','全部','全员','所有成员','所有人','所有agent','all','everyone','全部agent','全体agent'])
const boundary=/^[\s，,、:：。;；!！?？@＠]/
const separators=/^[\s，,、:：。;；!！?？]+/

// Only leading mentions affect routing. Prefer a full display name to a service alias.
export function mentions(members:Person[],text:string):Audience{
  let rest=text.trimStart(),error=''
  const ids=new Set<string>()
  while(/^[@＠]/.test(rest)){
    rest=rest.slice(1)
    const lower=rest.slice(0,24).toLowerCase()
    const named=members.filter(m=>lower.startsWith(m.name.toLowerCase())&&
      (rest.length===m.name.length||boundary.test(rest.slice(m.name.length)))).sort((a,b)=>b.name.length-a.name.length)[0]
    const raw=named?.name||rest.match(/^[^\s，,、:：。;；!！?？@＠]+/)?.[0]||''
    const key=raw.toLowerCase()
    const matches=members.filter(m=>m.provider===(key==='反重力'?'antigravity':key))
    if(everyone.has(key))ids.add('all')
    else if(named)ids.add(named.id)
    else if(matches.length===1)ids.add(matches[0].id)
    else if(!error)error=!raw?'请填写成员名称':matches.length?'同一服务有多位成员，请指定姓名':'未找到成员「'+raw+'」'
    rest=rest.slice(raw.length).replace(separators,'')
  }
  if(ids.size>1&&ids.has('all'))error='请在全体和指定成员中选择一种'
  return {prefix:ids.size||error?text.slice(0,text.length-rest.length):'',ids:[...ids],...(error?{error}:{})}
}
