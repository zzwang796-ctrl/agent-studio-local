export const geminiModels=[
  {id:'gemini-3.8-flash',name:'Gemini 3.8 Flash'},
  {id:'gemini-3.1-flash-lite',name:'Gemini 3.1 Flash-Lite'}
]
export const defaultGemini=geminiModels[0].id
export function geminiChoice(id:string|null){
  return geminiModels.find(m=>m.id===id)?.id??defaultGemini
}
