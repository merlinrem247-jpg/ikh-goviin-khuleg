import {useEffect,useMemo,useState} from 'react'
import {supabase} from './lib/supabase'
import {Search,Truck,Download,ClipboardList,Plus,Pencil,X,Trash2} from 'lucide-react'
type VehicleRow={id?:string;no:number;plate:string;chassis:string;trailer1:string;trailer1Chassis:string;trailer2:string;trailer2Chassis:string;customsCode:string;cNumber:string;tareKg:number|null;source:string;trailerType?:string;owner?:string}
const packed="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"
const columns:[keyof VehicleRow,string][]=[['no','№'],['plate','Улсын дугаар'],['trailerType','Чиргүүлийн төрөл'],['owner','Эзэмшигч'],['chassis','Машины арлын дугаар'],['trailer1','Чиргүүл 1'],['trailer1Chassis','Чиргүүл 1 арлын дугаар'],['trailer2','Чиргүүл 2'],['trailer2Chassis','Чиргүүл 2 арлын дугаар'],['customsCode','Гаалийн код'],['cNumber','C дугаар'],['tareKg','Бүртгэлийн жин (кг)']]
export type RegisteredTechnicalVehicle = VehicleRow
export async function loadRegisteredTechnicalVehicles():Promise<VehicleRow[]>{
 const bytes=Uint8Array.from(atob(packed),c=>c.charCodeAt(0))
 const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))
 const json=await new Response(stream).text()
 const seeded=JSON.parse(json) as VehicleRow[]

 // Older versions kept local-only entries. Move any not-yet-shared values into the
 // central table once; existing cloud values always win over stale browser copies.
 let saved:VehicleRow[]=[]
 let savedEdits:Record<string,VehicleRow>={}
 let deletedIds:string[]=[]
 try{saved=JSON.parse(localStorage.getItem('ikhgoviin-technical-vehicles-v2')||'[]') as VehicleRow[]}catch{}
 try{savedEdits=JSON.parse(localStorage.getItem('ikhgoviin-technical-vehicle-edits-v1')||'{}') as Record<string,VehicleRow>}catch{}
 try{deletedIds=JSON.parse(localStorage.getItem('ikhgoviin-technical-vehicles-deleted-v1')||'[]') as string[]}catch{}

 const seedRows=seeded.map(v=>({...v,id:v.id||'seed-'+v.source+'-'+v.no+'-'+v.plate}))
 const savedRows=saved.map((v,i)=>({...v,id:v.id||'manual-'+v.source+'-'+v.no+'-'+v.plate+'-'+i}))
 const knownRows=[...seedRows,...savedRows]
 const candidates=new Map<string,{record_key:string;record_data:VehicleRow;is_manual:boolean;is_deleted:boolean}>()
 savedRows.forEach(row=>candidates.set(row.id!,{record_key:row.id!,record_data:row,is_manual:true,is_deleted:false}))
 Object.entries(savedEdits).forEach(([key,row])=>candidates.set(key,{record_key:key,record_data:{...row,id:key},is_manual:key.startsWith('manual-'),is_deleted:false}))
 deletedIds.forEach(key=>{
  const row=knownRows.find(v=>v.id===key)||savedEdits[key]||{id:key,no:0,plate:'',chassis:'',trailer1:'',trailer1Chassis:'',trailer2:'',trailer2Chassis:'',customsCode:'',cNumber:'',tareKg:null,source:'Их говийн хүлэгүүд'}
  candidates.set(key,{record_key:key,record_data:{...row,id:key},is_manual:key.startsWith('manual-'),is_deleted:true})
 })

 const {data:beforeRows,error:beforeError}=await supabase.from('technical_vehicle_records')
  .select('record_key,is_manual,is_deleted,record_data,created_at')
 if(beforeError)throw new Error('Нэгдсэн техникийн бүртгэлтэй холбогдож чадсангүй: '+beforeError.message)
 const existingKeys=new Set((beforeRows||[]).map((row:{record_key:string})=>row.record_key))
 const missing=[...candidates.values()].filter(row=>!existingKeys.has(row.record_key))
 if(missing.length){
  const {data:{user},error:userError}=await supabase.auth.getUser()
  if(userError)throw userError
  if(!user)throw new Error('Техникийн хуучин локал бүртгэлийг нэгдсэн санд шилжүүлэхийн тулд удирдлагаар нэвтэрнэ үү.')
  const {error:migrateError}=await supabase.from('technical_vehicle_records').upsert(
   missing.map(row=>({...row,created_by:user.id,updated_by:user.id})),
   {onConflict:'record_key',ignoreDuplicates:true}
  )
  if(migrateError)throw new Error('Өмнөх локал бүртгэлийг нэгдсэн санд шилжүүлэхэд алдаа гарлаа: '+migrateError.message)
 }
 const {data:cloudRows,error:cloudError}=await supabase.from('technical_vehicle_records')
  .select('record_key,record_data,is_manual,is_deleted,created_at').order('created_at',{ascending:false})
 if(cloudError)throw new Error('Нэгдсэн техникийн бүртгэлийг уншихад алдаа гарлаа: '+cloudError.message)

 // Only clear legacy storage after the cloud migration and re-read both succeeded.
 if(saved.length||Object.keys(savedEdits).length||deletedIds.length){
  localStorage.removeItem('ikhgoviin-technical-vehicles-v2')
  localStorage.removeItem('ikhgoviin-technical-vehicle-edits-v1')
  localStorage.removeItem('ikhgoviin-technical-vehicles-deleted-v1')
 }

 const deleted=new Set<string>()
 const overrides=new Map<string,VehicleRow>()
 const manual:VehicleRow[]=[]
 ;(cloudRows||[]).forEach((row:{record_key:string;record_data:VehicleRow;is_manual:boolean;is_deleted:boolean})=>{
  if(row.is_deleted){deleted.add(row.record_key);return}
  if(row.is_manual)manual.push({...row.record_data,id:row.record_key})
  else overrides.set(row.record_key,{...row.record_data,id:row.record_key})
 })
 const base=seedRows.filter(v=>!deleted.has(v.id!)).map(v=>overrides.get(v.id!)||v)
 return [...manual.filter(v=>!deleted.has(v.id!)),...base]
}


export default function TechnicalRegister(){
 const emptyDraft={plate:'',chassis:'',trailer1:'',trailer1Chassis:'',trailer2:'',trailer2Chassis:'',customsCode:'',cNumber:'',tareKg:'',trailerType:'Давхар',owner:'',source:'Их говийн хүлэгүүд'}
 const [draft,setDraft]=useState(emptyDraft)
 const [rows,setRows]=useState<VehicleRow[]>([])
 const [edits,setEdits]=useState<Record<string,VehicleRow>>({})
 const [source,setSource]=useState('Бүгд')
 const [query,setQuery]=useState('')
 const [loadError,setLoadError]=useState('')
 const [formOpen,setFormOpen]=useState(false)
 const [editingId,setEditingId]=useState<string|null>(null)

 useEffect(()=>{
  let active=true
  loadRegisteredTechnicalVehicles().then(vehicles=>{
   if(!active)return
   let savedEdits:Record<string,VehicleRow>={}
   try{savedEdits=JSON.parse(localStorage.getItem('ikhgoviin-technical-vehicle-edits-v1')||'{}') as Record<string,VehicleRow>}catch{}
   setEdits(savedEdits)
   setRows(vehicles)
  }).catch(()=>{
   if(active)setLoadError('Техникийн мэдээллийг уншихад алдаа гарлаа.')
  })
  return()=>{active=false}
 },[])
 useEffect(()=>{
  if(!rows.length)return
  try{
   localStorage.setItem('ikhgoviin-technical-vehicles-cache-v1',JSON.stringify(rows))
   window.dispatchEvent(new Event('ikhgoviin-technical-vehicles-updated'))
  }catch(error){console.warn('Technical vehicle cache save failed',error)}
 },[rows])
 const filtered=useMemo(()=>rows.filter(v=>(source==='Бүгд'||v.source===source)&&(!query.trim()||Object.values(v).some(x=>String(x??'').toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())))),[rows,source,query])
 const companyOne=rows.filter(v=>v.source==='Их говийн хүлэгүүд').length
 const companyTwo=rows.filter(v=>v.source==='Сүүнгийн туяа').length

 const resetForm=()=>{
  setDraft({...emptyDraft,source:source==='Бүгд'?'Их говийн хүлэгүүд':source})
  setEditingId(null)
  setFormOpen(false)
 }
 const openNewForm=()=>{
  setDraft({...emptyDraft,source:source==='Бүгд'?'Их говийн хүлэгүүд':source})
  setEditingId(null)
  setLoadError('')
  setFormOpen(true)
 }
 const openEditForm=(vehicle:VehicleRow)=>{
  if(!vehicle.id)return
  setDraft({
   plate:vehicle.plate||'',
   chassis:vehicle.chassis||'',
   trailer1:vehicle.trailer1||'',
   trailer1Chassis:vehicle.trailer1Chassis||'',
   trailer2:vehicle.trailer2||'',
   trailer2Chassis:vehicle.trailer2Chassis||'',
   customsCode:vehicle.customsCode||'',
   cNumber:vehicle.cNumber||'',
   tareKg:vehicle.tareKg===null||vehicle.tareKg===undefined?'':String(vehicle.tareKg),
   trailerType:vehicle.trailerType||'Давхар',
   owner:vehicle.owner||'',
   source:vehicle.source||'Их говийн хүлэгүүд'
  })
  setEditingId(vehicle.id)
  setLoadError('')
  setFormOpen(true)
  document.querySelector('.technical-register')?.scrollIntoView({behavior:'smooth',block:'start'})
 }
 const addVehicle=()=>{
  const plate=draft.plate.trim()
  if(!plate){setLoadError('Улсын дугаараа оруулна уу.');return}
  if(rows.some(v=>v.plate.trim().toLocaleLowerCase()===plate.toLocaleLowerCase()&&v.id!==editingId)){
   setLoadError('Энэ улсын дугаар бүртгэлтэй байна.');return
  }
  if(editingId){
   const current=rows.find(v=>v.id===editingId)
   if(!current){setLoadError('Засах техник олдсонгүй. Хуудсаа шинэчлээд дахин оролдоно уу.');return}
   const updated:VehicleRow={
    ...current,
    plate,
    trailerType:draft.trailerType,
    owner:draft.owner.trim(),
    chassis:draft.chassis.trim(),
    trailer1:draft.trailer1.trim(),
    trailer1Chassis:draft.trailer1Chassis.trim(),
    trailer2:draft.trailer2.trim(),
    trailer2Chassis:draft.trailer2Chassis.trim(),
    customsCode:draft.customsCode.trim(),
    cNumber:draft.cNumber.trim(),
    tareKg:draft.tareKg.trim()===''?null:Number(draft.tareKg),
    source:draft.source
   }
   const nextEdits={...edits,[editingId]:updated}
   setRows(currentRows=>currentRows.map(v=>v.id===editingId?updated:v))
   setEdits(nextEdits)
   localStorage.setItem('ikhgoviin-technical-vehicle-edits-v1',JSON.stringify(nextEdits))
   resetForm()
   setLoadError('')
   return
  }
  const next:VehicleRow={
   id:'manual-'+Date.now()+'-'+Math.random().toString(36).slice(2,8),
   no:rows.length+1,
   plate,
   trailerType:draft.trailerType,
   owner:draft.owner.trim(),
   chassis:draft.chassis.trim(),
   trailer1:draft.trailer1.trim(),
   trailer1Chassis:draft.trailer1Chassis.trim(),
   trailer2:draft.trailer2.trim(),
   trailer2Chassis:draft.trailer2Chassis.trim(),
   customsCode:draft.customsCode.trim(),
   cNumber:draft.cNumber.trim(),
   tareKg:draft.tareKg.trim()===''?null:Number(draft.tareKg),
   source:draft.source
  }
  const added=[...rows,next]
  setRows(added)
  let stored:VehicleRow[]=[]
  try{stored=JSON.parse(localStorage.getItem('ikhgoviin-technical-vehicles-v2')||'[]') as VehicleRow[]}catch{}
  localStorage.setItem('ikhgoviin-technical-vehicles-v2',JSON.stringify([...stored,next]))
  resetForm()
  setLoadError('')
 }
 const deleteVehicle=(vehicle:VehicleRow)=>{
  if(!vehicle.id)return
  const confirmed=window.confirm(`“${vehicle.plate}” техникийг бүртгэлээс устгах уу? Энэ үйлдлийг буцаах боломжгүй.`)
  if(!confirmed)return
  let deletedIds:string[]=[]
  try{deletedIds=JSON.parse(localStorage.getItem('ikhgoviin-technical-vehicles-deleted-v1')||'[]') as string[]}catch{}
  if(!deletedIds.includes(vehicle.id))deletedIds.push(vehicle.id)
  localStorage.setItem('ikhgoviin-technical-vehicles-deleted-v1',JSON.stringify(deletedIds))
  const nextRows=rows.filter(row=>row.id!==vehicle.id)
  setRows(nextRows)
  const nextEdits={...edits}
  delete nextEdits[vehicle.id]
  setEdits(nextEdits)
  localStorage.setItem('ikhgoviin-technical-vehicle-edits-v1',JSON.stringify(nextEdits))
  let stored:VehicleRow[]=[]
  try{stored=JSON.parse(localStorage.getItem('ikhgoviin-technical-vehicles-v2')||'[]') as VehicleRow[]}catch{}
  localStorage.setItem('ikhgoviin-technical-vehicles-v2',JSON.stringify(stored.filter(row=>row.id!==vehicle.id)))
  if(editingId===vehicle.id)resetForm()
  setLoadError('')
 }
 const exportCsv=()=>{
  const data=[columns.map(([,label])=>label),...filtered.map((v,index)=>columns.map(([key])=>key==='no'?index+1:v[key]??''))]
  const csv='\\uFEFF'+data.map(r=>r.map(x=>'"'+String(x).replace(/"/g,'""')+'"').join(',')).join('\\n')
  const url=URL.createObjectURL(new Blob(['\uFEFF'+csv],{type:'text/csv;charset=utf-8'}))
  const a=document.createElement('a');a.href=url;a.download='tekhnikhiin-burtgel.csv';a.click();URL.revokeObjectURL(url)
 }

 return <>
  <div className="kpis technical-register-summary">
   <div className="kpi"><small>Нийт бүртгэлтэй техник</small><b>{rows.length}</b><span>Хоёр компанийн нэгтгэсэн жагсаалт</span></div>
   <div className="kpi"><small>2 компанийн техник</small><b>{companyOne+companyTwo}</b><span>Их Говийн Хүлэгүүд: {companyOne} · Сүүнгийн туяа: {companyTwo}</span></div>
   <div className="kpi"><small>Хайлтын үр дүн</small><b>{filtered.length}</b><span>Шүүлтүүрийн дараа</span></div>
  </div>
  <section className="panel technical-register">
   <div className="head">
    <div><h2><Truck size={18}/> Техникийн бүртгэл</h2><p>Хоёр компанийн техникийн мэдээллийг нэг жагсаалтаас харж, засварлана.</p></div>
    <div className="technical-head-actions">
     <button type="button" onClick={exportCsv}><Download size={16}/> CSV татах</button>
     <button type="button" className="primary" onClick={formOpen?resetForm:openNewForm}><Plus size={15}/> Техник бүртгэх</button>
    </div>
   </div>
   {formOpen&&<div className="technical-add-form">
    <div className="technical-form-head"><div><h3>{editingId?'Техникийн мэдээлэл засах':'Шинэ техник бүртгэх'}</h3><p>{editingId?'Сонгосон техникийн мэдээллийг шинэчилнэ.':'Шинэ машины болон чиргүүлийн мэдээллийг оруулна.'}</p></div><button type="button" className="technical-close" onClick={resetForm}><X size={17}/></button></div>
    <div className="tr-form-grid">
     <label>Улсын дугаар<input value={draft.plate} onChange={e=>setDraft({...draft,plate:e.target.value})}/></label>
     <label>Чиргүүлийн төрөл<select value={draft.trailerType} onChange={e=>setDraft({...draft,trailerType:e.target.value})}><option>Дан</option><option>Давхар</option><option>Бусад</option></select></label>
     <label>Эзэмшигч<input value={draft.owner} onChange={e=>setDraft({...draft,owner:e.target.value})}/></label>
     <label>Машины арлын дугаар<input value={draft.chassis} onChange={e=>setDraft({...draft,chassis:e.target.value})}/></label>
     <label>Чиргүүл 1<input value={draft.trailer1} onChange={e=>setDraft({...draft,trailer1:e.target.value})}/></label>
     <label>Чиргүүл 1 арлын дугаар<input value={draft.trailer1Chassis} onChange={e=>setDraft({...draft,trailer1Chassis:e.target.value})}/></label>
     <label>Чиргүүл 2<input value={draft.trailer2} onChange={e=>setDraft({...draft,trailer2:e.target.value})}/></label>
     <label>Чиргүүл 2 арлын дугаар<input value={draft.trailer2Chassis} onChange={e=>setDraft({...draft,trailer2Chassis:e.target.value})}/></label>
     <label>Гаалийн код<input value={draft.customsCode} onChange={e=>setDraft({...draft,customsCode:e.target.value})}/></label>
     <label>C дугаар<input value={draft.cNumber} onChange={e=>setDraft({...draft,cNumber:e.target.value})}/></label>
     <label>Бүртгэлийн жин (кг)<input type="number" min="0" value={draft.tareKg} onChange={e=>setDraft({...draft,tareKg:e.target.value})}/></label>
     <label>Бүртгэлийн эх үүсвэр<select value={draft.source} onChange={e=>setDraft({...draft,source:e.target.value})}><option>Их говийн хүлэгүүд</option><option>Сүүнгийн туяа</option></select></label>
    </div>
    {loadError&&<p className="error">{loadError}</p>}
    <div className="technical-form-actions"><button type="button" onClick={resetForm}>Болих</button><button type="button" className="primary" onClick={addVehicle}>{editingId?'Өөрчлөлт хадгалах':'Бүртгэх'}</button></div>
   </div>}
   {!formOpen&&loadError&&<p className="error">{loadError}</p>}
   <div className="technical-toolbar">
    <div className="role-switch">{['Бүгд','Их говийн хүлэгүүд','Сүүнгийн туяа'].map(x=><button key={x} className={source===x?'sel':''} onClick={()=>setSource(x)}>{x}</button>)}</div>
    <div className="search excel-search"><Search size={17}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Улсын дугаар, арлын дугаар, гаалийн код хайх..."/></div>
   </div>
   <div className="technical-meta"><ClipboardList size={15}/> Нийт {filtered.length.toLocaleString('mn-MN')} техник</div>
   <div className="table-scroll">
    <table className="technical-table">
     <thead><tr><th>ҮЙЛДЭЛ</th>{columns.map(([key,label])=><th key={key}>{label}</th>)}</tr></thead>
     <tbody>{filtered.map((v,index)=><tr key={v.id||v.source+'-'+v.no+'-'+v.plate}>
      <td><div className="technical-row-actions"><button type="button" className="technical-edit-button" onClick={()=>openEditForm(v)}><Pencil size={13}/> Засах</button><button type="button" className="technical-delete-button" onClick={()=>deleteVehicle(v)} title="Техник устгах"><Trash2 size={13}/> Устгах</button></div></td>
      {columns.map(([key])=><td key={key} className={['chassis','trailer1Chassis','trailer2Chassis','customsCode','cNumber'].includes(key)?'mono':''}>{key==='no'?String(index+1):key==='tareKg'?(v.tareKg?.toLocaleString('mn-MN')??'—'):String(v[key]??'—')}</td>)}
     </tr>)}</tbody>
    </table>
    {!filtered.length&&!loadError&&<p className="empty">Хайлтад тохирох техник олдсонгүй.</p>}
   </div>
  </section>
 </>
}
