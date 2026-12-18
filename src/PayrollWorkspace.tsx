import {useCallback,useEffect,useMemo,useState} from 'react'
import {AlertCircle,CheckCircle2,Clock,FileCheck2,RefreshCw,Search,ShieldCheck,Wallet,Receipt,HandCoins,Fuel,PlusCircle,Check} from 'lucide-react'
import {supabase} from './lib/supabase'

type Row=Record<string,any>
type Line=Row&{driver_name?:string;trip_code?:string;vehicle_plate?:string;route_name?:string;trip_date?:string}
type Driver=Row&{id:string;full_name:string}
type Tab='salary'|'deductions'|'payments'
type DeductionFilter='all'|'advance'|'fuel'|'other'
type PaymentDraft={amount:string;date:string;method:'bank_transfer'|'cash';reference:string;note:string}

const monthNow=()=>{const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')}
const monthFirst=(m:string)=>m+'-01'
const money=(v:unknown)=>v===null||v===undefined||v===''?'—':new Intl.NumberFormat('mn-MN',{maximumFractionDigits:2}).format(Number(v))+' ₮'
const n=(v:unknown)=>Number(v)||0
const statusText=(v:string)=>({
 approved:'Баталсан',missing_amount:'Дүн дутуу',rejected:'Хассан',needs_review:'Нягтлах',
 duplicate_review:'Давхардал нягтлах',historical_settled:'Түүхэн хаалттай',not_payroll:'Цалингаас хасахгүй',
 unpaid:'Олгоогүй',partial:'Хэсэгчлэн олгосон',paid:'Бүрэн олгосон'
} as Record<string,string>)[v]||v
const deductionText=(v:string)=>v==='advance'?'Урьдчилгаа':v==='fuel'?'Түлш':'Бусад суутгал'
const dateToday=()=>new Date().toISOString().slice(0,10)

export default function PayrollWorkspace(){
 const [month,setMonth]=useState(monthNow())
 const [period,setPeriod]=useState<Row|null>(null)
 const [closure,setClosure]=useState<Row|null>(null)
 const [lines,setLines]=useState<Line[]>([])
 const [deductions,setDeductions]=useState<Row[]>([])
 const [sourceExceptions,setSourceExceptions]=useState<Row[]>([])
 const [selectedDeductionDrivers,setSelectedDeductionDrivers]=useState<Record<string,string>>({})
 const [summaries,setSummaries]=useState<Row[]>([])
 const [payments,setPayments]=useState<Row[]>([])
 const [drivers,setDrivers]=useState<Driver[]>([])
 const [eligibleCount,setEligibleCount]=useState(0)
 const [waitingFinance,setWaitingFinance]=useState(0)
 const [approvedWithoutDriver,setApprovedWithoutDriver]=useState(0)
 const [amounts,setAmounts]=useState<Record<string,string>>({})
 const [deductionNotes,setDeductionNotes]=useState<Record<string,string>>({})
 const [paymentDrafts,setPaymentDrafts]=useState<Record<string,PaymentDraft>>({})
 const [manualDriver,setManualDriver]=useState('')
 const [manualAmount,setManualAmount]=useState('')
 const [manualDesc,setManualDesc]=useState('')
 const [manualEvidence,setManualEvidence]=useState('')
 const [query,setQuery]=useState('')
 const [lineFilter,setLineFilter]=useState('all')
 const [deductionFilter,setDeductionFilter]=useState<DeductionFilter>('all')
 const [tab,setTab]=useState<Tab>('salary')
 const [loading,setLoading]=useState(true)
 const [busy,setBusy]=useState(false)
 const [busyId,setBusyId]=useState<string|null>(null)
 const [error,setError]=useState('')
 const [message,setMessage]=useState('')

 const load=useCallback(async()=>{
  setLoading(true);setError('')
  try{
   const from=monthFirst(month)
   const [periodRes,closureRes,eligibleRes,missingRes,driverRes,deductionRes,exceptionRes,confirmedRes]=await Promise.all([
    supabase.from('payroll_periods').select('*').eq('period_month',from).maybeSingle(),
    supabase.from('payroll_history_closures').select('*').eq('period_month',from).maybeSingle(),
    supabase.from('payroll_eligible_trip_driver_assignments').select('trip_id',{count:'exact',head:true}).eq('payroll_month',from),
    supabase.from('payroll_approved_trips_missing_driver').select('trip_id',{count:'exact',head:true}),
    supabase.from('fleet_drivers').select('id,full_name,bank_account,active').eq('active',true).order('full_name'),
    supabase.from('payroll_deduction_lines').select('*').eq('period_month',from).order('occurred_at',{ascending:false}),
    supabase.from('payroll_source_exceptions').select('*').eq('status','needs_review').order('source_row_number'),
    supabase.from('trip_driver_candidates').select('id,trip_id,source_date',{count:'exact',head:true}).eq('candidate_status','confirmed')
   ])
   for(const r of [periodRes,closureRes,eligibleRes,missingRes,driverRes,deductionRes,exceptionRes,confirmedRes])if(r.error)throw r.error
   setPeriod(periodRes.data||null);setClosure(closureRes.data||null)
   setEligibleCount(eligibleRes.count||0);setApprovedWithoutDriver(missingRes.count||0)
   setDrivers((driverRes.data||[]) as Driver[])
   setDeductions(deductionRes.data||[])
   setSourceExceptions(exceptionRes.data||[])

   const {data:confirmedRows,error:confirmedError}=await supabase.from('trip_driver_candidates')
    .select('id,trip_id,source_date').eq('candidate_status','confirmed')
   if(confirmedError)throw confirmedError
   const confirmed=confirmedRows||[]
   const tripIds=[...new Set(confirmed.map((x:Row)=>x.trip_id).filter(Boolean))]
   let waitingTotal=0
   if(tripIds.length){
    const {data:tripStatuses,error:tripError}=await supabase.from('transport_trips')
     .select('id,review_status,loading_at,unloading_at,accounting_period').in('id',tripIds)
    if(tripError)throw tripError
    const byId=new Map<string,Row>((tripStatuses||[]).map((t:Row)=>[String(t.id),t] as [string,Row]))
    for(const c of confirmed){
     const t=byId.get(String(c.trip_id))
     if(t?.review_status==='approved')continue
     waitingTotal++
    }
   }
   setWaitingFinance(waitingTotal)

   if(!periodRes.data){
    setLines([]);setSummaries([]);setPayments([]);setAmounts({})
   }else{
    const [lineRes,summaryRes,paymentRes]=await Promise.all([
     supabase.from('payroll_trip_lines').select('*').eq('payroll_period_id',periodRes.data.id).order('created_at',{ascending:false}),
     supabase.from('payroll_items').select('*').eq('payroll_period_id',periodRes.data.id),
     supabase.from('payroll_payment_records').select('*').eq('payroll_period_id',periodRes.data.id).order('payment_date',{ascending:false})
    ])
    for(const r of [lineRes,summaryRes,paymentRes])if(r.error)throw r.error
    const sourceLines=(lineRes.data||[]) as Line[]
    const driverIds=[...new Set(sourceLines.map(x=>String(x.driver_id)).filter(Boolean))]
    const tripIdsForLines=[...new Set(sourceLines.map(x=>String(x.trip_id)).filter(Boolean))]
    const [lineDrivers,lineTrips]=await Promise.all([
     driverIds.length?supabase.from('fleet_drivers').select('id,full_name').in('id',driverIds):Promise.resolve({data:[],error:null} as any),
     tripIdsForLines.length?supabase.from('transport_trips').select('id,trip_code,vehicle_plate_snapshot,route_name,loading_at,unloading_at').in('id',tripIdsForLines):Promise.resolve({data:[],error:null} as any)
    ])
    if(lineDrivers.error)throw lineDrivers.error
    if(lineTrips.error)throw lineTrips.error
    const nameMap=new Map<string,string>((lineDrivers.data||[]).map((d:Row)=>[String(d.id),String(d.full_name)] as [string,string]))
    const tripMap=new Map<string,Row>((lineTrips.data||[]).map((t:Row)=>[String(t.id),t] as [string,Row]))
    const enriched:Line[]=sourceLines.map(line=>{
     const t=tripMap.get(String(line.trip_id))||{}
     return {...line,driver_name:nameMap.get(String(line.driver_id))||'—',trip_code:t.trip_code||'—',
      vehicle_plate:t.vehicle_plate_snapshot||'—',route_name:t.route_name||'—',trip_date:t.unloading_at||t.loading_at}
    })
    setLines(enriched)
    setSummaries((summaryRes.data||[]).map((x:Row)=>({...x,driver_name:nameMap.get(String(x.driver_id))||'—'})))
    setPayments(paymentRes.data||[])
    setAmounts(Object.fromEntries(enriched.map(x=>[x.id,String(x.approved_salary_amount_mnt??x.source_salary_amount_mnt??'')])))
   }
   setDeductionNotes({});setSelectedDeductionDrivers({})
  }catch(e){
   setError(e instanceof Error?e.message:'Цалингийн мэдээлэл татахад алдаа гарлаа.')
   setLines([]);setDeductions([]);setSummaries([]);setPayments([]);setPeriod(null);setEligibleCount(0)
  }finally{setLoading(false)}
 },[month])

 useEffect(()=>{void load()},[load])

 const prepare=async()=>{
  if(closure){setError('Энэ сар түүхэн хаалттай байна. Дахин цалин үүсгэхгүй.');return}
  setBusy(true);setError('');setMessage('')
  try{
   const {error:rpcError}=await supabase.rpc('prepare_payroll_period',{p_period_month:monthFirst(month)})
   if(rpcError)throw rpcError
   setMessage('Сарын цалингийн ноорог бэлэн боллоо. Батлагдсан рейс, холбогдсон жолоочийн мөрүүд орлоо.')
   await load()
  }catch(e){setError(e instanceof Error?e.message:'Сарын ноорог үүсгэхэд алдаа гарлаа.')}
  finally{setBusy(false)}
 }

 const approveSalary=async(line:Line)=>{
  const salary=Number(String(amounts[line.id]??'').replace(/,/g,'').trim())
  if(!Number.isFinite(salary)||salary<=0){setError('Цалингийн дүнг 0-ээс их зөв оруулна уу.');return}
  setBusyId(line.id);setError('');setMessage('')
  try{
   const {error:rpcError}=await supabase.rpc('approve_payroll_trip_line',{p_payroll_trip_line_id:line.id,p_salary_amount_mnt:salary})
   if(rpcError)throw rpcError
   setMessage('Рейсийн цалингийн дүн баталгаажлаа.')
   await load()
  }catch(e){setError(e instanceof Error?e.message:'Цалингийн мөр батлахад алдаа гарлаа.')}
  finally{setBusyId(null)}
 }

 const decideDeduction=async(row:Row,action:'approve'|'reject'|'exclude')=>{
  const note=(deductionNotes[row.id]||'').trim()
  if((row.deduction_type==='fuel'||action!=='approve')&&!note){setError(action==='exclude'?'Цалингаас хасахгүй шалтгаан бичнэ үү.':'Санхүүгийн тайлбар шаардлагатай.');return}
  setBusyId(row.id);setError('');setMessage('')
  try{
   const fn=action==='approve'?'approve_payroll_deduction':action==='reject'?'reject_payroll_deduction':'exclude_payroll_deduction'
   const args=action==='approve'?{p_deduction_id:row.id,p_note:note||null}:{p_deduction_id:row.id,p_note:note}
   const {error:rpcError}=await supabase.rpc(fn,args)
   if(rpcError)throw rpcError
   setMessage(action==='approve'?'Суутгал баталгаажлаа. Сарын цалинг батлахад л хасагдана.':action==='exclude'?'Энэ зардлыг жолоочийн цалингаас хасахгүй гэж ангиллаа.':'Суутгалд татгалзсан төлөв бүртгэлээ.')
   await load()
  }catch(e){setError(e instanceof Error?e.message:'Суутгал шийдвэрлэхэд алдаа гарлаа.')}
  finally{setBusyId(null)}
 }

 const linkDeductionDriver=async(row:Row)=>{
  const driverId=selectedDeductionDrivers[row.id]
  if(!driverId){setError('Жолооч сонгоно уу.');return}
  setBusyId(row.id);setError('');setMessage('')
  try{
   const {error:rpcError}=await supabase.rpc('link_payroll_deduction_driver',{p_deduction_id:row.id,p_driver_id:driverId})
   if(rpcError)throw rpcError
   setMessage('Эх суутгалын мөрийг сонгосон жолоочтой аудиттай холболоо.')
   await load()
  }catch(e){setError(e instanceof Error?e.message:'Жолооч холбох үед алдаа гарлаа.')}
  finally{setBusyId(null)}
 }

 const approvePeriod=async()=>{
  if(!period)return
  setBusy(true);setError('');setMessage('')
  try{
   const {error:rpcError}=await supabase.rpc('approve_payroll_period',{p_payroll_period_id:period.id})
   if(rpcError)throw rpcError
   setMessage('Сарын цалин, зөвшөөрсөн суутгалуудтайгаа хамт баталгаажлаа. Одоо бодит олголтыг тусад нь бүртгэнэ.')
   await load();setTab('payments')
  }catch(e){setError(e instanceof Error?e.message:'Сарын цалин батлахад алдаа гарлаа.')}
  finally{setBusy(false)}
 }

 const addOther=async()=>{
  const amount=Number(manualAmount)
  if(!manualDriver||!Number.isFinite(amount)||amount<=0||!manualDesc.trim()||!manualEvidence.trim()){
   setError('Жолооч, дүн, тайлбар, эх баримтын дугаар бүгд шаардлагатай.');return
  }
  setBusy(true);setError('');setMessage('')
  try{
   const {data:{user},error:userError}=await supabase.auth.getUser()
   if(userError)throw userError
   const {error:insertError}=await supabase.from('payroll_deduction_lines').insert({
    period_month:monthFirst(month),driver_id:manualDriver,deduction_type:'other',amount_mnt:amount,
    description:manualDesc.trim(),evidence_reference:manualEvidence.trim(),status:'needs_review',
    created_by:user?.id||null,review_note:'Гараар оруулсан; санхүү баталсны дараа цалингаас хасна.'
   })
   if(insertError)throw insertError
   setManualDriver('');setManualAmount('');setManualDesc('');setManualEvidence('')
   setMessage('Бусад суутгалын ноорог нэмэгдлээ. Баталгаажтал цалингаас хасагдахгүй.')
   await load()
  }catch(e){setError(e instanceof Error?e.message:'Суутгал нэмэхэд алдаа гарлаа.')}
  finally{setBusy(false)}
 }

 const pay=async(driverId:string,net:number)=>{
  if(!period){setError('Сарын цалингийн мэдээлэл олдсонгүй.');return}
  const d=paymentDrafts[driverId]||{amount:String(net),date:dateToday(),method:'bank_transfer' as const,reference:'',note:''}
  const amount=Number(d.amount)
  if(!Number.isFinite(amount)||amount<=0||!d.date){setError('Олголтын огноо, дүнг зөв оруулна уу.');return}
  if(d.method==='bank_transfer'&&!d.reference.trim()){setError('Банкны гүйлгээний дугаар шаардлагатай.');return}
  if(d.method==='cash'&&!d.note.trim()){setError('Бэлэн олголтын баримт/тайлбар шаардлагатай.');return}
  setBusyId(driverId);setError('');setMessage('')
  try{
   const {error:rpcError}=await supabase.rpc('record_payroll_payment',{
    p_payroll_period_id:period.id,p_driver_id:driverId,p_amount_mnt:amount,p_payment_date:d.date,
    p_payment_method:d.method,p_bank_reference:d.method==='bank_transfer'?d.reference.trim():null,
    p_evidence_note:d.method==='cash'?d.note.trim():d.note.trim()||null
   })
   if(rpcError)throw rpcError
   setMessage('Олголтын бүртгэл хадгалагдлаа. Энэ нь таны банк/кассаар бодитоор шилжүүлсэн гүйлгээний бүртгэл юм.')
   await load()
  }catch(e){setError(e instanceof Error?e.message:'Олголт бүртгэхэд алдаа гарлаа.')}
  finally{setBusyId(null)}
 }

 const visibleLines=useMemo(()=>{
  const q=query.trim().toLocaleLowerCase('mn-MN')
  return lines.filter(row=>{
   const statusOk=lineFilter==='all'||row.line_status===lineFilter
   const textOk=!q||[row.trip_code,row.vehicle_plate,row.driver_name,row.route_name,row.source_snapshot?.source_row_number].map(x=>String(x??'')).join(' ').toLocaleLowerCase('mn-MN').includes(q)
   return statusOk&&textOk
  })
 },[lines,query,lineFilter])

 const visibleDeductions=useMemo(()=>{
  const q=query.trim().toLocaleLowerCase('mn-MN')
  return deductions.filter(row=>{
   const typeOk=deductionFilter==='all'||row.deduction_type===deductionFilter
   const textOk=!q||[row.source_driver_name,row.vehicle_plate_snapshot,row.source_file,row.source_row_number,row.description,row.evidence_reference].map(x=>String(x??'')).join(' ').toLocaleLowerCase('mn-MN').includes(q)
   return typeOk&&textOk
  })
 },[deductions,query,deductionFilter])

 const approvedGross=lines.filter(x=>x.line_status==='approved').reduce((s,x)=>s+n(x.approved_salary_amount_mnt),0)
 const pendingSalary=lines.filter(x=>['needs_review','missing_amount'].includes(x.line_status)).length
 const approvedDeduction=deductions.filter(x=>x.status==='approved').reduce((s,x)=>s+n(x.amount_mnt),0)
 const pendingDeduction=deductions.filter(x=>['needs_review','duplicate_review'].includes(x.status)).length
 const totalPaid=summaries.reduce((s,x)=>s+n(x.paid_amount_mnt),0)
 const remaining=summaries.reduce((s,x)=>s+n(x.balance_due_mnt),0)
 const draft=period?.status==='draft'
 const closed=!!closure
 const canPrepare=!closed&&(!period||draft)
 const historyNote=closure?.note||'2026 оны 10-р сараас өмнөх жолоочийн тооцоог удирдлагын мэдээллээр хаасан. Банкны баримтаар нэг бүрчлэн баталгаажаагүй.'

 return <div className="payroll-workspace">
  <div className="payroll-workspace-head">
   <div className="payroll-workspace-icon"><Wallet size={21}/></div>
   <div><h2>Жолоочийн цалин · Суутгал · Олголт</h2><p>Рейсийн баталгаажсан цалин, тусдаа суутгал, бодит олголтыг эх баримтаар хянана.</p></div>
   <button type="button" className="finance-refresh" onClick={()=>void load()} disabled={loading||busy}><RefreshCw size={14}/> Шинэчлэх</button>
  </div>

  <div className="payroll-period-toolbar">
   <label>Тооцох сар<input type="month" value={month} onChange={e=>setMonth(e.target.value)}/></label>
   <div className="payroll-period-status">
    <span className={'pill '+(closed?'ok':period?.status==='paid'?'ok':period?.status==='approved'?'ok':'wait')}>{closed?'Түүхэн хаалт':period?statusText(period.status):'Ноорог үүсгээгүй'}</span>
    <small>Валют: MNT · төгрөг</small>
   </div>
   <button type="button" className="primary" onClick={()=>void prepare()} disabled={!canPrepare||busy||loading}>
    <FileCheck2 size={15}/>{busy?'Боловсруулж байна...':period?'Ноорог шинэчлэх':'Сарын ноорог үүсгэх'}
   </button>
  </div>

  {closed&&<div className="payroll-workspace-history"><ShieldCheck size={17}/><span><b>Түүхэн хаалттай · 2026 оны 10-р сараас өмнөх сар</b><br/>{historyNote}<br/><small>Дахин суутгах болон дахин олголт үүсгэхгүй. Банкны хуулгаар тулгасан төлөв биш.</small></span></div>}

  <div className="payroll-workspace-kpis">
   <div><small>Санхүүгээр батлагдсан, жолоочтой рейс</small><b>{eligibleCount.toLocaleString('mn-MN')}</b></div>
   <div><small>Батлагдсан ч жолооч холбоогүй</small><b>{approvedWithoutDriver.toLocaleString('mn-MN')}</b></div>
   <div><small>Жолооч холбоотой, санхүү хүлээж буй</small><b>{waitingFinance.toLocaleString('mn-MN')}</b></div>
   <div><small>Баталсан үндсэн цалин</small><b>{money(approvedGross)}</b></div>
   <div><small>Суутгал нягтлах мөр</small><b>{pendingDeduction.toLocaleString('mn-MN')}</b></div>
   <div className="total"><small>Олголтын үлдэгдэл</small><b>{money(remaining)}</b></div>
  </div>

  <div className="payroll-workspace-notice"><ShieldCheck size={16}/><span>Эх Excel-ийн “Бодогдсон цалин” багана ихэнх мөрөнд хоосон. Иймээс __EMPTY_2-г зөвхөн эх Excel-ийн санал болгосон дүн гэж харуулна; санхүү хүн тус бүрээр батална. Урьдчилгаа, түлш, бусад зардлыг мөн тусад нь шалгаж зөвшөөрсний дараа хасна.</span></div>
  {approvedWithoutDriver>0&&<div className="payroll-workspace-pending"><Clock size={15}/><span>Санхүүгээр батлагдсан боловч жолооч холбоогүй рейс: <b>{approvedWithoutDriver.toLocaleString('mn-MN')}</b>.</span></div>}
  {waitingFinance>0&&<div className="payroll-workspace-pending"><Clock size={15}/><span>Жолооч холбогдсон боловч санхүүгийн баталгааг хүлээж буй рейс: <b>{waitingFinance.toLocaleString('mn-MN')}</b>.</span></div>}
  {message&&<div className="finance-feedback success"><CheckCircle2 size={15}/>{message}</div>}
  {error&&<div className="finance-feedback error"><AlertCircle size={15}/>{error}</div>}

  <div className="payroll-flow-tabs">
   <button className={tab==='salary'?'active':''} onClick={()=>setTab('salary')}><FileCheck2 size={15}/> Рейсийн цалин <span>{lines.length}</span></button>
   <button className={tab==='deductions'?'active':''} onClick={()=>setTab('deductions')}><Receipt size={15}/> Суутгал <span>{deductions.length+sourceExceptions.length}</span></button>
   <button className={tab==='payments'?'active':''} onClick={()=>setTab('payments')}><HandCoins size={15}/> Олголт <span>{payments.length}</span></button>
  </div>

  {loading?<div className="finance-loading"><span className="login-spinner"/>Цалингийн мэдээлэл уншиж байна...</div>:<>
  {tab==='salary'&&<section className="payroll-tab-panel">
   {!period?<div className="payroll-workspace-empty"><FileCheck2 size={24}/><b>Энэ сард цалингийн ноорог үүсгээгүй байна.</b><span>Түүхэн хаалттай сар биш бол “Сарын ноорог үүсгэх” товчоор батлагдсан рейсүүдийг татна.</span></div>:<>
    <div className="payroll-lines-toolbar">
     <div className="finance-review-search"><Search size={15}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Рейс, машин, жолооч хайх..."/></div>
     <select value={lineFilter} onChange={e=>setLineFilter(e.target.value)}>
      <option value="all">Бүх төлөв</option><option value="needs_review">Нягтлах</option><option value="missing_amount">Дүн дутуу</option><option value="approved">Баталсан</option><option value="historical_settled">Түүхэн хаалттай</option><option value="rejected">Хассан</option>
     </select>
    </div>
    <div className="table-scroll">
     <table className="payroll-lines-table">
      <thead><tr><th>РЕЙС · ОГНОО</th><th>МАШИН · ЧИГЛЭЛ</th><th>ЖОЛООЧ</th><th>ЭХ EXCEL-ИЙН ДҮН</th><th>БАТЛАХ ДҮН (₮)</th><th>ТӨЛӨВ</th></tr></thead>
      <tbody>{visibleLines.map(line=><tr key={line.id}>
       <td><b>{line.trip_code}</b><small>{line.trip_date?new Date(line.trip_date).toLocaleDateString('mn-MN'):'—'} · Excel мөр {line.source_snapshot?.source_row_number||'—'}</small></td>
       <td><b>{line.vehicle_plate}</b><small>{line.route_name}</small></td>
       <td>{line.driver_name}</td>
       <td><b>{money(line.source_salary_amount_mnt)}</b><small>__EMPTY_2 · эх гарчиг баталгаагүй</small></td>
       <td>{line.line_status==='approved'?<b>{money(line.approved_salary_amount_mnt)}</b>:['historical_settled','rejected'].includes(line.line_status)?'—':<div className="payroll-amount-input"><input type="number" min="1" step="0.01" value={amounts[line.id]||''} onChange={e=>setAmounts(v=>({...v,[line.id]:e.target.value}))} placeholder="Батлах дүн"/><button type="button" className="finance-approve" disabled={busyId===line.id||!draft||closed} onClick={()=>void approveSalary(line)}>{busyId===line.id?'...':'Батлах'}</button></div>}</td>
       <td><span className={'pill '+(line.line_status==='approved'?'ok':line.line_status==='historical_settled'?'ok':line.line_status==='missing_amount'?'danger':'wait')}>{statusText(line.line_status)}</span></td>
      </tr>)}</tbody>
     </table>
     {!visibleLines.length&&<p className="empty">Энэ шүүлтүүрт цалингийн мөр алга.</p>}
    </div>
    <div className="payroll-approval-strip">
     <span>Нягтлах: <b>{pendingSalary}</b> · Баталсан: <b>{lines.filter(x=>x.line_status==='approved').length}</b> · Баталсан үндсэн цалин: <b>{money(approvedGross)}</b></span>
     <button className="primary" disabled={!draft||closed||pendingSalary>0||lines.filter(x=>x.line_status==='approved').length===0||busy} onClick={()=>void approvePeriod()}><Check size={14}/> Сарын цалин батлах</button>
    </div>
   </>}
  </section>}

  {tab==='deductions'&&<section className="payroll-tab-panel">
   <div className="payroll-deduction-summary">
    <div><small>Баталсан бүх суутгал</small><b>{money(approvedDeduction)}</b></div>
    <div><small>Урьдчилгаа · баталсан</small><b>{money(deductions.filter(x=>x.deduction_type==='advance'&&x.status==='approved').reduce((s,x)=>s+n(x.amount_mnt),0))}</b></div>
    <div><small>Түлш · баталсан</small><b>{money(deductions.filter(x=>x.deduction_type==='fuel'&&x.status==='approved').reduce((s,x)=>s+n(x.amount_mnt),0))}</b></div>
    <div><small>Бусад · баталсан</small><b>{money(deductions.filter(x=>x.deduction_type==='other'&&x.status==='approved').reduce((s,x)=>s+n(x.amount_mnt),0))}</b></div>
    <div><small>Нягтлах / давхардал</small><b>{pendingDeduction}</b></div>
   </div>
   <div className="payroll-deduction-policy"><ShieldCheck size={15}/><span>Компани, эзэмшигчийн рейсийн зардал автоматаар цалингаас хасагдахгүй. Түлшийг жолооч хариуцах нь тусдаа батлагдсан, санхүүгийн баримт тулгагдсан тохиолдолд л суутгана.</span></div>
   <div className="payroll-deduction-toolbar">
    <div className="finance-review-search"><Search size={15}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Жолооч, эх файл, Excel мөр хайх..."/></div>
    <select value={deductionFilter} onChange={e=>setDeductionFilter(e.target.value as DeductionFilter)}>
     <option value="all">Бүх төрөл</option><option value="advance">Урьдчилгаа</option><option value="fuel">Түлш</option><option value="other">Бусад</option>
    </select>
   </div>
   <div className="payroll-deduction-list">
    {visibleDeductions.map(row=>{
     const locked=closed||!draft||['approved','rejected','historical_settled','not_payroll'].includes(row.status)
     const note=deductionNotes[row.id]||''
     return <article className="payroll-deduction-row" key={row.id}>
      <div className="payroll-deduction-main">
       <div><span className={'payroll-type '+row.deduction_type}>{row.deduction_type==='fuel'?<Fuel size={13}/>:row.deduction_type==='advance'?<Wallet size={13}/>:<Receipt size={13}/>} {deductionText(row.deduction_type)}</span><b>{row.source_driver_name||drivers.find(d=>d.id===row.driver_id)?.full_name||'Жолооч тодорхойгүй'}</b><small>{row.vehicle_plate_snapshot||'Машин —'} · {row.occurred_at||row.period_month}</small></div>
       <div><strong>{money(row.amount_mnt)}</strong><small>{row.source_file?row.source_file+' · ':''}{row.source_sheet||''}{row.source_row_number?' · мөр '+row.source_row_number:''}</small><small>{row.paid_at_source?'Эх Excel олгосон огноо: '+row.paid_at_source:''}</small></div>
       <div><span className={'pill '+(row.status==='approved'?'ok':row.status==='historical_settled'||row.status==='not_payroll'?'ok':row.status==='duplicate_review'?'danger':'wait')}>{statusText(row.status)}</span><small>{row.duplicate_candidate?'Давхардлын сэжиг':''}</small></div>
      </div>
      {!row.driver_id&&['needs_review','duplicate_review'].includes(row.status)&&<div className="payroll-deduction-link">
       <select value={selectedDeductionDrivers[row.id]||''} onChange={e=>setSelectedDeductionDrivers(v=>({...v,[row.id]:e.target.value}))} disabled={closed}>
        <option value="">Бүртгэлтэй жолооч сонгох...</option>{drivers.map(d=><option key={d.id} value={d.id}>{d.full_name}</option>)}
       </select>
       <button type="button" className="finance-neutral" disabled={closed||busyId===row.id||!selectedDeductionDrivers[row.id]} onClick={()=>void linkDeductionDriver(row)}>Жолооч холбох</button>
      </div>}
      {['needs_review','duplicate_review'].includes(row.status)&&<div className="payroll-deduction-review">
       <input value={note} onChange={e=>setDeductionNotes(v=>({...v,[row.id]:e.target.value}))} placeholder={row.deduction_type==='fuel'?'Жолооч түлшний зардлыг яагаад хариуцах тухай тайлбар...':'Шалгалтын тайлбар / баримтын дугаар...'} disabled={locked}/>
       <button className="finance-approve" disabled={locked||busyId===row.id||!row.driver_id||row.duplicate_candidate||row.deduction_type==='advance'&&!row.paid_at_source||row.deduction_type==='fuel'&&!note.trim()} onClick={()=>void decideDeduction(row,'approve')}>Баталж суутгах</button>
       <button className="finance-reject" disabled={locked||busyId===row.id||!note.trim()} onClick={()=>void decideDeduction(row,'reject')}>Татгалзах</button>
       <button className="finance-neutral" disabled={locked||busyId===row.id||!note.trim()} onClick={()=>void decideDeduction(row,'exclude')}>Цалингаас хасахгүй</button>
      </div>}
      {row.status==='approved'&&<small className="payroll-deduction-footnote">Баталсан суутгал · сарын эцсийн баталгаанд орно</small>}
     </article>
    })}
    {!visibleDeductions.length&&<div className="payroll-workspace-empty"><Receipt size={22}/><b>Энэ сард суутгалын эх мөр алга.</b></div>}
   {sourceExceptions.length>0&&<section className="payroll-source-exceptions">
    <b>Огноо / жолоочийн мэдээлэл дутуу эх мөр · {sourceExceptions.length}</b>
    <p>Эдгээр Excel мөрөнд ачилтын огноо болон жолоочийн нэр байхгүй тул сарын цалингийн суутгалд автоматаар оруулаагүй.</p>
    {sourceExceptions.map(x=><div key={x.id}><span>Excel мөр {x.source_row_number}</span><span>{money(x.amount_mnt)}</span><small>Машин {x.source_snapshot?.vehicle_plate||'—'} · Данс ••{String(x.source_snapshot?.bank_account_raw||'').slice(-4)||'—'}</small></div>)}
   </section>}
   </div>
   <div className="payroll-manual-deduction">
    <div><b><PlusCircle size={15}/> Бусад суутгал нэмэх</b><small>Жолоочид шууд хамаарах, баримттай дүнг л оруулна.</small></div>
    <div className="payroll-manual-grid">
     <select value={manualDriver} onChange={e=>setManualDriver(e.target.value)} disabled={!draft||closed}><option value="">Жолооч сонгох...</option>{drivers.map(d=><option key={d.id} value={d.id}>{d.full_name}</option>)}</select>
     <input value={manualAmount} onChange={e=>setManualAmount(e.target.value)} type="number" min="1" placeholder="Дүн ₮" disabled={!draft||closed}/>
     <input value={manualDesc} onChange={e=>setManualDesc(e.target.value)} placeholder="Суутгалын шалтгаан" disabled={!draft||closed}/>
     <input value={manualEvidence} onChange={e=>setManualEvidence(e.target.value)} placeholder="Баримтын № / лавлагаа" disabled={!draft||closed}/>
     <button className="primary" disabled={!draft||closed||busy} onClick={()=>void addOther()}>Ноорог нэмэх</button>
    </div>
   </div>
  </section>}

  {tab==='payments'&&<section className="payroll-tab-panel">
   {!period||period.status==='draft'?<div className="payroll-workspace-empty"><HandCoins size={22}/><b>Олголтын бүртгэл нээгдээгүй байна.</b><span>Эхлээд рейсийн үндсэн цалин, зөвшөөрсөн суутгалыг шалгаад “Сарын цалин батлах” үйлдлийг хийнэ.</span></div>:<>
    <div className="payroll-payment-kpis">
     <div><small>Баталсан үндсэн цалин</small><b>{money(summaries.reduce((s,x)=>s+n(x.gross_pay_mnt),0))}</b></div>
     <div><small>Зөвшөөрсөн суутгал</small><b>{money(summaries.reduce((s,x)=>s+n(x.deductions_approved_mnt),0))}</b></div>
     <div><small>Нийт олгосон</small><b>{money(totalPaid)}</b></div>
     <div><small>Олголтын үлдэгдэл</small><b>{money(remaining)}</b></div>
    </div>
    <div className="payroll-deduction-policy"><HandCoins size={15}/><span>Энэ дэлгэц банкны шилжүүлэг хийхгүй. Санхүүгийн ажилтан банк/кассаар бодитоор олгосны дараа гүйлгээний дугаар эсвэл баримтын лавлагааг оруулж бүртгэнэ.</span></div>
    <div className="table-scroll"><table className="payroll-lines-table payroll-payment-table">
     <thead><tr><th>ЖОЛООЧ</th><th>ҮНДСЭН ЦАЛИН</th><th>СУУТГАЛ</th><th>ГАРТ ОЛГОХ</th><th>ӨМНӨ ОЛГОСОН</th><th>ҮЛДЭГДЭЛ</th><th>ТӨЛӨВ</th><th>ШИНЭ ОЛГОЛТ</th></tr></thead>
     <tbody>{summaries.map(row=>{
      const d=paymentDrafts[row.driver_id]||{amount:String(row.balance_due_mnt??''),date:dateToday(),method:'bank_transfer' as const,reference:'',note:''}
      const draftChange=(patch:Partial<PaymentDraft>)=>setPaymentDrafts(v=>({...v,[row.driver_id]:{...d,...patch}}))
      const left=n(row.balance_due_mnt)
      return <tr key={row.id}>
       <td><b>{row.driver_name}</b></td><td>{money(row.gross_pay_mnt)}</td><td>{money(row.deductions_approved_mnt)}</td><td><b>{money(row.net_pay_mnt)}</b></td><td>{money(row.paid_amount_mnt)}</td><td><b>{money(left)}</b></td>
       <td><span className={'pill '+(row.payment_status==='paid'?'ok':'wait')}>{statusText(row.payment_status)}</span></td>
       <td><div className="payroll-payment-form">
        <input type="date" value={d.date} onChange={e=>draftChange({date:e.target.value})}/>
        <input type="number" min="1" max={left} value={d.amount} onChange={e=>draftChange({amount:e.target.value})} placeholder="Дүн"/>
        <select value={d.method} onChange={e=>draftChange({method:e.target.value as PaymentDraft['method']})}><option value="bank_transfer">Банк</option><option value="cash">Бэлэн</option></select>
        {d.method==='bank_transfer'?<input value={d.reference} onChange={e=>draftChange({reference:e.target.value})} placeholder="Гүйлгээний №"/>:<input value={d.note} onChange={e=>draftChange({note:e.target.value})} placeholder="Кассын баримтын №"/>}
        <button className="finance-approve" disabled={left<=0||busyId===row.driver_id||period.status!=='approved'} onClick={()=>void pay(row.driver_id,n(row.net_pay_mnt))}>Олголт бүртгэх</button>
       </div></td>
      </tr>
     })}</tbody>
    </table></div>
    <div className="payroll-payment-history">
     <b>Олголтын түүх</b>
     {payments.length?payments.map(p=><div key={p.id}><span>{p.payment_date} · {p.payment_method==='bank_transfer'?'Банк':'Бэлэн'}</span><b>{money(p.amount_mnt)}</b><small>{p.bank_reference||p.evidence_note||'Баримт ороогүй'}</small></div>):<p className="empty">Одоогоор олголт бүртгээгүй.</p>}
    </div>
   </>}
  </section>}
  </>}
  <div className="payroll-workspace-footnote">Түүхэн 1–9 сарын цалинг удирдлагын мэдэгдлээр хаасан; банкны баримт баталгаажсан гэсэн үг биш. 10 сараас хойших цалин, урьдчилгаа, түлш, бусад суутгал тус тусдаа нягтлагдаж батлагдсаны дараа олголт бүртгэнэ.</div>
 </div>
}
