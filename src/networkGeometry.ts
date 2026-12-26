// Coordinates are in CSS pixels. Keep labels clear of nodes and the arrow tips.
type Point={x:number,y:number}
type Box=Point&{width:number,height:number}
const clamp=(v:number,min:number,max:number)=>Math.min(max,Math.max(min,v))
const vec=(p:Point)=>p.x.toFixed(1)+','+p.y.toFixed(1)
export function networkLayout(count:number,w:number,expanded:boolean){
  const compact=w<530
  const diamond=count===4&&!compact
  const cols=diamond?3:Math.min(count,w>=1020?4:w>=628?3:2)
  const rows=diamond?2:Math.ceil(count/cols)
  const width=compact?clamp(Math.floor((w-96)/2),92,144):clamp(Math.round(w*.214),120,expanded?198:169)
  const height=compact?56:w<630?60:expanded?76:66
  const inset=clamp(w*.042,compact?8:15,expanded?106:62)
  const left=width/2+inset
  const top=height/2+(expanded?30:8)
  const normal=clamp(w*.289,204,274)
  const h=rows>2?rows*(height+81)-45:expanded?clamp(w*.52,338,502):normal
  const mid=w/2,center=h/2
  let points:Point[]
  if(diamond)points=[{x:left,y:center},{x:mid,y:top},{x:mid,y:h-top},{x:w-left,y:center}]
  else points=Array.from({length:count},(_,i)=>{
    const row=Math.floor(i/cols),num=Math.min(count-row*cols,cols)
    return {x:num===1?mid:left+(w-2*left)*(i%cols)/(num-1),y:rows===1?center:top+(h-2*top)*row/(rows-1)}
  })
  return {w,h,compact,diamond,width,height,points}
}

type Layout=ReturnType<typeof networkLayout>
const inside=(p:Point,b:Box,marginX:number,marginY:number)=>Math.abs(p.x-b.x)<b.width/2+marginX&&Math.abs(p.y-b.y)<b.height/2+marginY
function bezier(a:Point,c:Point,d:Point,b:Point,t:number){
  const f=(x:number,y:number,z:number,u:number)=>x*(1-t)**3+3*y*t*(1-t)**2+3*z*t*t*(1-t)+u*t**3
  return {x:f(a.x,c.x,d.x,b.x),y:f(a.y,c.y,d.y,b.y)}
}

// Adjacent rows use cubic elbows. Longer links use the empty gutter beside a row.
function course(layout:Layout,i:number,j:number){
  const {points,width,height,diamond}=layout
  const p=points[i],q=points[j],a={...p},b={...q}
  const dx=b.x-a.x,dy=b.y-a.y,s=Math.sign(dx),v=Math.sign(dy)
  const vertical=Math.abs(dx)<width+10||(!diamond&&Math.abs(dy)>height)
  const middle=points.filter((_,k)=>k!==i&&k!==j)
  const acrossRow=!v&&middle.some(r=>r.y===p.y&&(r.x-p.x)*(r.x-q.x)<0)
  const acrossCol=!s&&middle.some(r=>r.x===p.x&&(r.y-p.y)*(r.y-q.y)<0)
  if(acrossRow||acrossCol){
    const normal=acrossRow?1:0
    const sign=acrossRow?(p.y>layout.h/2?-1:1):(p.x>layout.w/2?-1:1)
    const offset=sign*((acrossRow?height:width)/2+3)
    const extra=sign*(acrossRow?34:Math.min(34,Math.max(9,(layout.w-width)/2-7)))
    a.y+=normal*offset;b.y+=normal*offset;a.x+=(1-normal)*offset;b.x+=(1-normal)*offset
    const c={x:a.x+(1-normal)*extra,y:a.y+normal*extra},d={x:b.x+(1-normal)*extra,y:b.y+normal*extra}
    const k=acrossRow?{x:18*s,y:0}:{x:0,y:18*v}
    const e={x:c.x+k.x,y:c.y+k.y},f={x:d.x-k.x,y:d.y-k.y}
    return {vertical:acrossCol,path:'M'+vec(a)+' Q'+vec(c)+' '+vec(e)+' L'+vec(f)+' Q'+vec(d)+' '+vec(b),at:(t:number)=>({x:e.x+(f.x-e.x)*t,y:e.y+(f.y-e.y)*t})}
  }
  if(vertical){
    a.y+=v*(height/2+3);b.y-=v*(height/2+3)
    if(s){a.x+=s*width*.23;b.x-=s*width*.23}
  }else{
    a.x+=s*(width/2+3);b.x-=s*(width/2+3)
    if(v){a.y+=v*10;b.y-=v*10}
  }
  const x=(a.x+b.x)/2,y=(a.y+b.y)/2
  const c=vertical?{x:a.x,y}:{x,y:a.y},d=vertical?{x:b.x,y}:{x,y:b.y}
  return {vertical,path:'M'+vec(a)+' C'+vec(c)+' '+vec(d)+' '+vec(b),at:(t:number)=>bezier(a,c,d,b,t)}
}

export function createRoutes(layout:Layout){
  const occupied:Box[]=layout.points.map(p=>({...p,width:layout.width,height:layout.height}))
  return (i:number,j:number,count:number)=>{
    const curve=course(layout,i,j)
    const width=(layout.compact?29:34)+Math.max(0,String(count).length-1)*7
    const valid=(p:Point)=>p.x>=width/2+2&&p.x<=layout.w-width/2-2&&p.y>=11&&p.y<=layout.h-11&&!occupied.some(b=>inside(p,b,width/2+3,13))
    const options=[.5,.34,.66,.25,.75,.18,.82].map(curve.at)
    let label=options.find(valid)
    if(!label){
      const center=options[0]
      const around=[-25,25,-45,45].flatMap(dx=>[-15,15,0].map(dy=>({x:center.x+dx,y:center.y+dy})))
      label=around.find(valid)
    }
    if(count&&label)occupied.push({...label,width,height:20})
    return {path:curve.path,vertical:curve.vertical,label}
  }
}
