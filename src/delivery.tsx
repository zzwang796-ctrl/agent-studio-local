import React,{useState,useLayoutEffect,useEffect,useRef,useMemo} from 'react'
import {ArrowLeft,ArrowRight,ArrowUpRight,Bell,Check,CheckCheck,ChevronDown,ChevronLeft,ChevronRight,ChevronUp,CircleAlert,CodeXml,Copy,Download,Eye,FileCode2,FileDiff,FileText,Files,FolderOpen,GitCompareArrows,History,Maximize2,MessageSquare,Monitor,PanelLeft,Plus,RotateCcw,Search,Smartphone,Tablet,X} from 'lucide-react'
import {useApp,useWidth,delivered,filesTotal,member,name,date,time,Avatar,CopyBtn,BusyButton,Markdown,Select,Icon,request,messageOf,Empty,type DialogState,type Msg,type Change,type Task,type Project} from './core'
import {PageFrames} from './comparison'
import {Segments,allowMotion} from './motion'
import {pagePath,staticPage,type Files as FileMap} from './staticPreview'

type Row={kind:'add'|'del'|'same',old?:number,new?:number,text:string}
type Snapshot={before:FileMap,after:FileMap,diffs:Record<string,Row[]>}
type Mode='diff'|'page'|'source'|'message'
const modes:Record<Mode,string>={diff:'改动',page:'效果',source:'源码',message:'说明'}
const action={add:'新增',del:'删除',edit:'修改'}
function lines(c:Change){
  const loc=c.ranges.find(x=>x.kind==='add')||c.ranges[0]
  return loc?'L'+loc.start+(loc.end===loc.start?'':'–'+loc.end)+(c.rangeCount>2?' 等':''):'空文件'
}
function Counts({changes}:{changes:Change[]}){
  const {add,del}=filesTotal(changes)
  return <span className="counts"><span>+{add}</span><span>−{del}</span></span>
}
function title(m:Msg){
  return m.revision?m.revision.files.length+' 个文件':m.kind==='rework'?'主管退回':m.label==='主管通过'?'主管通过':m.kind==='question'?'等待确认':m.kind==='error'?'运行异常':m.kind==='manual'?'手动交付':m.snapshot?'评审与说明':'文字交付'
}
export function DeliveryLink({m}:{m:Msg}){
  const {show,newItems,p}=useApp()
  const r=m.revision
  if(!delivered(m))return null
  const fresh=newItems.includes(m.id)
  if(!r)return <button className="read-text" onClick={()=>show({type:'preview',id:m.id})}><FileText size={13}/>{title(m)}{m.snapshot?' · 文件无变化':''}{fresh&&<i/>}<ChevronRight size={13}/></button>
  const first=r.files[0]
  return <button className={'commit-card'+(fresh?' unread':'')} onClick={()=>show({type:'preview',id:m.id})} title={'预览 '+name(p,m.from)+' 的交付'}>
    <span className="line"><FileDiff size={15}/><b>{action[first.action]} {r.files.length===1?first.path:r.files.length+' 个文件'}</b><span className="grow"/><Counts changes={r.files}/></span>
    <span className="line"><small>{r.files.length>1?first.path+' · ':''}{lines(first)} · v{r.version}</small><span className="grow"/><span className="look"><Eye size={13}/>预览</span></span>
  </button>
}
export function ChangeFeed(){
  const {p,newItems,show,markRead,select}=useApp()
  const [q,set]=useState(''),[filter,setFilter]=useState('all')
  const all=p.messages.filter(m=>delivered(m)||m.kind==='error').reverse()
  const list=all.filter(m=>{
    const t=p.tasks.find(t=>t.id===m.taskId)
    const query=[t?.title,t?.code,m.text,name(p,m.from),...(m.revision?.files.map(f=>f.path)||[])].join(' ').toLowerCase()
    return (!q||query.includes(q.toLowerCase()))&&(filter==='all'||filter==='files'&&m.revision||filter==='new'&&newItems.includes(m.id))
  })
  return <div className="feed">
    <div className="line feed-tools">
      <label className="query"><Search size={15}/><input aria-label="搜索交付" placeholder="搜索成员、任务或文件名" value={q} onChange={e=>set(e.target.value)}/></label>
      <Select value={filter} aria-label="筛选交付" onChange={e=>setFilter(e.target.value)}><option value="all">全部交付</option><option value="files">文件改动</option><option value="new">未读 ({newItems.length})</option></Select>
      <Icon title="全部标记已读" disabled={!newItems.length} onClick={()=>markRead(newItems)}><CheckCheck/></Icon>
    </div>
    <div className="feed-list">
      {list.map(m=>{
        const t=p.tasks.find(t=>t.id===m.taskId)
        const who=m.kind==='error'?m.to:m.from
        const f=m.revision?.files[0]
        return <button key={m.id} className="feed-item" onClick={()=>{
          if(m.kind==='error'){markRead([m.id]);show(null);select(t?.id)}
          else show({type:'preview',id:m.id,back:true})
        }}>
          <Avatar person={member(p,who)} me={who==='me'} size={35}/>
          <span>
            <span className="line"><b>{name(p,who)}</b><span className="delivery-type">{title(m)}</span>{newItems.includes(m.id)&&<i className="fresh-dot"/>}<span className="grow"/><small>{date(m.at)}</small></span>
            <span className="feed-task">{t?.code} · {t?.title}</span>
            {f&&m.revision?<span className="line path-line"><FileCode2 size={13}/><span>{f.path} · {lines(f)}{m.revision.files.length>1?' 等':''}</span><Counts changes={m.revision.files}/></span>:<small className="feed-text">{m.text}</small>}
          </span><ChevronRight size={17}/>
        </button>
      })}
      {!list.length&&<Empty title={q||filter!=='all'?'没有匹配的交付':'这里会记录每次交付'} desc={!all.length?'让成员运行一个子任务，完成后可以在这里查看结果和文件改动。':''}/>}
    </div>
  </div>
}
function Diff({rows,full}:{rows:Row[],full:boolean}){
  const ref=useRef<HTMLDivElement>(null)
  const indexes=useMemo(()=>rows.flatMap((r,i)=>r.kind!=='same'&&(!i||rows[i-1].kind==='same')?[i]:[]),[rows])
  const [index,setIndex]=useState(0)
  useEffect(()=>{
    const el=ref.current,first=el?.querySelector<HTMLElement>('[data-line="'+indexes[index]+'"]')
    if(el&&first){
      el.scrollTo({top:Math.max(0,first.offsetTop-64),behavior:allowMotion()&&el.scrollTop>0?'smooth':'instant'})
      if(allowMotion())first.animate([{backgroundColor:'var(--tint)'},{backgroundColor:getComputedStyle(first).backgroundColor}],{duration:620,easing:'ease-out'})
    }
  },[index,indexes,full])
  const move=(add:number)=>setIndex(i=>(i+add+indexes.length)%indexes.length)
  return <div className="source-box">
    {!full&&indexes.length>0&&<div className="diff-nav line">
      <span>原行</span><span>新行</span><div className="grow"/>
      <span>{index+1} / {indexes.length} 处改动</span>
      <Icon title="上一处改动" disabled={indexes.length<2} onClick={()=>move(-1)}><ChevronUp/></Icon>
      <Icon title="下一处改动" disabled={indexes.length<2} onClick={()=>move(1)}><ChevronDown/></Icon>
    </div>}
    <div className="source-scroll" ref={ref} tabIndex={0} aria-label={full?'文件内容':'逐行差异'}>
      {rows.map((r,i)=><div data-line={i} key={i} className={'diff-line '+r.kind+(full?' plain-line':'')+(indexes[index]===i?' anchor':'')}>
        {!full&&<span>{r.old}</span>}<span>{r.new}</span>{!full&&<em>{r.kind==='add'?'+':r.kind==='del'?'−':''}</em>}<code>{r.text||' '}</code>
      </div>)}
      {rows.length===0&&<Empty title="空文件"/>}
    </div>
  </div>
}
function Page({files,prior,path,width,setWidth}:{files:FileMap,prior?:FileMap,path:string,width:number,setWidth:(n:number)=>void}){
  const [ref,w]=useWidth<HTMLDivElement>()
  const url=/\.md$/i.test(path)?'':pagePath(files,path)
  const markup=useMemo(()=>url?staticPage(files,url):'',[files,url])
  const previous=useMemo(()=>prior&&url?staticPage(prior,url):undefined,[prior,url])
  const size=width||Math.max(1,w)
  const scale=w?Math.min(1,w/size):1
  return <div className="page-shell">
    {url&&<div className="device-bar line">
      <span>{url}</span><div className="grow"/>
      <Segments label="预览设备" value={width}>
        <Icon title="适应窗口" aria-pressed={!width} onClick={()=>setWidth(0)}><Maximize2/></Icon>
        <Icon title="手机 375px" aria-pressed={width===375} onClick={()=>setWidth(375)}><Smartphone/></Icon>
        <Icon title="平板 768px" aria-pressed={width===768} onClick={()=>setWidth(768)}><Tablet/></Icon>
        <Icon title="桌面 1280px" aria-pressed={width===1280} onClick={()=>setWidth(1280)}><Monitor/></Icon>
      </Segments>
      <small>{size}px</small>
    </div>}
    <div className={'stage-window'+(url?' web':'')} ref={ref}>
      {url?<PageFrames key={url} before={previous} after={markup} size={size} scale={scale}/>
      :/\.md$/i.test(path)&&Object.hasOwn(files,path)?<div className="doc-preview"><Markdown text={files[path]}/></div>
      :<Empty title="这一版还没有可显示的页面" desc="可以切换到改动或源码查看内容。"/>}
    </div>
    {url&&<small className="sandbox-hint">{prior?'拖动分隔线对照，两侧可独立滚动':'静态预览 · 脚本与外部请求已禁用'}</small>}
  </div>
}

export function PreviewDialog({d}:{d:DialogState}){
  const {p,show,select,act,report,markRead}=useApp()
  const m=p.messages.find(m=>m.id===d.id)!
  const t=p.tasks.find(t=>t.id===m.taskId)!
  const r=m.revision
  const versions=p.messages.filter(item=>item.taskId===m.taskId&&delivered(item))
  const [snapshot,set]=useState<Snapshot>()
  const [error,setError]=useState('')
  const [mode,setMode]=useState<Mode>(d.mode||(r?'diff':'message'))
  const [path,setPath]=useState(r?.files[0]?.path||'')
  const [revision,setRevision]=useState<'before'|'after'>('after')
  const [compare,setCompare]=useState(false)
  const [device,setDevice]=useState(0)
  const [maximized,maximize]=useState(false)
  const [exported,setExport]=useState('')
  const [confirm,setConfirm]=useState(false)
  useLayoutEffect(()=>{
    set(undefined);setError('');setExport('');setConfirm(false);setCompare(false)
    setRevision('after');setPath(r?.files[0]?.path||'');setMode(d.mode||(r?'diff':'message'))
  },[m.id])
  useEffect(()=>{
    let ok=true
    if(r)request({type:'revision',projectId:p.id,id:m.id}).then(res=>{
      if(!ok)return
      set(res)
      const initial=r.files[0]?.path||''
      if(!d.mode&&(pagePath(res.after,initial)||/\.md$/i.test(initial)&&Object.hasOwn(res.after,initial)))setMode('page')
      else if(d.mode==='page'&&!pagePath(res.after,initial)&&!/\.md$/i.test(initial))setMode('diff')
      markRead([m.id])
    }).catch(e=>{if(ok)setError(messageOf(e))})
    else markRead([m.id])
    return()=>{ok=false}
  },[m.id])
  const change=r?.files.find(c=>c.path===path)
  const files=snapshot?.[revision]||{}
  const paths=[...new Set([...(r?.files.map(f=>f.path)||[]),...Object.keys(files)])]
  const canRender=!!pagePath(files,path)||/\.md$/i.test(path)
  const page=snapshot&&!/\.md$/i.test(path)?pagePath(snapshot.after,path):''
  const comparable=!!(page&&snapshot&&Object.hasOwn(snapshot.before,page)&&r?.parent)
  const contrasting=mode==='page'&&comparable&&compare
  const jump=(id:string,tab?:Mode)=>show({type:'preview',id,mode:tab,back:d.back})
  const current=versions.indexOf(m)
  const openFile=(file:string)=>{
    setCompare(false);setPath(file)
    setMode(mode==='source'?'source':snapshot?.diffs[file]?'diff':'source')
    setRevision(snapshot?.after[file]===undefined?'before':'after')
  }
  const download=async()=>{
    const result=await act({type:'export',id:m.id})
    setExport(result.path)
  }
  const restore=async()=>{
    const result=await act({type:'restore',head:t.head,taskId:t.id,id:m.id})
    jump(result.messageId)
  }
  const modeList:Mode[]=r?['diff','page','source','message']:['message']
  const cols=r?' has-files':''
  const text=files[path]
  const nav=(v:Mode)=>{
    if(v!=='page')setCompare(false)
    if(v==='page'&&!canRender){
      const md=Object.keys(files).find(key=>/\.md$/i.test(key))
      if(md)setPath(md)
    }
    if(v==='diff'&&!change&&r)setPath(r.files[0].path)
    setMode(v)
  }
  return <div className={'preview-dialog'+cols+(maximized?' maximized':'')}>
    <div className="line delivery-meta">
      {d.back&&<Icon title="返回改动记录" onClick={()=>show({type:'changes'})}><ArrowLeft/></Icon>}
      <Avatar person={member(p,m.from)} me={m.from==='me'} size={34}/>
      <span className="delivery-heading"><b>{name(p,m.from)}<span> · {t.code} · {t.title}</span></b>
        <small>{date(m.at)} {p.demo?' · 本机演示':''} {m.step!=null?' · 第 '+(m.step+1)+' 步':''} {m.to!=='all'?' → '+name(p,m.to):''}</small>
      </span>
      {versions.length===1?<small className="single-rev">{r?'v'+r.version:'文字交付'}</small>:<div className="versions line">
        <Icon title="上一次交付" disabled={current<1} onClick={()=>jump(versions[current-1].id)}><ChevronLeft/></Icon>
        <Select value={m.id} aria-label="选择交付版本" onChange={e=>jump(e.target.value)}>
          {versions.map((v,i)=><option key={v.id} value={v.id}>{v.revision?'v'+v.revision.version:'交付 '+(i+1)} · {name(p,v.from)}{v.id===t.head?'（当前文件）':''}</option>)}
        </Select>
        <Icon title="下一次交付" disabled={current>=versions.length-1} onClick={()=>jump(versions[current+1].id)}><ChevronRight/></Icon>
      </div>}
    </div>
    {error?<div className="error-box" role="alert">{error}</div>:r&&!snapshot?<div className="loading"><i className="spinner"/> 正在加载版本</div>:<>
      {r&&snapshot&&<div className="preview-bar line">
        <Segments className="mode-tabs line" label="预览内容" value={mode}>
          {modeList.map(v=><button key={v} aria-pressed={mode===v} disabled={v==='page'&&!canRender&&!Object.keys(files).some(f=>/\.md$/i.test(f))&&!pagePath(snapshot.after,'')} onClick={()=>nav(v)}>{modes[v]}</button>)}
        </Segments>
        <div className="grow"/>
        {(mode==='page'||mode==='source')&&r.parent?<Segments className="toggle version-toggle" label="版本对比" value={contrasting?'compare':revision}>
          <button aria-pressed={!contrasting&&revision==='before'} onClick={()=>{setCompare(false);setRevision('before')}}>改前</button>
          {mode==='page'&&comparable&&<button aria-pressed={contrasting} title="拖动分隔线对照两个版本" onClick={()=>{setCompare(true);setRevision('after')}}>对照</button>}
          <button aria-pressed={!contrasting&&revision==='after'} onClick={()=>{setCompare(false);setRevision('after')}}>改后</button>
        </Segments>:<Counts changes={r.files}/>}
        <Icon title={maximized?'退出放大':'放大预览'} onClick={()=>maximize(!maximized)}>{maximized?<X/>:<Maximize2/>}</Icon>
      </div>}
      <div className="preview-body">
        {r&&snapshot&&<aside className="changed-files">
          <div className="line"><b>{r.files.length} 个文件有改动</b><div className="grow"/><Counts changes={r.files}/></div>
          {paths.map(key=>{
            const c=r.files.find(f=>f.path===key)
            return <button key={key} title={key} onClick={()=>openFile(key)} aria-pressed={path===key}>
              <span className="line"><FileCode2 size={14}/><span>{key}</span></span>
              {c?<span className="line"><small>{action[c.action]} · {lines(c)}</small><Counts changes={[c]}/></span>:<small>未改动</small>}
            </button>
          })}
          <div className="delivery-remark"><small>交接说明</small><p>{m.text}</p><button className="text-action" onClick={()=>setMode('message')}>查看全文 <ArrowUpRight size={12}/></button></div>
        </aside>}
        <div className="preview-detail">
          {r&&snapshot&&mode!=='message'&&<div className="file-tools line">
            <Select value={path} aria-label="选择文件" onChange={e=>openFile(e.target.value)}>{paths.map(k=><option key={k} value={k}>{k}</option>)}</Select>
            {change&&<small>{action[change.action]} · {lines(change)}</small>}
            {change&&<Counts changes={[change]}/>}
            <div className="grow"/>
            {text!==undefined&&<CopyBtn text={text}/>}
          </div>}
          {mode==='page'&&<Page prior={contrasting?snapshot?.before:undefined} files={files} path={path} width={device} setWidth={setDevice}/>}
          {mode==='message'&&<div className="delivery-doc"><Markdown text={m.text}/>
            {m.snapshot&&!m.revision&&<div className="hint">这次交付没有修改文件。<button className="text-action" onClick={()=>jump(m.snapshot!)}>查看当时的文件 <ArrowRight size={13}/></button></div>}
            {m.model&&<small>{p.demo?'本地脚本':m.model} · {((m.duration||0)/1000).toFixed(1)} 秒</small>}
            <CopyBtn text={m.text}/>
          </div>}
          {mode==='diff'&&snapshot&&<Diff key={path} full={false} rows={snapshot.diffs[path]||[]}/>}
          {mode==='source'&&(text===undefined?<Empty title="这个版本没有该文件"/>:<Diff key={path+revision} full rows={text.split('\n').map((text,i)=>({kind:'same',new:i+1,text}))}/>)}
        </div>
      </div>
      {exported&&<div className="exported line"><FolderOpen size={15}/><span>已导出到 {exported}</span><CopyBtn text={exported}/><Icon title="收起路径" onClick={()=>setExport('')}><X/></Icon></div>}
      <footer className="line preview-actions">
        {confirm?<><span className="restore-msg">用 v{r?.version} 的文件生成新版本，完整历史将保留。</span><div className="grow"/><button className="secondary" onClick={()=>setConfirm(false)}>取消</button><BusyButton className="primary" run={restore}>确认恢复</BusyButton></>:<>
          <button className="plain" onClick={()=>{show(null);select(t.id)}}><MessageSquare size={15}/>任务对话</button>
          <div className="grow"/>
          {r&&t.status!=='working'&&t.status!=='done'&&!t.archived&&t.head!==m.id&&<button className="plain" onClick={()=>setConfirm(true)}><RotateCcw size={14}/>恢复此版</button>}
          {r&&t.head===m.id&&!t.archived&&<button className="secondary fork" onClick={()=>show({type:'new',chapterId:t.chapterId,sourceId:t.id})}><Plus size={14}/>沿用文件</button>}
          {r&&<BusyButton className="primary" run={download}><Download size={15}/>导出 v{r.version}</BusyButton>}
        </>}
      </footer>
    </>}
  </div>
}

