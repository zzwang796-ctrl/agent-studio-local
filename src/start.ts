import type {Action,Task} from './core'

// A click authorizes only the scope displayed when it happened. The server
// checks that revision, then the existing stamp binds the exact model inputs.
export async function startTask(act:Action,revision:number,taskId:string,auto:boolean){
  const scope={revision,taskId,auto}
  const {stamp}=await act({type:'preview',...scope})
  return act({type:'run',...scope,stamp,confirm:true})
}

export function roundScope(ready:Task[]){
  return ready.slice().sort((a,b)=>a.created-b.created||a.code.localeCompare(b.code)).slice(0,2)
}

export function projectScope(tasks:Task[],target:Task){
  const pending=[target,...tasks.filter(t=>t.id!==target.id&&t.depends&&!t.archived&&['todo','paused'].includes(t.status))]
  const limit=Math.min(48,pending.reduce((sum,t)=>sum+t.steps.length-t.index+2,0))
  return {pending,limit}
}
export async function resumeProject(act:Action,revision:number,scope:ReturnType<typeof projectScope>,demo:boolean){
  const {pending,limit}=scope
  const args={revision,mode:'auto',resumeId:pending[0].id}
  const {stamp,tasks,max,actors}=await act({type:'dispatchPreview',...args})
  if(max!==limit||tasks.length!==pending.length||pending.some(t=>!tasks.includes(t.id)))throw Error('项目任务已变化，请刷新后继续。')
  if(!demo&&actors.some((m:{provider:string})=>!['codex','antigravity'].includes(m.provider)))throw Error('涉及外部 API，请先核对调度范围。')
  return act({type:'dispatch',...args,stamp,limit,concurrency:1,confirm:true})
}

export async function startRound(act:Action,revision:number,round:Task[],demo:boolean){
  const scope={revision,mode:'round'}
  const {stamp,base,tasks}=await act({type:'dispatchPreview',...scope})
  if(tasks.length!==round.length||round.some((t,i)=>t.id!==tasks[i])||base!==round.reduce((n,t)=>n+t.steps.length-t.index,0))
    throw Error('本轮任务已变化，请刷新后再运行。')
  return act({type:'dispatch',...scope,stamp,limit:base,concurrency:demo?2:1,confirm:true})
}
