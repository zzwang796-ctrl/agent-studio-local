export type Attachment={path:string,content:string}
export async function appendFiles(previous:Attachment[],selected:File[]):Promise<Attachment[]>{
  if(previous.length+selected.length>12||selected.some(f=>f.size>96000))throw Error('请选择最多 12 个小型文本文件')
  const next=previous.slice()
  for(const f of selected){
    const content=new TextDecoder('utf-8',{fatal:true}).decode(await f.arrayBuffer())
    if(content.includes('\0')||content.length>24000)throw Error('每个文件限 24000 字符以内的 UTF-8 文本')
    if(next.some(item=>item.path.toLowerCase()===f.name.toLowerCase()))throw Error('存在同名文件，请先移除旧文件')
    next.push({path:f.name,content})
  }
  if(next.reduce((n,f)=>n+f.content.length,0)>48000)throw Error('所有文件合计不能超过 48000 字符')
  return next
}

