import React,{useState} from 'react'
import {Check,FilePlus2,Paperclip,Trash2,X} from 'lucide-react'
import {Form} from './forms'
import {chips,useApp,Icon,Select,messageOf,type DialogState,type Chapter} from './core'
import {chapterRows} from './chapters'
import {appendFiles,type Attachment} from './attachments'
export type {Attachment} from './attachments'

type Props={d:DialogState,close:()=>void}
export function ChapterEdit({d,close}:Props){
  const {p,act,report,centerChapter}=useApp()
  const c=p.chapters.find(c=>c.id===d.id)
  const [title,setTitle]=useState(c?.title||'')
  const [color,setColor]=useState<Chapter['color']>(c?.color||Object.keys(chips)[p.chapters.length%6] as Chapter['color'])
  const [pos,setPos]=useState(c?p.chapters.indexOf(c):p.chapters.length)
  const [remove,setRemove]=useState(false)
  const [text,setText]=useState('')
  const reviewer=p.members.find(m=>m.id===(p.company?.lead||'reviewer'))||p.members[3]||p.members[0]
  const [owner,setOwner]=useState((p.members[1]||p.members[0]).id)
  const [review,setReview]=useState(!!(p.company||p.subscription||p.demo))
  const titles=text.split(/\r?\n/).map(x=>x.trim().replace(/^(?:[-*•]|\d+[.、)])\s+/,'').trim()).filter(Boolean)
  const steps=[{agent:owner}]
  if(review&&owner!==reviewer.id)steps.push({agent:reviewer.id})
  const count=c?chapterRows(p,c.id).length:0
  const submit=async()=>{
    const res=await act({type:remove?'deleteChapter':'chapter',title,color,position:pos,chapterId:c?.id,titles,steps})
    if(res.chapterId)centerChapter(res.chapterId)
    close();report(remove?'空章节已移除':res.added?'已保存章节，新增 '+res.added+' 个待开始的子任务':c?'已更新章节':'已添加新便签')
  }
  return <Form submit={submit} cancel={close} ok={remove?'确认删除':c?'保存修改':'添加章节'} disabled={!remove&&(!title.trim()||titles.length>30)}>
    {remove?<div className="hint">将删除空章节「{c?.title}」。本章中已归档的任务会保留在其他章节。</div>:<>
      <div data-paper={color} className="paper-sample"><small>第 {String(pos+1).padStart(2,'0')} 章</small><b>{title||'章节标题'}</b></div>
      <label>章节标题<input data-focus required placeholder="例如，第一幕 · 旅程的开始" maxLength={32} value={title} onChange={e=>setTitle(e.target.value)}/></label>
      <div className="swatches line">便签颜色{(Object.keys(chips) as Chapter['color'][]).map(k=>
        <button key={k} data-paper={k} type="button" title={chips[k]} aria-label={chips[k]} aria-pressed={color===k} onClick={()=>setColor(k)}>{color===k&&<Check size={15}/>}</button>)}</div>
      <label>章节位置<Select value={pos} onChange={e=>setPos(+e.target.value)}>{Array.from({length:p.chapters.length+Number(!c)},(_,i)=><option value={i} key={i}>第 {i+1} 章</option>)}</Select></label>
      <label>批量添加子任务（可选）<textarea value={text} rows={3} onChange={e=>setText(e.target.value)} maxLength={4000} placeholder={'每行一个任务，最多 30 项。例如\n整理本章提纲\n写开头的第一段'}/></label>
      {titles.length>0&&<div className="batch-tasks">
        <div className="line"><span>分配给</span><Select aria-label="批量分配给" value={owner} onChange={e=>setOwner(e.target.value)}>{p.members.map(m=><option key={m.id} value={m.id}>{m.name}</option>)}</Select>
          {p.company?<small>由主管审核</small>:owner!==reviewer.id&&<label className="line"><input type="checkbox" checked={review} onChange={e=>setReview(e.target.checked)}/>交给{reviewer.name}复核</label>}
        </div>
        <small className={titles.length>30?'danger':''}>{titles.length>30?'最多添加 30 项':'新建 '+titles.length+' 个文件任务，可逐个编辑，确认前不会运行。'}</small>
      </div>}
      {c&&p.chapters.length>1&&(count?<small>要删除本章，请先移走其中的 {count} 个子任务。</small>:<button type="button" className="plain danger" onClick={()=>setRemove(true)}><Trash2 size={15}/>删除空章节</button>)}
    </>}
  </Form>
}
export function ChapterPicker({value,set}:{value:string,set:(id:string)=>void}){
  const {p}=useApp()
  return <label className="chapter-label">所属章节<Select aria-label="所属章节" value={value} onChange={e=>set(e.target.value)}>
    {p.chapters.map((c,i)=><option value={c.id} key={c.id}>{String(i+1).padStart(2,'0')} · {c.title}</option>)}
  </Select></label>
}
export function MoveItem({d,close}:Props){
  const {p,act,report,centerChapter}=useApp()
  const t=p.tasks.find(t=>t.id===d.id)!
  const [cid,setCid]=useState(t.chapterId||p.chapters[0].id)
  const rows=chapterRows(p,cid)
  const [before,setBefore]=useState(rows[rows.indexOf(t)+1]?.id||'')
  return <Form submit={async()=>{
    await act({type:'moveTask',taskId:t.id,chapterId:cid,beforeId:before})
    close();centerChapter(cid);report('已移动任务，进度与文件一并保留')
  }} cancel={close} ok="确认移动">
    <b>{t.title}</b>
    <ChapterPicker value={cid} set={id=>{setCid(id);setBefore('')}}/>
    <label>子任务位置<Select value={before} onChange={e=>setBefore(e.target.value)}>
      {rows.filter(v=>v.id!==t.id).map(v=><option key={v.id} value={v.id}>在「{v.title}」之前</option>)}
      <option value="">章节末尾</option>
    </Select></label>
  </Form>
}
export function StarterFiles({files,sourceId,setFiles,setSource,standalone=false}:{standalone?:boolean,files:Attachment[],sourceId:string,setFiles:(a:Attachment[])=>void,setSource:(s:string)=>void}){
  const {p,report}=useApp()
  const [busy,setBusy]=useState(false)
  const [drag,setDrag]=useState(false)
  const tasks=standalone?[]:p.tasks.filter(t=>t.head&&!t.archived)
  const read=async(selected:File[])=>{
    if(!selected.length||busy)return
    setBusy(true);report('')
    try{
      setFiles(await appendFiles(files,selected))
    }catch(e){report(e instanceof TypeError?'请使用 UTF-8 编码的纯文本文件':messageOf(e))}
    finally{setBusy(false)}
  }
  return <div className={'starter'+(drag?' hover-drop':'')}
    onDragOver={e=>{if(e.dataTransfer.types.includes('Files')){e.preventDefault();e.dataTransfer.dropEffect='copy';setDrag(true)}}}
    onDragLeave={e=>{if(!e.currentTarget.contains(e.relatedTarget as Node|null))setDrag(false)}}
    onDrop={e=>{e.preventDefault();setDrag(false);void read(Array.from(e.dataTransfer.files))}}>
    <div className="line">
      <label className="chip-btn file-trigger"><Paperclip size={14}/>{busy?'正在读取':'添加文件'}<input disabled={busy} multiple type="file" aria-label="添加起始文件" onChange={e=>{void read(Array.from(e.target.files||[]));e.target.value=''}}/></label>
      {tasks.length>0&&<Select aria-label="沿用其他子任务的文件" value={sourceId} onChange={e=>setSource(e.target.value)}>
        <option value="">不沿用其他任务</option>
        {tasks.map(t=><option key={t.id} value={t.id}>沿用 {t.code} · {t.title} v{t.versions}</option>)}
      </Select>}
    </div>
    {files.map((f,i)=><div className="line file-name" key={i}><FilePlus2 size={14}/><input required aria-label={'起始文件 '+(i+1)+' 相对路径'} value={f.path} maxLength={124} onChange={e=>setFiles(files.map((v,j)=>j===i?{...v,path:e.target.value}:v))}/><small>{f.content.length} 字符</small><Icon title={'移除 '+f.path} onClick={()=>setFiles(files.filter((_,j)=>i!==j))}><X/></Icon></div>)}
    {files.length>0&&<small>可在上方修改相对路径，例如 styles/main.css。原文件保持不变。</small>}
    <small>{drag?'松开即可添加文件。': standalone?'可拖入 UTF-8 网页、代码或文稿。组队时主管会收到文件，执行时发给相应成员。请勿上传密钥。':'可从空白开始，或把 HTML、CSS、代码和文稿拖到这里。运行时，成员会收到本任务的文件。请勿上传密钥。'}</small>
  </div>
}

