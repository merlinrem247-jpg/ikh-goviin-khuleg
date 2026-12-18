import {useCallback,useEffect,useMemo,useState} from 'react'
import {AlertCircle,CheckCircle2,ChevronLeft,ChevronRight,Link2,RefreshCw,Search,ShieldAlert,UserCheck,Users} from 'lucide-react'
import {supabase} from './lib/supabase'

type Row=Record<string,any>
type Trip=Record<string,any>
type Driver=Record<string,any>
type Filter='suggested'|'needs_review'|'unmatched'|'confirmed'|'rejected'|'all'

const PAGE_SIZE=30
const clean=(v:unknown)=>String(v??'').trim()||'—'
const nfmt=(v:unknown)=>v===null||v===undefined||v===''?'—':new Intl.NumberFormat('mn-MN',{maximumFractionDigits:2}).format(Number(v))+' ₮'
const dateLabel=(v:unknown)=>v?new Date(String(v)+'T00:00:00').toLocaleDateString('mn-MN'):'—'
const timeLabel=(v:unknown)=>v?new Date(String(v)).toLocaleString('mn-MN',{dateStyle:'short',timeStyle:'short'}):'—'
const maskAccount=(v:unknown)=>{
 const raw=String(v??'').trim()
 if(!raw)return 'Данс ороогүй'
 if(/^\d{8,20}$/.test(raw))return '•••• '+raw.slice(-4)
 return 'Эх Excel-ийн дансны формат нягтлах шаардлагатай'
}
const statusLabel=(v:string)=>v==='suggested'?'Холбох саналтай':v==='needs_review'?'Нягтлах шаардлагатай':v==='unmatched'?'Эх мөр таараагүй':v==='confirmed'?'Холбосон':'Татгалзсан'

export default function TripDriverReview(){
 const [filter,setFilter]=useState<Filter>('suggested')
 const [query,setQuery]=useState('')
 const [page,setPage]=useState(0)
 const [rows,setRows]=useState<Row[]>([])
 const [trips,setTrips]=useState<Record<string,Trip>>({})
 const [drivers,setDrivers]=useState<Driver[]>([])
 const [stats,setStats]=useState({suggested:0,needs_review:0,unmatched:0,confirmed:0,rejected:0})
 const [total,setTotal]=useState(0)
 const [selected,setSelected]=useState<Record<string,string>>({})
 const [busyId,setBusyId]=useState<string|null>(null)
 const [loading,setLoading]=useState(true)
 const [error,setError]=useState('')
 const [message,setMessage]=useState('')

 const load=useCallback(async()=>{
  setLoading(true);setError('')
  try{
   const from=page*PAGE_SIZE,to=from+PAGE_SIZE-1
   let q:any=supabase.from('trip_driver_candidates').select('*',{count:'exact'})
   if(filter!=='all')q=q.eq('candidate_status',filter)
   const {data,error:queryError,count}=await q.order('created_at',{ascending:false}).range(from,to)
   if(queryError)throw queryError
   const candidateRows=(data||[]) as Row[]
   setRows(candidateRows);setTotal(count||0)
   const tripIds=[...new Set(candidateRows.map(r=>r.trip_id).filter(Boolean))]
   if(tripIds.length){
    const {data:tripData,error:tripError}=await supabase.from('transport_trips').select('id,trip_code,review_status,vehicle_plate_snapshot,loading_at,transport_fee_mnt,owner_name_snapshot').in('id',tripIds)
    if(tripError)throw tripError
    setTrips(Object.fromEntries((tripData||[]).map((t:Trip)=>[t.id,t])))
   }else setTrips({})
   const {data:driverData,error:driverError}=await supabase.from('fleet_drivers').select('id,full_name,active').eq('active',true).order('full_name')
   if(driverError)throw driverError
   setDrivers(driverData||[])
   const statuses:Filter[]=['suggested','needs_review','unmatched','confirmed','rejected']
   const results=await Promise.all(statuses.map(s=>supabase.from('trip_driver_candidates').select('id',{count:'exact',head:true}).eq('candidate_status',s)))
   const failed=results.find(x=>x.error)
   if(failed?.error)throw failed.error
   setStats({suggested:results[0].count||0,needs_review:results[1].count||0,unmatched:results[2].count||0,confirmed:results[3].count||0,rejected:results[4].count||0})
  }catch(e){
   setError(e instanceof Error?e.message:'Жолоочийн холбоосын мэдээлэл татахад алдаа гарлаа.')
   setRows([]);setTrips({});setTotal(0)
  }finally{setLoading(false)}
 },[filter,page])

 useEffect(()=>{void load()},[load])

 const visibleRows=useMemo(()=>{
  const q=query.trim().toLocaleLowerCase('mn-MN')
  if(!q)return rows
  return rows.filter(r=>{
   const t=trips[r.trip_id]||{}
   return [r.source_driver_name,r.source_vehicle_plate,r.source_row_number,r.source_trip_type,t.trip_code,t.vehicle_plate_snapshot,t.owner_name_snapshot].map(x=>String(x??'')).join(' ').toLocaleLowerCase('mn-MN').includes(q)
  })
 },[query,rows,trips])

 const confirm=async(row:Row)=>{
  const t=trips[row.trip_id]
  if(t?.review_status!=='approved'){setMessage('Эхлээд рейсийг санхүүгээр баталгаажуулна уу.');return}
  if(row.candidate_status!=='suggested'){setMessage('Энэ мөр тодорхой бус тул автоматаар холбох боломжгүй.');return}
  setBusyId(row.id);setError('');setMessage('')
  try{
   const {error:rpcError}=await supabase.rpc('confirm_trip_driver_candidate',{p_candidate_id:row.id})
   if(rpcError)throw rpcError
   setMessage('Жолоочийн холбоос баталгаажлаа. Цалингийн дүн автоматаар бодогдоогүй.')
   await load()
  }catch(e){setError(e instanceof Error?e.message:'Жолооч холбох үед алдаа гарлаа.')}
  finally{setBusyId(null)}
 }

 const manualAssign=async(row:Row)=>{
  const driverId=selected[row.id]
  const t=trips[row.trip_id]
  if(!driverId){setMessage('Жолооч сонгоно уу.');return}
  if(t?.review_status!=='approved'){setMessage('Эхлээд рейсийг санхүүгээр баталгаажуулна уу.');return}
  setBusyId(row.id);setError('');setMessage('')
  try{
   const {error:rpcError}=await supabase.rpc('assign_unmatched_trip_driver',{p_candidate_id:row.id,p_driver_id:driverId})
   if(rpcError)throw rpcError
   setMessage('Гараар сонгосон жолоочийг рейстэй холболоо.')
   await load()
  }catch(e){setError(e instanceof Error?e.message:'Гараар холбох үед алдаа гарлаа.')}
  finally{setBusyId(null)}
 }

 const reject=async(row:Row)=>{
  setBusyId(row.id);setError('');setMessage('')
  try{
   const {data:{user},error:userError}=await supabase.auth.getUser()
   if(userError)throw userError
   const {error:updateError}=await supabase.from('trip_driver_candidates').update({
    candidate_status:'rejected',reviewed_by:user?.id||null,reviewed_at:new Date().toISOString(),
    review_note:'Санхүүгийн хяналтаар эх мөрийн жолоочийн мэдээллийг ашиглахгүй гэж шийдсэн.'
   }).eq('id',row.id)
   if(updateError)throw updateError
   setMessage('Энэ эх мөрийг холболтоос татгалзлаа.')
   await load()
  }catch(e){setError(e instanceof Error?e.message:'Татгалзах үед алдаа гарлаа.')}
  finally{setBusyId(null)}
 }

 const filters:{id:Filter;label:string;count:number}[]=[
  {id:'suggested',label:'Холбох саналтай',count:stats.suggested},
  {id:'needs_review',label:'Нягтлах',count:stats.needs_review},
  {id:'unmatched',label:'Таараагүй',count:stats.unmatched},
  {id:'confirmed',label:'Холбосон',count:stats.confirmed},
  {id:'rejected',label:'Татгалзсан',count:stats.rejected},
  {id:'all',label:'Бүгд',count:Object.values(stats).reduce((a,b)=>a+b,0)}
 ]

 return <div className="trip-driver-review">
  <div className="trip-driver-review-intro">
   <div className="trip-driver-review-icon"><Users size={21}/></div>
   <div><b>Жолооч – рейсийн холбоос</b><p>Цалингийн Excel-ийн машины дугаар + ачилтын огноогоор олдсон жолоочийн саналыг шалгаж баталгаажуулна.</p></div>
   <button className="finance-refresh" type="button" onClick={()=>void load()} disabled={loading}><RefreshCw size={14}/> Шинэчлэх</button>
  </div>
  <div className="trip-driver-review-stats">
   <div><small>Нэг утгатай санал</small><b>{stats.suggested.toLocaleString('mn-MN')}</b></div>
   <div><small>Нягтлах / олон нэр</small><b>{stats.needs_review.toLocaleString('mn-MN')}</b></div>
   <div><small>Цалингийн мөр таараагүй</small><b>{stats.unmatched.toLocaleString('mn-MN')}</b></div>
   <div><small>Холбосон</small><b>{stats.confirmed.toLocaleString('mn-MN')}</b></div>
  </div>
  <div className="trip-driver-review-notice"><ShieldAlert size={15}/><span>Холбоос нь цалин бодсон эсвэл олгосон гэсэн үг биш. Excel-ийн “Буудал”, “__EMPTY_1”, “__EMPTY_2” дүнгүүдийн утгыг санхүү баталгаажуулах хүртэл цалинг автоматаар тооцохгүй.</span></div>
  <div className="trip-driver-review-toolbar">
   <div className="trip-driver-review-search"><Search size={15}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Рейс, машины дугаар, жолооч хайх..."/></div>
   <div className="trip-driver-review-filters">{filters.map(f=><button key={f.id} type="button" className={filter===f.id?'active':''} onClick={()=>{setFilter(f.id);setPage(0)}}>{f.label}<span>{f.count.toLocaleString('mn-MN')}</span></button>)}</div>
  </div>
  {message&&<div className="finance-feedback success"><CheckCircle2 size={15}/>{message}</div>}
  {error&&<div className="finance-feedback error"><AlertCircle size={15}/>{error}</div>}
  {loading?<div className="finance-loading"><span className="login-spinner"/>Мэдээлэл уншиж байна...</div>:(
   <div className="trip-driver-candidate-list">
    {visibleRows.map(row=>{
     const trip=trips[row.trip_id]||{}
     const approved=trip.review_status==='approved'
     const isBusy=busyId===row.id
     const account=maskAccount(row.source_bank_account_raw)
     const singleSuggestion=row.candidate_status==='suggested'
     const unmatched=row.candidate_status==='unmatched'
     const linkedDriver=drivers.find(d=>d.id===row.driver_id)
     return <article className="trip-driver-candidate" key={row.id}>
      <div className="trip-driver-candidate-main">
       <div className="trip-driver-candidate-trip">
        <b>{clean(trip.trip_code)}</b>
        <small>{clean(trip.vehicle_plate_snapshot||row.source_vehicle_plate)} · {timeLabel(trip.loading_at)}</small>
        <small>Тээврийн хөлс: {nfmt(trip.transport_fee_mnt)}</small>
       </div>
       <div className="trip-driver-candidate-person">
        <b>{clean(row.source_driver_name||linkedDriver?.full_name)}</b>
        <small>{row.source_import_id?'Цалингийн Excel · мөр '+row.source_row_number:'Цалингийн Excel-д яг таарах мөр алга'}</small>
        <small>{row.source_bank_account_raw?account:'Дансны мэдээлэл байхгүй'}</small>
        {row.source_driver_name&&row.source_driver_name.includes('/')&&<small className="trip-driver-flag">Олон хүний нэр нэг мөрөнд байна</small>}
       </div>
       <div className="trip-driver-candidate-meta">
        <span className={'pill '+(approved?'ok':'wait')}>{approved?'Рейс батлагдсан':'Рейс хүлээгдэж буй'}</span>
        <span className={'trip-driver-match-pill '+row.candidate_status}>{statusLabel(row.candidate_status)}</span>
        <small>Мөрийн тохирол: {row.salary_match_count} · {row.trip_match_count}</small>
       </div>
       <div className="trip-driver-candidate-source">
        <small>Эх Excel-ийн дүн (утгыг тусад нь баталгаажуулна)</small>
        <span>Буудал: {nfmt(row.source_amount_3)}</span>
        <span>__EMPTY_1: {nfmt(row.source_amount_1)}</span>
        <span>__EMPTY_2: {nfmt(row.source_amount_2)}</span>
        <span>Урьдчилгаа: {nfmt(row.source_advance)}</span>
       </div>
      </div>
      <div className="trip-driver-candidate-actions">
       {singleSuggestion&&<button type="button" className="finance-approve" disabled={!approved||isBusy} onClick={()=>void confirm(row)}><UserCheck size={14}/>{isBusy?'Холбож байна...':'Жолооч холбох'}</button>}
       {unmatched&&<div className="trip-driver-manual">
        <select value={selected[row.id]||''} onChange={e=>setSelected(v=>({...v,[row.id]:e.target.value}))}>
         <option value="">Жолооч сонгох...</option>
         {drivers.map(d=><option key={d.id} value={d.id}>{d.full_name}</option>)}
        </select>
        <button type="button" className="finance-approve" disabled={!approved||!selected[row.id]||isBusy} onClick={()=>void manualAssign(row)}><Link2 size={14}/> Гараар холбох</button>
       </div>}
       {row.candidate_status==='confirmed'&&<span className="pill ok"><CheckCircle2 size={12}/> {clean(linkedDriver?.full_name||'Холбогдсон')}</span>}
       {row.candidate_status==='needs_review'&&<small className="trip-driver-flag"><AlertCircle size={13}/> Автоматаар холбохгүй — эх мөрийг шалгана</small>}
       {row.candidate_status!=='confirmed'&&row.candidate_status!=='rejected'&&<button type="button" className="finance-reject" disabled={isBusy} onClick={()=>void reject(row)}>Татгалзах</button>}
       {!approved&&<small className="trip-driver-disabled-hint">Рейс батлагдсаны дараа холбож болно.</small>}
      </div>
     </article>
    })}
    {!visibleRows.length&&<div className="empty">Энэ шүүлтүүрт мэдээлэл алга.</div>}
   </div>
  )}
  <div className="trip-driver-review-footer"><span>{total.toLocaleString('mn-MN')} мөр · {Math.min(total,page*PAGE_SIZE+1)}–{Math.min(total,(page+1)*PAGE_SIZE)}</span><div><button disabled={page===0||loading} onClick={()=>setPage(p=>Math.max(0,p-1))}><ChevronLeft size={15}/> Өмнөх</button><b>{page+1}</b><button disabled={(page+1)*PAGE_SIZE>=total||loading} onClick={()=>setPage(p=>p+1)}>Дараах <ChevronRight size={15}/></button></div></div>
 </div>
}
