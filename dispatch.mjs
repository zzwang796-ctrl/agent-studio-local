import {createHash} from 'node:crypto'
import {check,findMember,findTask,say,Problem} from './domain.mjs'
import {blocked} from './company.mjs'

// The grant lives only in memory and applies to one reviewed set of tasks.
export class Dispatch{
  sessions=new Map()
  constructor(studio){this.studio=studio}
  snapshot(){
    return [...this.sessions.values()].map(({pid,mode,used,limit,concurrency})=>({pid,mode,used,limit,concurrency}))
  }
  preview(b){
    const s=this.studio,p=s.project(b.projectId)
    check(p.company,'请先组建公司')
    check(!this.sessions.has(p.id)&&!p.tasks.some(t=>t.status==='working'),'请先暂停该公司的运行')
    check(['round','auto'].includes(b.mode),'请选择执行范围')
    const pending=p.tasks.filter(t=>t.depends&&!t.archived&&['todo','paused'].includes(t.status))
      .sort((a,b)=>a.created-b.created||a.code.localeCompare(b.code))
    if(b.resumeId!==undefined){
      const target=findTask(p,b.resumeId)
      check(b.mode==='auto'&&target.depends&&!target.archived&&['paused','todo','error'].includes(target.status)&&!blocked(p,target).length,'任务状态已变化，请刷新。')
      const index=pending.indexOf(target)
      if(index>=0)pending.splice(index,1)
      pending.unshift(target)
    }
    const ready=pending.filter(t=>!blocked(p,t).length)
    check(ready.length,'没有可调度的子任务，请先处理待回复、异常或未完成的依赖项。')
    const batch=b.mode==='round'?ready.slice(0,2):pending
    const steps=batch.flatMap(t=>t.steps.slice(t.index))
    const actors=[...new Set((b.mode==='auto'?batch.flatMap(t=>t.steps):steps).map(step=>step.agent))].map(k=>findMember(p,k))
    const tasks=batch.map(t=>t.id)
    const max=Math.min(48,steps.length+(b.mode==='auto'?batch.length*2:0))
    const stamp=createHash('sha256').update(JSON.stringify([p,s.reserve,tasks,b.mode,b.resumeId])).digest('base64url')
    return {stamp,tasks,actors,max,base:steps.length,ready:ready.length}
  }
  start(b){
    const {stamp,tasks,actors,max}=this.preview(b)
    const s=this.studio,p=s.project(b.projectId)
    check(b.stamp===stamp,'任务已变更，请重新检查本次授权。',409)
    check(Number.isInteger(b.limit)&&b.limit>=1&&b.limit<=max,'调用上限超出范围')
    check([1,2].includes(b.concurrency),'并发数量无效')
    if(!p.demo){
      check(b.confirm===true,'请确认执行范围')
      check(!s.realBusy(),'本机已有其他模型请求，请稍后重试。')
      for(const a of actors)s.connected(a.provider)
    }
    const session={pid:p.id,demo:p.demo,mode:b.mode,tasks,used:0,limit:b.limit,concurrency:b.concurrency,active:new Map(),retried:new Set()}
    this.sessions.set(p.id,session)
    try{
      s.edit(p.id,d=>{
        if(b.resumeId!==undefined){
          const target=findTask(d,b.resumeId)
          if(target.status==='error')target.status='paused'
        }
        d.company.last='主管正在调度'
        say(d,null,'system','all',(d.demo?'本机演练':'已授权')+' · '+(b.mode==='round'?'本轮执行':'自动推进')+' · 最多 '+b.limit+' 次请求','started')
      })
      this.pump(session)
    }catch(e){this.sessions.delete(p.id);throw e}
    return {}
  }
  pump(session){
    const s=this.studio,{pid,tasks,active}=session
    if(this.sessions.get(pid)!==session)return
    const p=s.project(pid)
    const issue=tasks.map(k=>findTask(p,k)).find(t=>t.status==='waiting'||t.status==='error')
    if(issue)session.reason=issue.code+' 需要处理，已暂停调度。'
    for(const tid of tasks){
      if(session.reason||session.used>=session.limit||active.size>=session.concurrency)break
      const t=findTask(p,tid)
      if(active.has(tid)||!['todo','paused'].includes(t.status)||blocked(p,t).length)continue
      const agent=t.steps[t.index].agent
      if([...active.values()].includes(agent))continue
      const args={projectId:pid,taskId:tid,auto:false,confirm:true}
      try{
        active.set(tid,agent)
        session.used++
        s.run({...args,stamp:s.preview(args).stamp},session)
        Promise.resolve(s.jobs.get(tid)?.finished).then(()=>this.finished(session,tid,t.reworks||0))
      }catch(e){
        active.delete(tid)
        session.reason=e instanceof Problem?e.message:'启动失败，请检查后重试。'
      }
    }
    if(active.size)return
    this.sessions.delete(pid)
    const pending=tasks.some(k=>!['review','done'].includes(findTask(p,k).status))
    const complete=p.tasks.filter(t=>t.depends&&!t.archived).every(t=>['review','done'].includes(t.status))
    const reason=session.reason||(complete?'主管审核完成，等待你验收。':pending&&session.used>=session.limit?'本次调用次数已用完，剩余工作暂停。':pending?'请先处理未完成的依赖项。':'本轮完成，可继续下一轮。')
    this.record(session,reason)
  }
  finished(session,tid,reworks){
    if(this.sessions.get(session.pid)!==session)return
    session.active.delete(tid)
    const t=findTask(this.studio.project(session.pid),tid)
    if(t.status==='waiting'||t.status==='error')session.reason=t.code+' 需要处理，已暂停调度。'
    if((t.reworks||0)>reworks){
      if(session.mode==='round'||session.retried.has(tid))session.reason=t.code+' 被主管退回，请查看修改意见。'
      else session.retried.add(tid)
    }
    this.pump(session)
  }
  record(session,reason){
    try{
      this.studio.edit(session.pid,p=>{
        p.company.last=reason
        say(p,null,'system','all',reason+' 本次已启动 '+session.used+' 步。','stopped')
      })
    }catch{this.studio.alert();console.error('未能保存调度结果。请检查磁盘可用空间。')}
  }
  stop(pid){
    const session=this.sessions.get(pid)
    check(session,'当前没有运行中的调度')
    this.sessions.delete(pid)
    for(const tid of session.active.keys())if(this.studio.jobs.has(tid))this.studio.stop(pid,tid)
    this.record(session,'已暂停调度，未使用的授权已失效。')
    return {}
  }
}

