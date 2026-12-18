import {useCallback,useEffect,useMemo,useState} from 'react'
import {AlertCircle,CheckCircle2,Clock,FileCheck2,RefreshCw,Search,ShieldCheck,Wallet} from 'lucide-react'
import {supabase} from './lib/supabase'

type Row=Record<string,any>
type Line=Row&{driver_name?:string;trip_code?:string;vehicle_plate?:string;route_name?:string;trip_date?:string}
type Summary=Row&{driver_name?:string}

const monthNow=()=>{
 const d=new Date()
 return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')
}
const money=(v:unknown)=>v===null||v===undefined||v===''?'—':new Intl.NumberFormat('mn-MN',{maximumFractionDigits:2}).format(Number(v))+' ₮'
const n=(v:unknown)=>Number(v)||0
const statusText=(v:string)=>v==='approved'?'Баталсан':v==='missing_amount'?'Дүн дутуу':v==='rejected'?'Хассан':'Нягтлах'
const monthFirst=(m:string)=>m+'-01'

export default function PayrollWorkspace(){
 const [month,setMonth]=useState(monthNow())
 const [period,setPeriod]=useState<Row|null>(null)
 const [lines,setLines]=useState<Line[]>([])
 const [summaries,setSummaries]=useState<Summary[]>([])
 const [waitingFinance,setWaitingFinance]=useState(0)
 const [waitingFinanceMonth,setWaitingFinanceMonth]=useState(0)
 const [approvedWithoutDriver,setApprovedWithoutDriver]=useState(0)
 const [eligibleCount,setEligibleCount]=useState(0)
 const [amounts,setAmounts]=useState<Record<string,string>>({})
 const [search,setSearch]=useState('')
 const [filter,setFilter]=useState<'all'|'needs_review'|'missing_amount'|'approved'|'rejected'>('all')
 const [loading,setLoading]=useState(true)
 const [preparing,setPreparing]=useState(false)
 const [busyId,setBusyId]=useState<string|null>(null)
 const [error,setError]=useState('')
 const [message,setMessage]=useState('')

 const load=useCallback(async()=>{
  setLoading(true);setError('')
  try{
   const from=monthFirst(month)
   const [periodRes,eligibleRes,waitingRes,unassignedRes]=await Promise.all([
    supabase.from('payroll_periods').select('*').eq('period_month',from).maybeSingle(),
    supabase.from('payroll_eligible_trip_driver_assignments').select('trip_id',{count:'exact',head:true}).eq('payroll_month',from),
    supabase.from('trip_driver_candidates').select('id,trip_id,source_date,candidate_status',{count:'exact',head:true}).eq('candidate_status','confirmed'),
    supabase.from('payroll_approved_trips_missing_driver').select('trip_id',{count:'exact',head:true})
   ])
   if(periodRes.error)throw periodRes.error
   if(eligibleRes.error)throw eligibleRes.error
   if(waitingRes.error)throw waitingRes.error
   if(unassignedRes.error)throw unassignedRes.error
   setPeriod(periodRes.data||null)
   setEligibleCount(eligibleRes.count||0)
   setApprovedWithoutDriver(unassignedRes.count||0)

   let waitingMonth=0
   let waitingTotal=0
   const {data:confirmedCandidates,error:confirmedError}=await supabase.from('trip_driver_candidates')
    .select('id,trip_id,source_date,candidate_status').eq('candidate_status','confirmed')
   if(confirmedError)throw confirmedError
   const confirmed=confirmedCandidates||[]
   const tripIds=[...new Set(confirmed.map((x:Row)=>x.trip_id).filter(Boolean))]
   if(tripIds.length){
    const {data:pendingTrips,error:pendingError}=await supabase.from('transport_trips').select('id,review_status,loading_at,unloading_at,accounting_period').in('id',tripIds)
    if(pendingError)throw pendingError
    const byId=new Map((pendingTrips||[]).map((t:Row)=>[t.id,t]))
    for(const c of confirmed){
     const t=byId.get(c.trip_id)
     if(t&&t.review_status==='approved')continue
     waitingTotal++
     const date=String(t?.accounting_period||t?.unloading_at||t?.loading_at||c.source_date||'').slice(0,7)
     if(date===month)waitingMonth++
    }
   }
   setWaitingFinanceMonth(waitingMonth)
   setWaitingFinance(waitingTotal)

   if(!periodRes.data){
    setLines([]);setSummaries([]);setAmounts({})
   }else{
    const [lineRes,summaryRes]=await Promise.all([
     supabase.from('payroll_trip_lines').select('*').eq('payroll_period_id',periodRes.data.id).order('created_at',{ascending:false}),
     supabase.from('payroll_items').select('*').eq('payroll_period_id',periodRes.data.id)
    ])
    if(lineRes.error)throw lineRes.error
    if(summaryRes.error)throw summaryRes.error
    const sourceLines=(lineRes.data||[]) as Line[]
    const driverIds=[...new Set(sourceLines.map(x=>x.driver_id).filter(Boolean))]
    const tripIdsForLines=[...new Set(sourceLines.map(x=>x.trip_id).filter(Boolean))]
    const [driverRes,tripRes]=await Promise.all([
     driverIds.length?supabase.from('fleet_drivers').select('id,full_name').in('id',driverIds):Promise.resolve({data:[],error:null} as any),
     tripIdsForLines.length?supabase.from('transport_trips').select('id,trip_code,vehicle_plate_snapshot,route_name,loading_at,unloading_at,review_status').in('id',tripIdsForLines):Promise.resolve({data:[],error:null} as any)
    ])
    if(driverRes.error)throw driverRes.error
    if(tripRes.error)throw tripRes.error
    const driverMap=new Map<string,string>((driverRes.data||[]).map((x:Row)=>[String(x.id),String(x.full_name)] as [string,string]))
    const tripMap=new Map<string,Row>((tripRes.data||[]).map((x:Row)=>[String(x.id),x] as [string,Row]))
    const enriched:Line[]=sourceLines.map(x=>{
     const t=tripMap.get(x.trip_id)||{}
     return {...x,driver_name:driverMap.get(x.driver_id)||'—',trip_code:t.trip_code||'—',
      vehicle_plate:t.vehicle_plate_snapshot||'—',route_name:t.route_name||'—',trip_date:t.unloading_at||t.loading_at}
    })
    setLines(enriched)
    const summaryRows:Summary[]=(summaryRes.data||[]).map((x:Row)=>({...x,driver_name:driverMap.get(String(x.driver_id))||'—'}))
    setSummaries(summaryRows)
    setAmounts(Object.fromEntries(enriched.map(x=>[x.id,String(x.approved_salary_amount_mnt??x.source_salary_amount_mnt??'')])))
   }
  }catch(e){
   setError(e instanceof Error?e.message:'Сарын цалинг татахад алдаа гарлаа.')
   setLines([]);setSummaries([]);setPeriod(null);setEligibleCount(0)
  }finally{setLoading(false)}
 },[month])

 useEffect(()=>{void load()},[load])

 const prepare=async()=>{
  setPreparing(true);setError('');setMessage('')
  try{
   const {error:rpcError}=await supabase.rpc('prepare_payroll_period',{p_period_month:monthFirst(month)})
   if(rpcError)throw rpcError
   setMessage('Сарын цалингийн ноорог үүсгэлээ. Батлагдсан рейс, холбогдсон жолоочийн мөрүүдийг татлаа.')
   await load()
  }catch(e){setError(e instanceof Error?e.message:'Сарын ноорог үүсгэхэд алдаа гарлаа.')}
  finally{setPreparing(false)}
 }

 const approve=async(line:Line)=>{
  const salary=Number(String(amounts[line.id]??'').replace(/,/g,'').trim())
  if(!Number.isFinite(salary)||salary<=0){setError('Цалингийн дүнг 0-ээс их зөв оруулна уу.');return}
  setBusyId(line.id);setError('');setMessage('')
  try{
   const {error:rpcError}=await supabase.rpc('approve_payroll_trip_line',{
    p_payroll_trip_line_id:line.id,
    p_salary_amount_mnt:salary
   })
   if(rpcError)throw rpcError
   setMessage('Рейсийн цалингийн дүнг баталгаажууллаа.')
   await load()
  }catch(e){setError(e instanceof Error?e.message:'Цалингийн мөр батлахад алдаа гарлаа.')}
  finally{setBusyId(null)}
 }

 const visibleLines=useMemo(()=>{
  const q=search.trim().toLocaleLowerCase('mn-MN')
  return lines.filter(row=>{
   const statusOk=filter==='all'||row.line_status===filter
   const textOk=!q||[row.trip_code,row.vehicle_plate,row.driver_name,row.route_name,row.source_snapshot?.source_row_number].map(x=>String(x??'')).join(' ').toLocaleLowerCase('mn-MN').includes(q)
   return statusOk&&textOk
  })
 },[lines,search,filter])

 const approvedTotal=lines.filter(x=>x.line_status==='approved').reduce((s,x)=>s+n(x.approved_salary_amount_mnt),0)
 const needsReview=lines.filter(x=>x.line_status==='needs_review').length
 const missingAmount=lines.filter(x=>x.line_status==='missing_amount').length
 const readyCount=lines.filter(x=>x.line_status==='approved').length

 return <div className="payroll-workspace">
  <div className="payroll-workspace-head">
   <div className="payroll-workspace-icon"><Wallet size={21}/></div>
   <div><h2>Сарын цалингийн тооцоо</h2><p>Зөвхөн санхүүгээр батлагдсан рейс, баталгаатай жолоочийн холбоосоос сарын ноорог үүсгэнэ.</p></div>
   <button type="button" className="finance-refresh" onClick={()=>void load()} disabled={loading||preparing}><RefreshCw size={14}/> Шинэчлэх</button>
  </div>

  <div className="payroll-period-toolbar">
   <label>Тооцох сар<input type="month" value={month} onChange={e=>setMonth(e.target.value)}/></label>
   <div className="payroll-period-status">
    <span className={'pill '+(period?.status==='approved'?'ok':'wait')}>{period?period.status==='approved'?'Баталсан':period.status==='paid'?'Олгосон':period.status==='locked'?'Түгжсэн':'Ноорог':'Ноорог үүсгээгүй'}</span>
    <small>Валют: MNT · төгрөг</small>
   </div>
   <button type="button" className="primary" onClick={()=>void prepare()} disabled={preparing||loading||(!!period&&period.status!=='draft')}>
    <FileCheck2 size={15}/>{preparing?'Бэлтгэж байна...':period?'Ноорог шинэчлэх':'Сарын ноорог үүсгэх'}
   </button>
  </div>

  <div className="payroll-workspace-kpis">
   <div><small>Санхүүгээр батлагдсан, жолоочтой рейс</small><b>{eligibleCount.toLocaleString('mn-MN')}</b></div>
   <div><small>Батлагдсан ч жолооч холбоогүй</small><b>{approvedWithoutDriver.toLocaleString('mn-MN')}</b></div>
   <div><small>Жолоочийн холбоос баталсан, санхүү хүлээж буй</small><b>{waitingFinance.toLocaleString('mn-MN')}</b></div>
   <div><small>Цалингийн мөр баталсан</small><b>{readyCount.toLocaleString('mn-MN')}</b></div>
   <div><small>Цалин нягтлах / дүн дутуу</small><b>{(needsReview+missingAmount).toLocaleString('mn-MN')}</b></div>
   <div className="total"><small>Баталсан цалингийн нийлбэр</small><b>{money(approvedTotal)}</b></div>
  </div>

  <div className="payroll-workspace-notice">
   <ShieldCheck size={16}/>
   <span>Эх Excel-ийн “Бодогдсон цалин” ({'__EMPTY_2'}) нь санал болгосон эх дүн. Санхүү хүн мөр бүрийг нягталж батлах хүртэл цалинд орохгүй. “Урьдчилгаа” нь одоогоор лавлах мэдээлэл бөгөөд автоматаар хасагдахгүй.</span>
  </div>

  {approvedWithoutDriver>0&&<div className="payroll-workspace-pending"><Clock size={15}/><span>Санхүүгээр батлагдсан боловч идэвхтэй жолооч холбоогүй рейс: <b>{approvedWithoutDriver.toLocaleString('mn-MN')}</b>. “Жолоочийн холбоос” таб дээр холбоно уу.</span></div>}
  {waitingFinance>0&&<div className="payroll-workspace-pending"><Clock size={15}/><span>Жолооч холбогдсон боловч санхүүгийн баталгааг хүлээж буй рейс: <b>{waitingFinance.toLocaleString('mn-MN')}</b>. Эдгээр рейс батлагдсаны дараа сарын цалингийн жагсаалтад орно.</span></div>}
  {waitingFinanceMonth>0&&<div className="payroll-workspace-pending"><Clock size={15}/><span>Сонгосон сард санхүүгийн баталгаа хүлээж буй жолоочтой рейс: <b>{waitingFinanceMonth}</b>.</span></div>}
  {message&&<div className="finance-feedback success"><CheckCircle2 size={15}/>{message}</div>}
  {error&&<div className="finance-feedback error"><AlertCircle size={15}/>{error}</div>}

  {loading?<div className="finance-loading"><span className="login-spinner"/>Цалингийн мэдээлэл уншиж байна...</div>:!period?
   <div className="payroll-workspace-empty"><FileCheck2 size={24}/><b>Энэ сард цалингийн ноорог үүсгээгүй байна.</b><span>“Сарын ноорог үүсгэх” товчоор санхүүгээр батлагдсан рейсүүдийг татна.</span></div>
   :<>
    <div className="payroll-lines-toolbar">
     <div className="finance-review-search"><Search size={15}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Рейс, машины дугаар, жолооч хайх..."/></div>
     <select value={filter} onChange={e=>setFilter(e.target.value as any)}>
      <option value="all">Бүх төлөв</option><option value="needs_review">Нягтлах</option><option value="missing_amount">Дүн дутуу</option><option value="approved">Баталсан</option><option value="rejected">Хассан</option>
     </select>
    </div>
    <div className="table-scroll">
     <table className="payroll-lines-table">
      <thead><tr><th>РЕЙС · ОГНОО</th><th>МАШИН · ЧИГЛЭЛ</th><th>ЖОЛООЧ</th><th>ЭХ EXCEL-ИЙН ЦАЛИН</th><th>УРЬДЧИЛГАА · ЛАВЛАХ</th><th>БАТЛАХ ДҮН (₮)</th><th>ТӨЛӨВ</th></tr></thead>
      <tbody>{visibleLines.map(line=><tr key={line.id}>
       <td><b>{line.trip_code}</b><small>{line.trip_date?new Date(line.trip_date).toLocaleDateString('mn-MN'):'—'} · Excel мөр {line.source_snapshot?.source_row_number||'—'}</small></td>
       <td><b>{line.vehicle_plate}</b><small>{line.route_name}</small></td>
       <td>{line.driver_name}</td>
       <td><b>{money(line.source_salary_amount_mnt)}</b></td>
       <td>{money(line.source_advance_reference_mnt)}</td>
       <td>{line.line_status==='approved'?<b>{money(line.approved_salary_amount_mnt)}</b>:<div className="payroll-amount-input"><input type="number" min="1" step="0.01" value={amounts[line.id]||''} onChange={e=>setAmounts(v=>({...v,[line.id]:e.target.value}))} placeholder="Цалингийн дүн"/><button type="button" className="finance-approve" disabled={busyId===line.id||period.status!=='draft'} onClick={()=>void approve(line)}>{busyId===line.id?'...':'Батлах'}</button></div>}</td>
       <td><span className={'pill '+(line.line_status==='approved'?'ok':line.line_status==='missing_amount'?'danger':'wait')}>{statusText(line.line_status)}</span></td>
      </tr>)}</tbody>
     </table>
     {!visibleLines.length&&<p className="empty">Энэ шүүлтүүрт цалингийн мөр алга.</p>}
    </div>

    {summaries.length>0&&<section className="payroll-summary">
     <h3>Жолоочоор нэгтгэсэн дүн</h3>
     <div className="table-scroll"><table><thead><tr><th>ЖОЛООЧ</th><th>БАТАЛСАН РЕЙСИЙН ЦАЛИН</th><th>УРЬДЧИЛГАА</th><th>БУСАД СУУТГАЛ</th><th>ҮЛДЭГДЭЛ</th></tr></thead>
      <tbody>{summaries.map(row=><tr key={row.id}><td>{row.driver_name}</td><td>{money(row.trip_income_mnt)}</td><td>{money(row.advances_mnt)}</td><td>{money(n(row.fuel_deduction_mnt)+n(row.other_deductions_mnt))}</td><td><b>{money(row.net_pay_mnt)}</b></td></tr>)}</tbody>
     </table></div>
    </section>}
   </>}
  <div className="payroll-workspace-footnote">Одоохондоо зөвхөн рейс тус бүрийн цалинг баталгаажуулж байна. Урьдчилгаа, түлшний суутгал, бусад суутгалын эх үүсвэрийг санхүүгээр нягталсны дараа нэгтгэнэ. Сарын цалинг батлах, олгосон төлөвт шилжүүлэх үйлдлийг дараагийн шатанд нээнэ.</div>
 </div>
}
