import {useCallback,useEffect,useMemo,useState} from 'react'
import {AlertCircle,CheckCircle2,Clock,FileCheck2,RefreshCw,Search,ShieldCheck,Wallet,Receipt,HandCoins,Fuel,PlusCircle,Check} from 'lucide-react'
import {supabase} from './lib/supabase'

type Row=Record<string,any>
type Driver=Row&{id:string;full_name:string}
type Tab='salary'|'deductions'|'payments'
type DeductionFilter='all'|'advance'|'fuel'|'other'
type PaymentDraft={amount:string;date:string;method:'bank_transfer'|'cash';reference:string;note:string}

const monthNow=()=>{const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')}
const monthFirst=(m:string)=>m+'-01'
const money=(v:unknown)=>v===null||v===undefined||v===''?'—':new Intl.NumberFormat('mn-MN',{maximumFractionDigits:2}).format(Number(v))+' ₮'
const n=(v:unknown)=>Number(v)||0
const statusText=(v:string)=>({
 approved:'Баталсан',draft:'Ноорог',missing_amount:'Дүн дутуу',rejected:'Хассан',needs_review:'Нягтлах',
 duplicate_review:'Давхардал нягтлах',historical_settled:'Өмнө олгосон · хаалттай',not_payroll:'Цалингаас хасахгүй',
 unpaid:'Олгоогүй',partial:'Хэсэгчлэн олгосон',paid:'Бүрэн олгосон'
} as Record<string,string>)[v]||v
const deductionText=(v:string)=>v==='advance'?'Урьдчилгаа':v==='fuel'?'Түлш':'Бусад суутгал'
const dateToday=()=>new Date().toISOString().slice(0,10)

export default function PayrollWorkspace(){
 const [month,setMonth]=useState(monthNow())
 const [period,setPeriod]=useState<Row|null>(null)
 const [closure,setClosure]=useState<Row|null>(null)
 const [salaryEntries,setSalaryEntries]=useState<Row[]>([])
 const [deductions,setDeductions]=useState<Row[]>([])
 const [sourceExceptions,setSourceExceptions]=useState<Row[]>([])
 const [selectedDeductionDrivers,setSelectedDeductionDrivers]=useState<Record<string,string>>({})
 const [summaries,setSummaries]=useState<Row[]>([])
 const [payments,setPayments]=useState<Row[]>([])
 const [drivers,setDrivers]=useState<Driver[]>([])
 const [waitingFinance,setWaitingFinance]=useState(0)
 const [approvedWithoutDriver,setApprovedWithoutDriver]=useState(0)
 const [salaryAmounts,setSalaryAmounts]=useState<Record<string,string>>({})
 const [salaryNotes,setSalaryNotes]=useState<Record<string,string>>({})
 const [salaryDriver,setSalaryDriver]=useState('')
 const [salaryAmount,setSalaryAmount]=useState('')
 const [salaryNote,setSalaryNote]=useState('')
 const [deductionNotes,setDeductionNotes]=useState<Record<string,string>>({})
 const [paymentDrafts,setPaymentDrafts]=useState<Record<string,PaymentDraft>>({})
 const [manualDriver,setManualDriver]=useState('')
 const [manualAmount,setManualAmount]=useState('')
 const [manualDesc,setManualDesc]=useState('')
 const [manualEvidence,setManualEvidence]=useState('')
 const [manualEffect,setManualEffect]=useState<'deduct'|'add'>('deduct')
 const [manualFormOpen,setManualFormOpen]=useState(false)
 const [editingDeduction,setEditingDeduction]=useState<Row|null>(null)
 const [editDraft,setEditDraft]=useState({driverId:'',date:'',amount:'',description:'',evidence:'',effect:'deduct' as 'deduct'|'add',type:'other' as 'advance'|'fuel'|'other'})
 const [query,setQuery]=useState('')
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
   const [periodRes,closureRes,missingRes,driverRes,deductionRes,exceptionRes,confirmedRes]=await Promise.all([
    supabase.from('payroll_periods').select('*').eq('period_month',from).maybeSingle(),
    supabase.from('payroll_history_closures').select('*').eq('period_month',from).maybeSingle(),
    supabase.from('payroll_approved_trips_missing_driver').select('trip_id',{count:'exact',head:true}),
    supabase.from('fleet_drivers').select('id,full_name,bank_account,active').eq('active',true).order('full_name'),
    supabase.from('payroll_deduction_lines').select('*').eq('period_month',from).order('occurred_at',{ascending:false}),
    supabase.from('payroll_source_exceptions').select('*').eq('status','needs_review').order('source_row_number'),
    supabase.from('trip_driver_candidates').select('id,trip_id,source_date',{count:'exact',head:true}).eq('candidate_status','confirmed')
   ])
   for(const r of [periodRes,closureRes,missingRes,driverRes,deductionRes,exceptionRes,confirmedRes])if(r.error)throw r.error
   setPeriod(periodRes.data||null);setClosure(closureRes.data||null)
   setApprovedWithoutDriver(missingRes.count||0)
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
    setSalaryEntries([]);setSummaries([]);setPayments([]);setSalaryAmounts({});setSalaryNotes({})
   }else{
    const [salaryRes,summaryRes,paymentRes]=await Promise.all([
     supabase.from('payroll_driver_salary_entries').select('*').eq('payroll_period_id',periodRes.data.id).order('created_at',{ascending:false}),
     supabase.from('payroll_items').select('*').eq('payroll_period_id',periodRes.data.id),
     supabase.from('payroll_payment_records').select('*').eq('payroll_period_id',periodRes.data.id).order('payment_date',{ascending:false})
    ])
    for(const r of [salaryRes,summaryRes,paymentRes])if(r.error)throw r.error
    const nameMap=new Map<string,string>((driverRes.data||[]).map((d:Row)=>[String(d.id),String(d.full_name)] as [string,string]))
    const entries=(salaryRes.data||[]) as Row[]
    setSalaryEntries(entries.map(x=>({...x,driver_name:nameMap.get(String(x.driver_id))||'—'})))
    setSummaries((summaryRes.data||[]).map((x:Row)=>({...x,driver_name:nameMap.get(String(x.driver_id))||'—'})))
    setPayments(paymentRes.data||[])
    setSalaryAmounts(Object.fromEntries(entries.map(x=>[String(x.driver_id),String(x.base_salary_mnt??'')])))
    setSalaryNotes(Object.fromEntries(entries.map(x=>[String(x.driver_id),String(x.note??'')])))
   }
   setDeductionNotes({});setSelectedDeductionDrivers({})
  }catch(e){
   setError(e instanceof Error?e.message:'Цалингийн мэдээлэл татахад алдаа гарлаа.')
   setSalaryEntries([]);setDeductions([]);setSummaries([]);setPayments([]);setPeriod(null);setApprovedWithoutDriver(0);setWaitingFinance(0)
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

 const saveBaseSalary=async(driverId:string)=>{
  if(!period){setError('Эхлээд сарын ноорог үүсгэнэ үү.');return}
  const raw=salaryAmounts[driverId]??(driverId===salaryDriver?salaryAmount:'')
  const amount=Number(String(raw).replace(/,/g,'').trim())
  if(!Number.isFinite(amount)||amount<=0){setError('Үндсэн цалинг 0-ээс их оруулна уу.');return}
  setBusyId(driverId);setError('');setMessage('')
  try{
   const {error:rpcError}=await supabase.rpc('save_payroll_driver_salary',{
    p_payroll_period_id:period.id,p_driver_id:driverId,p_base_salary_mnt:amount,
    p_note:(salaryNotes[driverId]??(driverId===salaryDriver?salaryNote:'')).trim()||null
   })
   if(rpcError)throw rpcError
   setSalaryDriver('');setSalaryAmount('');setSalaryNote('')
   setMessage('Жолоочийн сарын үндсэн цалин хадгалагдлаа. Одоо баталгаажуулна уу.')
   await load()
  }catch(e){setError(e instanceof Error?e.message:'Үндсэн цалин хадгалахад алдаа гарлаа.')}
  finally{setBusyId(null)}
 }

 const approveBaseSalary=async(row:Row)=>{
  setBusyId(row.driver_id);setError('');setMessage('')
  try{
   const {error:rpcError}=await supabase.rpc('approve_payroll_driver_salary',{p_salary_entry_id:row.id})
   if(rpcError)throw rpcError
   setMessage('Жолоочийн үндсэн цалин баталгаажлаа.')
   await load()
  }catch(e){setError(e instanceof Error?e.message:'Үндсэн цалин батлахад алдаа гарлаа.')}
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
    period_month:monthFirst(month),driver_id:manualDriver,deduction_type:'other',effect:manualEffect,amount_mnt:amount,
    description:manualDesc.trim(),evidence_reference:manualEvidence.trim(),status:'needs_review',
    created_by:user?.id||null,review_note:'Гараар оруулсан; санхүү баталсны дараа цалингаас хасна.'
   })
   if(insertError)throw insertError
   setManualDriver('');setManualAmount('');setManualDesc('');setManualEvidence('');setManualEffect('deduct');setManualFormOpen(false)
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

 const visibleDeductions=useMemo(()=>{
  const q=query.trim().toLocaleLowerCase('mn-MN')
  return deductions.filter(row=>{
   const typeOk=deductionFilter==='all'||row.deduction_type===deductionFilter
   const textOk=!q||[row.source_driver_name,row.vehicle_plate_snapshot,row.source_file,row.source_row_number,row.description,row.evidence_reference].map(x=>String(x??'')).join(' ').toLocaleLowerCase('mn-MN').includes(q)
   return typeOk&&textOk
  })
 },[deductions,query,deductionFilter])

 const approvedGross=salaryEntries.filter(x=>x.status==='approved').reduce((s,x)=>s+n(x.base_salary_mnt),0)
 const pendingSalary=salaryEntries.filter(x=>x.status==='draft').length
 const approvedDeduction=deductions.filter(x=>x.status==='approved'&&x.effect!=='add').reduce((s,x)=>s+n(x.amount_mnt),0)
 const approvedAddition=deductions.filter(x=>x.status==='approved'&&x.effect==='add').reduce((s,x)=>s+n(x.amount_mnt),0)
 const pendingDeduction=deductions.filter(x=>['needs_review','duplicate_review'].includes(x.status)).length
 const pendingDriverAdjustment=deductions.filter(x=>['needs_review','duplicate_review'].includes(x.status)&&x.driver_id&&salaryEntries.some(s=>s.driver_id===x.driver_id)).length
 const totalPaid=summaries.reduce((s,x)=>s+n(x.paid_amount_mnt),0)
 const remaining=summaries.reduce((s,x)=>s+n(x.balance_due_mnt),0)
 const draft=period?.status==='draft'
 const closed=!!closure
 const canPrepare=!closed&&(!period||draft)
 const historyNote=closure?.note||'2026 оны 10-р сараас өмнөх жолоочийн тооцоог удирдлагын мэдээллээр хаасан. Банкны баримтаар нэг бүрчлэн баталгаажаагүй.'
 const openEditDeduction=(row:Row)=>{
  if(!draft||closed||!['needs_review','duplicate_review'].includes(row.status)){
   setError('Зөвхөн нягталж буй, баталгаажаагүй суутгалын мөрийг засах боломжтой.');return
  }
  setEditingDeduction(row)
  setEditDraft({driverId:String(row.driver_id||''),date:String(row.occurred_at||'').slice(0,10),
   amount:String(row.amount_mnt??''),description:String(row.description||''),evidence:String(row.evidence_reference||''),
   effect:row.effect==='add'?'add':'deduct',
   type:row.deduction_type==='advance'||row.deduction_type==='fuel'?row.deduction_type:'other'})
  setError('');setMessage('')
 }
 const saveDeductionEdit=async()=>{
  if(!editingDeduction)return
  const amount=Number(editDraft.amount)
  if(!editDraft.driverId||!Number.isFinite(amount)||amount<=0||!editDraft.date||!editDraft.description.trim()||!editDraft.evidence.trim()){
   setError('Жолооч, огноо, дүн, тайлбар болон баримтын дугаарыг бүрэн оруулна уу.');return
  }
  if(!draft||closed||!['needs_review','duplicate_review'].includes(editingDeduction.status)){
   setError('Энэ мөр засварлах боломжгүй төлөвтэй байна.');return
  }
  setBusyId(editingDeduction.id);setError('');setMessage('')
  try{
   const driver=drivers.find(x=>x.id===editDraft.driverId)
   const {error:updateError}=await supabase.from('payroll_deduction_lines').update({
    driver_id:editDraft.driverId,source_driver_name:driver?.full_name||editingDeduction.source_driver_name,
    occurred_at:editDraft.date,amount_mnt:amount,description:editDraft.description.trim(),
    evidence_reference:editDraft.evidence.trim(),effect:editDraft.effect,deduction_type:editDraft.type,
    updated_at:new Date().toISOString(),
    review_note:[String(editingDeduction.review_note||'').trim(),'Засварыг санхүүгийн дэлгэцээс хийв.'].filter(Boolean).join(' ')
   }).eq('id',editingDeduction.id)
   if(updateError)throw updateError
   setEditingDeduction(null)
   setMessage('Суутгалын мэдээлэл шинэчлэгдлээ. Өөрчлөлтийн аудитын бүртгэлд хадгалсан.')
   await load()
  }catch(e){setError(e instanceof Error?e.message:'Суутгал засахад алдаа гарлаа.')}
  finally{setBusyId(null)}
 }
 const exportDeductions=()=>{
  const headers=['Огноо','Жолооч','Машин','Төрөл','Үйлдэл','Дүн (₮)','Тайлбар','Баримтын №','Эх файл','Excel хуудас','Эх мөр','Төлөв']
  const rows=visibleDeductions.map(row=>[row.occurred_at||row.period_month,
   row.source_driver_name||drivers.find(d=>d.id===row.driver_id)?.full_name||'Жолооч тодорхойгүй',
   row.vehicle_plate_snapshot||'',deductionText(row.deduction_type),row.effect==='add'?'Нэмж олгох':'Суутгах',
   row.amount_mnt,row.description,row.evidence_reference,row.source_file,row.source_sheet,row.source_row_number,statusText(row.status)])
  const csv=[headers,...rows].map(row=>row.map(value=>'"'+String(value??'').replace(/"/g,'""')+'"').join(',')).join(String.fromCharCode(10))
  const url=URL.createObjectURL(new Blob([String.fromCharCode(0xfeff)+csv],{type:'text/csv;charset=utf-8'}))
  const a=document.createElement('a');a.href=url;a.download='tsalingiin-suutgal-'+month+'.csv';a.click();URL.revokeObjectURL(url)
 }

 return <div className="payroll-workspace">
  <div className="payroll-workspace-head">
   <div className="payroll-workspace-icon"><Wallet size={21}/></div>
   <div><h2>Жолоочийн цалин · Суутгал · Олголт</h2><p>Сарын үндсэн цалин, нэмэгдэл, баталгаатай суутгал болон олголтыг хянана.</p></div>
   <button type="button" className="finance-refresh" onClick={()=>void load()} disabled={loading||busy}><RefreshCw size={14}/> Шинэчлэх</button>
  </div>

  <div className="payroll-period-toolbar">
   <label>Тооцох сар<input type="month" value={month} onChange={e=>setMonth(e.target.value)}/></label>
   <div className="payroll-period-status">
    <span className={'pill '+(closed?'ok':period?.status==='paid'?'ok':period?.status==='approved'?'ok':'wait')}>{closed?'Түүхэн хаалт':period?statusText(period.status):'Ноорог үүсгээгүй'}</span>
    <small>Валют: MNT · төгрөг</small>
    {period?.period_start_date&&period?.period_end_date&&<small>Хамрах хугацаа: {String(period.period_start_date).slice(0,10)} – {String(period.period_end_date).slice(0,10)}</small>}
   </div>
   <button type="button" className="primary" onClick={()=>void prepare()} disabled={!canPrepare||busy||loading}>
    <FileCheck2 size={15}/>{busy?'Боловсруулж байна...':period?'Ноорог шинэчлэх':'Сарын ноорог үүсгэх'}
   </button>
  </div>

  {closed&&<div className="payroll-workspace-history"><ShieldCheck size={17}/><span><b>Түүхэн хаалттай · 2026 оны 10-р сараас өмнөх сар</b><br/>{historyNote}<br/><small>Дахин суутгах болон дахин олголт үүсгэхгүй. Банкны хуулгаар тулгасан төлөв биш.</small></span></div>}
  {period&&String(period.period_start_date||'').slice(0,10)>monthFirst(month)&&<div className="payroll-workspace-history"><ShieldCheck size={17}/><span><b>Өмнөх мэдээлэл түүхэн хаалттай</b><br/>2026-12-17 хүртэлх хуучин бүртгэлийг өмнө нь олгогдсон гэж үзэн дахин цалин, суутгалд оруулахгүй. Шинэ бүртгэлийг 2026-12-18-наас эхлүүлнэ.<br/><small>Удирдлагын мэдэгдэлд үндэслэсэн хаалт; банкны гүйлгээг нэг бүрчлэн баталгаажуулсан гэсэн үг биш.</small></span></div>}

  <div className="payroll-workspace-kpis">
   <div><small>Бүртгэсэн жолооч</small><b>{salaryEntries.length.toLocaleString('mn-MN')}</b></div>
   <div><small>Баталсан үндсэн цалин</small><b>{money(approvedGross)}</b></div>
   <div><small>Баталсан нэмэгдэл</small><b>{money(approvedAddition)}</b></div>
   <div><small>Баталсан суутгал</small><b>{money(approvedDeduction)}</b></div>
   <div><small>Суутгал нягтлах мөр</small><b>{pendingDeduction.toLocaleString('mn-MN')}</b></div>
   <div className="total"><small>Олголтын үлдэгдэл</small><b>{money(remaining)}</b></div>
  </div>

  <div className="payroll-workspace-notice"><ShieldCheck size={16}/><span>Жолооч бүрийн сарын үндсэн цалинг санхүү гараар нэг удаа оруулж батална. Илүү авсан урьдчилгаа, зээл, түлш тосыг суутгана; өмнө дутуу олгосон мөнгийг нэмж олгох мөрөөр бүртгэнэ.</span></div>
  {approvedWithoutDriver>0&&<div className="payroll-workspace-pending"><Clock size={15}/><span>Санхүүгээр батлагдсан боловч жолооч холбоогүй рейс: <b>{approvedWithoutDriver.toLocaleString('mn-MN')}</b>.</span></div>}
  {waitingFinance>0&&<div className="payroll-workspace-pending"><Clock size={15}/><span>Жолооч холбогдсон боловч санхүүгийн баталгааг хүлээж буй рейс: <b>{waitingFinance.toLocaleString('mn-MN')}</b>.</span></div>}
  {message&&<div className="finance-feedback success"><CheckCircle2 size={15}/>{message}</div>}
  {error&&<div className="finance-feedback error"><AlertCircle size={15}/>{error}</div>}

  <div className="payroll-flow-tabs">
   <button className={tab==='salary'?'active':''} onClick={()=>setTab('salary')}><FileCheck2 size={15}/> Үндсэн цалин <span>{salaryEntries.length}</span></button>
   <button className={tab==='deductions'?'active':''} onClick={()=>setTab('deductions')}><Receipt size={15}/> Суутгал <span>{deductions.length+sourceExceptions.length}</span></button>
   <button className={tab==='payments'?'active':''} onClick={()=>setTab('payments')}><HandCoins size={15}/> Олголт <span>{payments.length}</span></button>
  </div>

  {loading?<div className="finance-loading"><span className="login-spinner"/>Цалингийн мэдээлэл уншиж байна...</div>:<>
  {tab==='salary'&&<section className="payroll-tab-panel">
   {!period?<div className="payroll-workspace-empty"><FileCheck2 size={24}/><b>Энэ сард цалингийн ноорог үүсгээгүй байна.</b><span>Эхлээд “Сарын ноорог үүсгэх” товчийг дарна.</span></div>:<>
    <div className="payroll-manual-deduction payroll-base-salary-entry">
     <div><b><Wallet size={15}/> Жолоочийн сарын үндсэн цалин оруулах</b><small>Рейс бүрээр салгахгүй. Нэг жолоочийн тухайн сарын нийт үндсэн цалинг нэг дүнгээр оруулна.</small></div>
     <div className="payroll-manual-grid payroll-base-salary-grid">
      <select value={salaryDriver} onChange={e=>setSalaryDriver(e.target.value)} disabled={!draft||closed}>
       <option value="">Жолооч сонгох...</option>{drivers.filter(d=>!salaryEntries.some(x=>x.driver_id===d.id)).map(d=><option key={d.id} value={d.id}>{d.full_name}</option>)}
      </select>
      <input type="number" min="1" step="0.01" value={salaryAmount} onChange={e=>setSalaryAmount(e.target.value)} placeholder="Үндсэн цалин ₮" disabled={!draft||closed}/>
      <input value={salaryNote} onChange={e=>setSalaryNote(e.target.value)} placeholder="Тайлбар (заавал биш)" disabled={!draft||closed}/>
      <button className="primary" disabled={!draft||closed||busy||!salaryDriver||!salaryAmount} onClick={()=>void saveBaseSalary(salaryDriver)}>Үндсэн цалин хадгалах</button>
     </div>
    </div>
    <div className="payroll-lines-toolbar"><div className="finance-review-search"><Search size={15}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Жолооч хайх..."/></div></div>
    <div className="table-scroll">
     <table className="payroll-lines-table">
      <thead><tr><th>ЖОЛООЧ</th><th>ҮНДСЭН ЦАЛИН (₮)</th><th>ТАЙЛБАР</th><th>ТӨЛӨВ</th><th>ҮЙЛДЭЛ</th></tr></thead>
      <tbody>{salaryEntries.filter(row=>!query.trim()||String(row.driver_name||'').toLocaleLowerCase('mn-MN').includes(query.trim().toLocaleLowerCase('mn-MN'))).map(row=><tr key={row.id}>
       <td><b>{row.driver_name}</b></td>
       <td><input className="payroll-base-amount" type="number" min="1" step="0.01" value={salaryAmounts[row.driver_id]??''} onChange={e=>setSalaryAmounts(v=>({...v,[row.driver_id]:e.target.value}))} disabled={!draft||closed}/></td>
       <td><input className="payroll-base-note" value={salaryNotes[row.driver_id]??''} onChange={e=>setSalaryNotes(v=>({...v,[row.driver_id]:e.target.value}))} disabled={!draft||closed} placeholder="Тайлбар"/></td>
       <td><span className={'pill '+(row.status==='approved'?'ok':'wait')}>{statusText(row.status)}</span></td>
       <td><div className="payroll-base-actions"><button className="finance-neutral" disabled={!draft||closed||busyId===row.driver_id} onClick={()=>void saveBaseSalary(row.driver_id)}>Хадгалах</button><button className="finance-approve" disabled={!draft||closed||row.status==='approved'||busyId===row.driver_id} onClick={()=>void approveBaseSalary(row)}>{row.status==='approved'?'Баталсан':'Батлах'}</button></div></td>
      </tr>)}</tbody>
     </table>
     {!salaryEntries.length&&<p className="empty">Одоогоор үндсэн цалин оруулаагүй байна.</p>}
    </div>
    <div className="payroll-approval-strip">
     <span>Баталсан үндсэн цалин: <b>{money(approvedGross)}</b> · Баталсан: <b>{salaryEntries.filter(x=>x.status==='approved').length}</b> · Цалинтай холбогдсон нягтлах тохируулга: <b>{pendingDriverAdjustment}</b></span>
     <button className="primary" disabled={!draft||closed||pendingSalary>0||salaryEntries.length===0||salaryEntries.some(x=>x.status!=='approved')||pendingDriverAdjustment>0||busy} onClick={()=>void approvePeriod()}><Check size={14}/> Сарын цалин батлах</button>
    </div>
   </>}
  </section>}

  {tab==='deductions'&&<section className="payroll-tab-panel">
   <div className="payroll-deduction-summary">
    <div><small>Нэмж олгох · баталсан</small><b>{money(approvedAddition)}</b></div>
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
    <button type="button" className="finance-neutral" onClick={exportDeductions}><Receipt size={14}/> Татах</button>
    <button type="button" className="primary" disabled={!draft||closed||busy} onClick={()=>setManualFormOpen(true)}><PlusCircle size={14}/> Нэмэх</button>
   </div>
   <div className="payroll-deduction-result-count">Хайлтад тохирсон {visibleDeductions.length.toLocaleString('mn-MN')} / {deductions.length.toLocaleString('mn-MN')} мөр</div>
   <div className="payroll-deduction-list">
    {visibleDeductions.map(row=>{
     const locked=closed||!draft||['approved','rejected','historical_settled','not_payroll'].includes(row.status)
     const note=deductionNotes[row.id]||''
     return <article className="payroll-deduction-row" key={row.id}>
      <div className="payroll-deduction-main">
       <div><span className={'payroll-type '+row.deduction_type}>{row.deduction_type==='fuel'?<Fuel size={13}/>:row.deduction_type==='advance'?<Wallet size={13}/>:<Receipt size={13}/>} {row.effect==='add'?'Нэмж олгох':'Суутгах'} · {deductionText(row.deduction_type)}</span><b>{row.source_driver_name||drivers.find(d=>d.id===row.driver_id)?.full_name||'Жолооч тодорхойгүй'}</b><small>{row.vehicle_plate_snapshot||'Машин —'} · {row.occurred_at||row.period_month}</small></div>
       <div><strong>{money(row.amount_mnt)}</strong><small>{row.source_file?row.source_file+' · ':''}{row.source_sheet||''}{row.source_row_number?' · мөр '+row.source_row_number:''}</small><small>{row.paid_at_source?'Эх Excel олгосон огноо: '+row.paid_at_source:''}</small></div>
       <div><span className={'pill '+(row.status==='approved'?'ok':row.status==='historical_settled'||row.status==='not_payroll'?'ok':row.status==='duplicate_review'?'danger':'wait')}>{statusText(row.status)}</span><small>{row.duplicate_candidate?'Давхардлын сэжиг':''}</small>
        {draft&&!closed&&['needs_review','duplicate_review'].includes(row.status)&&<button type="button" className="finance-neutral payroll-deduction-edit" onClick={()=>openEditDeduction(row)} disabled={busyId===row.id}>Засах</button>}
       </div>
      </div>
      {!row.driver_id&&['needs_review','duplicate_review'].includes(row.status)&&<div className="payroll-deduction-link">
       <select value={selectedDeductionDrivers[row.id]||''} onChange={e=>setSelectedDeductionDrivers(v=>({...v,[row.id]:e.target.value}))} disabled={closed}>
        <option value="">Бүртгэлтэй жолооч сонгох...</option>{drivers.map(d=><option key={d.id} value={d.id}>{d.full_name}</option>)}
       </select>
       <button type="button" className="finance-neutral" disabled={closed||busyId===row.id||!selectedDeductionDrivers[row.id]} onClick={()=>void linkDeductionDriver(row)}>Жолооч холбох</button>
      </div>}
      {['needs_review','duplicate_review'].includes(row.status)&&<div className="payroll-deduction-review">
       <input value={note} onChange={e=>setDeductionNotes(v=>({...v,[row.id]:e.target.value}))} placeholder={row.deduction_type==='fuel'?'Жолооч түлшний зардлыг яагаад хариуцах тухай тайлбар...':'Шалгалтын тайлбар / баримтын дугаар...'} disabled={locked}/>
       <button className="finance-approve" disabled={locked||busyId===row.id||!row.driver_id||row.duplicate_candidate||row.deduction_type==='advance'&&!row.paid_at_source||row.deduction_type==='fuel'&&!note.trim()} onClick={()=>void decideDeduction(row,'approve')}>{row.effect==='add'?'Нэмэгдэл батлах':'Баталж суутгах'}</button>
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
   {manualFormOpen&&<div className="overlay payroll-adjustment-overlay" onClick={()=>setManualFormOpen(false)}>
    <section className="modal payroll-adjustment-modal" onClick={e=>e.stopPropagation()}>
     <div className="head"><div><b><PlusCircle size={16}/> Шинэ суутгал / нэмэгдэл</b><small>Жолоочид шууд хамаарах, баримттай дүнг оруулна.</small></div><button type="button" onClick={()=>setManualFormOpen(false)}>×</button></div>
     <div className="payroll-manual-grid">
      <select value={manualDriver} onChange={e=>setManualDriver(e.target.value)} disabled={!draft||closed}><option value="">Жолооч сонгох...</option>{drivers.map(d=><option key={d.id} value={d.id}>{d.full_name}</option>)}</select>
      <select value={manualEffect} onChange={e=>setManualEffect(e.target.value as 'deduct'|'add')} disabled={!draft||closed}><option value="deduct">Илүү авсан · суутгах</option><option value="add">Дутуу олгосон · нэмж олгох</option></select>
      <input value={manualAmount} onChange={e=>setManualAmount(e.target.value)} type="number" min="1" placeholder="Дүн ₮" disabled={!draft||closed}/>
      <input value={manualDesc} onChange={e=>setManualDesc(e.target.value)} placeholder="Шалтгаан / тайлбар" disabled={!draft||closed}/>
      <input value={manualEvidence} onChange={e=>setManualEvidence(e.target.value)} placeholder="Баримтын № / лавлагаа" disabled={!draft||closed}/>
     </div>
     <div className="modal-actions"><button type="button" onClick={()=>setManualFormOpen(false)}>Болих</button><button className="primary" disabled={!draft||closed||busy} onClick={()=>void addOther()}>Ноорог нэмэх</button></div>
    </section>
   </div>}
   {editingDeduction&&<div className="overlay payroll-adjustment-overlay" onClick={()=>setEditingDeduction(null)}>
    <section className="modal payroll-adjustment-modal" onClick={e=>e.stopPropagation()}>
     <div className="head"><div><b>Суутгалын мэдээлэл засах</b><small>Зөвхөн баталгаажаагүй мөрийг засна. Өөрчлөлтийн түүх хадгалагдана.</small></div><button type="button" onClick={()=>setEditingDeduction(null)}>×</button></div>
     <div className="payroll-manual-grid">
      <select value={editDraft.driverId} onChange={e=>setEditDraft(v=>({...v,driverId:e.target.value}))}><option value="">Жолооч сонгох...</option>{drivers.map(d=><option key={d.id} value={d.id}>{d.full_name}</option>)}</select>
      <input type="date" value={editDraft.date} onChange={e=>setEditDraft(v=>({...v,date:e.target.value}))}/>
      <select value={editDraft.type} onChange={e=>setEditDraft(v=>({...v,type:e.target.value as 'advance'|'fuel'|'other'}))}><option value="advance">Урьдчилгаа</option><option value="fuel">Түлш</option><option value="other">Бусад</option></select>
      <select value={editDraft.effect} onChange={e=>setEditDraft(v=>({...v,effect:e.target.value as 'deduct'|'add'}))}><option value="deduct">Суутгах</option><option value="add">Нэмж олгох</option></select>
      <input type="number" min="1" value={editDraft.amount} onChange={e=>setEditDraft(v=>({...v,amount:e.target.value}))} placeholder="Дүн ₮"/>
      <input value={editDraft.description} onChange={e=>setEditDraft(v=>({...v,description:e.target.value}))} placeholder="Шалтгаан / тайлбар"/>
      <input value={editDraft.evidence} onChange={e=>setEditDraft(v=>({...v,evidence:e.target.value}))} placeholder="Баримтын № / лавлагаа"/>
     </div>
     <div className="modal-actions"><button type="button" onClick={()=>setEditingDeduction(null)} disabled={busyId===editingDeduction.id}>Болих</button><button type="button" className="primary" disabled={busyId===editingDeduction.id} onClick={()=>void saveDeductionEdit()}>{busyId===editingDeduction.id?'Хадгалж байна...':'Өөрчлөлт хадгалах'}</button></div>
    </section>
   </div>}
  </section>}

  {tab==='payments'&&<section className="payroll-tab-panel">
   {!period||period.status==='draft'?<div className="payroll-workspace-empty"><HandCoins size={22}/><b>Олголтын бүртгэл нээгдээгүй байна.</b><span>Эхлээд рейсийн үндсэн цалин, зөвшөөрсөн суутгалыг шалгаад “Сарын цалин батлах” үйлдлийг хийнэ.</span></div>:<>
    <div className="payroll-payment-kpis">
     <div><small>Баталсан үндсэн цалин</small><b>{money(summaries.reduce((s,x)=>s+n(x.base_salary_mnt??x.gross_pay_mnt),0))}</b></div>
     <div><small>Нэмж олгох</small><b>{money(summaries.reduce((s,x)=>s+n(x.additions_mnt),0))}</b></div>
     <div><small>Зөвшөөрсөн суутгал</small><b>{money(summaries.reduce((s,x)=>s+n(x.deductions_approved_mnt),0))}</b></div>
     <div><small>Нийт олгосон</small><b>{money(totalPaid)}</b></div>
     <div><small>Олголтын үлдэгдэл</small><b>{money(remaining)}</b></div>
    </div>
    <div className="payroll-deduction-policy"><HandCoins size={15}/><span>Энэ дэлгэц банкны шилжүүлэг хийхгүй. Санхүүгийн ажилтан банк/кассаар бодитоор олгосны дараа гүйлгээний дугаар эсвэл баримтын лавлагааг оруулж бүртгэнэ.</span></div>
    <div className="table-scroll"><table className="payroll-lines-table payroll-payment-table">
     <thead><tr><th>ЖОЛООЧ</th><th>ҮНДСЭН ЦАЛИН</th><th>НЭМЭГДЭЛ</th><th>СУУТГАЛ</th><th>ГАРТ ОЛГОХ</th><th>ӨМНӨ ОЛГОСОН</th><th>ҮЛДЭГДЭЛ</th><th>ТӨЛӨВ</th><th>ШИНЭ ОЛГОЛТ</th></tr></thead>
     <tbody>{summaries.map(row=>{
      const d=paymentDrafts[row.driver_id]||{amount:String(row.balance_due_mnt??''),date:dateToday(),method:'bank_transfer' as const,reference:'',note:''}
      const draftChange=(patch:Partial<PaymentDraft>)=>setPaymentDrafts(v=>({...v,[row.driver_id]:{...d,...patch}}))
      const left=n(row.balance_due_mnt)
      return <tr key={row.id}>
       <td><b>{row.driver_name}</b></td><td>{money(row.base_salary_mnt??row.gross_pay_mnt)}</td><td>{money(row.additions_mnt)}</td><td>{money(row.deductions_approved_mnt)}</td><td><b>{money(row.net_pay_mnt)}</b></td><td>{money(row.paid_amount_mnt)}</td><td><b>{money(left)}</b></td>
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
