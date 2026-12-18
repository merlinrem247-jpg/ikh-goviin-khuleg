import {useCallback,useEffect,useMemo,useState} from 'react'
import {
  AlertTriangle,Check,CheckCircle2,ChevronLeft,ChevronRight,Filter,Fuel,History,RefreshCw,Route,Search,ShieldCheck,
  Truck,Wallet,X,Users
} from 'lucide-react'
import {supabase} from './lib/supabase'
import TripDriverReview from './TripDriverReview'

type Tab='trips'|'fuel'|'road'|'adjustments'|'drivers'|'history'
type ReviewFilter='all'|'pending'|'approved'|'rejected'
type Row=Record<string,any>
type Counts={trips:number;fuel:number;road:number;adjustments:number;drivers:number;mismatches:number;duplicates:number}

const PAGE_SIZE=40
const money=(value:unknown)=>value===null||value===undefined||value===''?'—':new Intl.NumberFormat('mn-MN',{maximumFractionDigits:2}).format(Number(value))+' ₮'
const amount=(value:unknown)=>value===null||value===undefined||value===''?'—':new Intl.NumberFormat('mn-MN',{maximumFractionDigits:3}).format(Number(value))
const dateTime=(value:unknown)=>value?new Date(String(value)).toLocaleString('mn-MN',{dateStyle:'short',timeStyle:'short'}):'—'
const labelStatus=(value:string)=>value==='approved'||value==='confirmed'?'Баталсан':value==='rejected'?'Татгалзсан':'Хүлээгдэж буй'
const clean=(value:unknown)=>String(value??'').trim()||'—'

export default function FinanceReview(){
  const [tab,setTab]=useState<Tab>('trips')
  const [advancedOpen,setAdvancedOpen]=useState(false)
  const [noteOpen,setNoteOpen]=useState(false)
  const [filter,setFilter]=useState<ReviewFilter>('pending')
  const [query,setQuery]=useState('')
  const [reviewNote,setReviewNote]=useState('')
  const [rows,setRows]=useState<Row[]>([])
  const [auditRows,setAuditRows]=useState<Row[]>([])
  const [counts,setCounts]=useState<Counts>({trips:0,fuel:0,road:0,adjustments:0,drivers:0,mismatches:0,duplicates:0})
  const [total,setTotal]=useState(0)
  const [page,setPage]=useState(0)
  const [loading,setLoading]=useState(true)
  const [refreshing,setRefreshing]=useState(false)
  const [actionId,setActionId]=useState<string|null>(null)
  const [message,setMessage]=useState('')
  const [error,setError]=useState('')

  const loadCounts=useCallback(async()=>{
    const [trips,fuel,road,adjustments,driverCandidates,fuelMismatch,roadMismatch,fuelDuplicates]=await Promise.all([
      supabase.from('transport_trips').select('id',{count:'exact',head:true}).eq('review_status','pending'),
      supabase.from('fuel_transactions').select('id',{count:'exact',head:true}).eq('review_status','pending'),
      supabase.from('road_usage_records').select('id',{count:'exact',head:true}).eq('review_status','pending'),
      supabase.from('financial_adjustments').select('id',{count:'exact',head:true}).eq('status','pending'),
      supabase.from('trip_driver_candidates').select('id',{count:'exact',head:true}).eq('candidate_status','suggested'),
      supabase.from('fuel_transactions').select('id',{count:'exact',head:true}).eq('reconciliation_status','mismatch'),
      supabase.from('road_usage_records').select('id',{count:'exact',head:true}).eq('reconciliation_status','mismatch'),
      supabase.from('fuel_transactions').select('id',{count:'exact',head:true}).eq('duplicate_candidate',true)
    ])
    const results=[trips,fuel,road,adjustments,driverCandidates,fuelMismatch,roadMismatch,fuelDuplicates]
    const failed=results.find(x=>x.error)
    if(failed?.error)throw failed.error
    setCounts({
      trips:trips.count||0,
      fuel:fuel.count||0,
      road:road.count||0,
      adjustments:adjustments.count||0,
      drivers:driverCandidates.count||0,
      mismatches:(fuelMismatch.count||0)+(roadMismatch.count||0),
      duplicates:fuelDuplicates.count||0
    })
  },[])

  const loadRows=useCallback(async()=>{
    setLoading(true);setError('')
    try{
      if(tab==='drivers'){setRows([]);setAuditRows([]);setTotal(0);return}
      const from=page*PAGE_SIZE,to=from+PAGE_SIZE-1
      let request:any
      if(tab==='trips'){
        request=supabase.from('transport_trips').select('id,trip_code,waybill,vehicle_plate_snapshot,owner_name_snapshot,carrier_name,route_name,loading_at,unloading_at,loaded_tons,unloaded_tons,gross_yuan,net_income_cny,net_income_mnt,exchange_rate,rate_mnt_per_ton,gross_mnt,paperwork_mnt,transport_fee_mnt,owner_payout_mnt,calculation_method,calculation_check,review_status,review_note,source_trip_number',{count:'exact'})
        if(filter!=='all')request=request.eq('review_status',filter)
        request=request.order('loading_at',{ascending:false})
      }else if(tab==='fuel'){
        request=supabase.from('fuel_transactions').select('id,occurred_at,vehicle_plate_snapshot,driver_name_snapshot,station,fuel_type,litres,unit_price_mnt,total_mnt,source_total_mnt,reconciliation_status,review_status,duplicate_candidate,source_sheet,source_row_number,note,review_note',{count:'exact'})
        if(filter!=='all')request=request.eq('review_status',filter)
        request=request.order('occurred_at',{ascending:false})
      }else if(tab==='road'){
        request=supabase.from('road_usage_records').select('id,occurred_at,vehicle_plate_snapshot,company_name,post,transport_type,route_name,location,mine,net_tons,base_amount_mnt,tax_amount_mnt,total_amount_mnt,reconciliation_status,review_status,review_note',{count:'exact'})
        if(filter!=='all')request=request.eq('review_status',filter)
        request=request.order('occurred_at',{ascending:false})
      }else if(tab==='adjustments'){
        request=supabase.from('financial_adjustments').select('id,scope,category,trip_id,owner_id,vehicle_id,driver_id,period_month,amount,currency,description,status,review_note,source_type,source_import_id,created_at',{count:'exact'})
        if(filter!=='all')request=request.eq('status',filter==='approved'?'confirmed':filter)
        request=request.order('created_at',{ascending:false})
      }else{
        request=supabase.from('finance_review_audit').select('*',{count:'exact'}).order('changed_at',{ascending:false})
      }
      const {data,error:queryError,count}=await request.range(from,to)
      if(queryError)throw queryError
      if(tab==='history'){setAuditRows(data||[]);setRows([])}else{setRows(data||[]);setAuditRows([])}
      setTotal(count||0)
    }catch(e){
      setError(e instanceof Error?e.message:'Мэдээлэл татахад алдаа гарлаа.')
      setRows([]);setAuditRows([]);setTotal(0)
    }finally{setLoading(false)}
  },[filter,page,tab])

  const refresh=useCallback(async()=>{
    setRefreshing(true);setMessage('')
    try{await Promise.all([loadRows(),loadCounts()])}
    catch(e){setError(e instanceof Error?e.message:'Дахин шинэчлэхэд алдаа гарлаа.')}
    finally{setRefreshing(false)}
  },[loadCounts,loadRows])

  useEffect(()=>{void loadRows()},[loadRows])
  useEffect(()=>{void loadCounts().catch(e=>setError(e instanceof Error?e.message:'Нийлбэр мэдээлэл татахад алдаа гарлаа.'))},[loadCounts])

  const filteredRows=useMemo(()=>{
    const search=query.trim().toLocaleLowerCase('mn-MN')
    if(!search)return rows
    return rows.filter(r=>[
      r.trip_code,r.waybill,r.vehicle_plate_snapshot,r.owner_name_snapshot,r.carrier_name,r.route_name,
      r.driver_name_snapshot,r.station,r.source_sheet,r.category,r.description,r.company_name,r.post,
      r.mine,r.review_status,r.reconciliation_status
    ].map(x=>String(x??'')).join(' ').toLocaleLowerCase('mn-MN').includes(search))
  },[query,rows])

  const decide=async(row:Row,decision:'approved'|'rejected')=>{
    if(actionId)return
    if(tab==='fuel'&&(row.reconciliation_status!=='matched'||row.duplicate_candidate)){
      setMessage('Түлшний дүн зөрүүтэй эсвэл давхардлын сэжигтэй байна. Эхлээд эх баримтаар тулгана уу.')
      return
    }
    if(tab==='road'&&row.reconciliation_status!=='matched'){
      setMessage('Замын төлбөрийн дүн эх хүснэгттэй таараагүй байна. Шууд батлах боломжгүй.')
      return
    }
    if(tab==='trips'&&row.calculation_check!=='formula_match'){
      setMessage('Рейсийн орлого, ханшийн тооцоо бүрэн таараагүй байна. Эхлээд санхүүгийн мөрийг шалгана уу.')
      return
    }
    setActionId(row.id);setMessage('');setError('')
    try{
      const {data:{user},error:userError}=await supabase.auth.getUser()
      if(userError)throw userError
      if(!user)throw new Error('Нэвтрэх хугацаа дууссан байна. Дахин нэвтэрнэ үү.')
      let table:string
      let payload:Row
      if(tab==='adjustments'){
        table='financial_adjustments'
        payload={status:decision==='approved'?'confirmed':'rejected',review_note:reviewNote.trim()||null,approved_by:decision==='approved'?user.id:null,updated_at:new Date().toISOString()}
      }else{
        table=tab==='trips'?'transport_trips':tab==='fuel'?'fuel_transactions':'road_usage_records'
        payload={review_status:decision,review_note:reviewNote.trim()||null}
      }
      const {error:updateError}=await supabase.from(table as any).update(payload).eq('id',row.id)
      if(updateError)throw updateError
      setMessage(decision==='approved'?'Бүртгэлийг баталгаажууллаа.':'Бүртгэлийг татгалзсан төлөвт орууллаа.')
      await Promise.all([loadRows(),loadCounts()])
    }catch(e){setError(e instanceof Error?e.message:'Төлөв шинэчлэхэд алдаа гарлаа.')}
    finally{setActionId(null)}
  }

  const tabs:{id:Tab;label:string;count:number;icon:any}[]=[
    {id:'trips',label:'Рейс',count:counts.trips,icon:Truck},
    {id:'fuel',label:'Түлш',count:counts.fuel,icon:Fuel},
    {id:'road',label:'Замын төлбөр',count:counts.road,icon:Route},
    {id:'adjustments',label:'Суутгал',count:counts.adjustments,icon:Wallet},
    {id:'drivers',label:'Жолоочийн холбоос',count:counts.drivers,icon:Users},
    {id:'history',label:'Үйлдлийн түүх',count:0,icon:History}
  ]

  const reviewButtons=(row:Row,canApprove=true)=><div className="finance-review-actions">
    <button className="finance-approve" disabled={!canApprove||Boolean(actionId)} onClick={()=>void decide(row,'approved')}><Check size={14}/> Батлах</button>
    <button className="finance-reject" disabled={Boolean(actionId)} onClick={()=>void decide(row,'rejected')}><X size={14}/> Татгалзах</button>
  </div>

  const statusPill=(value:string)=><span className={'pill '+(value==='approved'||value==='confirmed'?'ok':value==='rejected'?'danger':'wait')}>{labelStatus(value)}</span>
  const reconciliation=(value:string)=><span className={'finance-reconcile '+(value==='matched'?'matched':value==='mismatch'?'mismatch':'unknown')}>{value==='matched'?'Дүн таарсан':value==='mismatch'?'Дүн зөрүүтэй':'Дутуу мэдээлэл'}</span>
  const calculationDetail=(r:Row)=>{
    if(r.calculation_method==='mnt_per_ton')return <div className="finance-calculation-detail"><b>Төгрөг / тонн</b><small>{amount(r.loaded_tons)} тн × {money(r.rate_mnt_per_ton)} /тн</small><small>= {money(r.gross_mnt)}</small></div>
    if(r.calculation_method==='cny_exchange')return <div className="finance-calculation-detail"><b>Юань × ханш</b><small>{amount(r.net_income_cny)} ¥ × {money(r.exchange_rate)} /¥</small><small>= {money(r.gross_mnt)}</small></div>
    if(r.calculation_method==='china_energi_net')return <div className="finance-calculation-detail"><b>China Energi · төгрөг</b><small>Цэвэр дүн {money(r.net_income_mnt)}</small><small>Бүрдүүлэл {money(r.paperwork_mnt)} + тээвэр {money(r.transport_fee_mnt)}</small></div>
    return <div className="finance-calculation-detail missing"><b>Тооцооны мэдээлэл дутуу</b><small>Эх Excel-ийн жин, ханш, орлого, тээврийн хөлсийг нягтална уу.</small></div>
  }

  return <div className="finance-review">
    <section className="finance-review-intro">
      <div className="finance-review-intro-icon"><ShieldCheck size={22}/></div>
      <div><h2>Санхүүгийн тулгалт</h2><p>Рейсийн орлого, тооцоог нягталж баталгаажуулах үндсэн хэсэг.</p></div>
      <div className="finance-review-head-actions"><button type="button" className="finance-details-toggle" aria-expanded={advancedOpen} onClick={()=>setAdvancedOpen(v=>!v)}><ChevronRight size={15} className={advancedOpen?'is-open':''}/>{advancedOpen?'Нэмэлт хэсгүүдийг хаах':'Нэмэлт шалгалтууд'} <span>5</span></button><button type="button" className="finance-refresh" onClick={()=>void refresh()} disabled={refreshing||loading}><RefreshCw size={15} className={refreshing?'spin':''}/>{refreshing?'Шинэчилж байна':'Шинэчлэх'}</button></div>
    </section>

    <div className="finance-review-summary finance-review-summary-simple">
      <div><small>Нягтлах бүртгэл</small><b>{(counts.trips+counts.fuel+counts.road+counts.adjustments+counts.drivers).toLocaleString('mn-MN')}</b><span>Рейс {counts.trips.toLocaleString('mn-MN')} · Түлш {counts.fuel.toLocaleString('mn-MN')} · Зам {counts.road.toLocaleString('mn-MN')} · Суутгал {counts.adjustments.toLocaleString('mn-MN')}</span></div>
      <div className="warning"><small>Зөрүү / давхардлын сэжиг</small><b>{(counts.mismatches+counts.duplicates).toLocaleString('mn-MN')}</b><span>Зөрүү {counts.mismatches.toLocaleString('mn-MN')} · Давхардал {counts.duplicates.toLocaleString('mn-MN')}</span></div>
    </div>

    <section className="panel finance-review-panel">
      {advancedOpen&&<div className="finance-review-tabs" aria-label="Нэмэлт тулгалтын хэсгүүд">
        {tabs.map(item=>{const Icon=item.icon;return <button type="button" key={item.id} className={tab===item.id?'active':''} onClick={()=>{setTab(item.id);setPage(0);setFilter(item.id==='history'||item.id==='drivers'?'all':'pending');setQuery('');setMessage('');setAdvancedOpen(item.id!=='trips')}}><Icon size={16}/>{item.label}{item.count>0&&<span>{item.count.toLocaleString('mn-MN')}</span>}</button>})}
      </div>}
      {!advancedOpen&&<div className="finance-primary-mode"><span><Truck size={15}/> Үндсэн шалгалт · Рейс</span><small>Нэмэлт тулгалтуудыг шаардлагатай үед нээнэ.</small></div>}
      {tab!=='drivers'&&<>
      <div className="finance-review-toolbar">
        <div className="finance-review-search"><Search size={16}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Машины дугаар, эзэмшигч, чиглэл хайх..."/></div>
        {tab!=='history'&&<label className="finance-review-filter"><Filter size={14}/><select value={filter} onChange={e=>{setFilter(e.target.value as ReviewFilter);setPage(0)}}><option value="pending">Хүлээгдэж буй</option><option value="approved">Баталсан</option><option value="rejected">Татгалзсан</option><option value="all">Бүгд</option></select></label>}
      </div>
      <div className="finance-note-control">
       <button type="button" className="finance-note-toggle" aria-expanded={noteOpen} onClick={()=>setNoteOpen(v=>!v)}>{noteOpen?'Тайлбар нуух':'Шалгалтын тайлбар нэмэх (сонголттой)'} <ChevronRight size={13} className={noteOpen?'is-open':''}/></button>
       {noteOpen&&<div className="finance-review-note"><label>Шалгалтын тайлбар<input value={reviewNote} onChange={e=>setReviewNote(e.target.value)} placeholder="Жишээ: Пүүний баримттай тулгасан"/></label><small>Батлах эсвэл татгалзах үед тайлбар түүхэд хадгалагдана.</small></div>}
      </div>
      </>}
      {message&&<div className="finance-feedback success"><CheckCircle2 size={15}/>{message}<button onClick={()=>setMessage('')}><X size={13}/></button></div>}
      {error&&<div className="finance-feedback error"><AlertTriangle size={15}/>{error}</div>}
      {tab==='drivers'?<TripDriverReview/>:loading?<div className="finance-loading"><span className="login-spinner"/>Мэдээлэл уншиж байна...</div>:tab==='history'?(
        <div className="table-scroll"><table className="finance-review-table"><thead><tr><th>ҮЙЛДЭЛ</th><th>ХУУЧИН ТӨЛӨВ</th><th>ШИНЭ ТӨЛӨВ</th><th>ТАЙЛБАР</th><th>ХЭЗЭЭ</th><th>ХЭН</th></tr></thead><tbody>{auditRows.map(r=><tr key={r.id}><td><b>{r.entity_type==='transport_trips'?'Рейс':r.entity_type==='fuel_transactions'?'Түлш':r.entity_type==='road_usage_records'?'Замын төлбөр':'Суутгал'}</b><small>{r.entity_id.slice(0,8)}</small></td><td>{clean(r.old_status)}</td><td>{statusPill(r.new_status)}</td><td>{clean(r.review_note)}</td><td>{dateTime(r.changed_at)}</td><td className="mono">{r.changed_by?String(r.changed_by).slice(0,8):'—'}</td></tr>)}</tbody></table>{!auditRows.length&&<p className="empty">Одоогоор баталгаажуулалтын түүх алга.</p>}</div>
      ):(
        <div className="table-scroll"><table className="finance-review-table">
          {tab==='trips'?<>
            <thead><tr><th>РЕЙС · ОГНОО</th><th>МАШИН · ЭЗЭМШИГЧ</th><th>ЧИГЛЭЛ</th><th>ЦЭВЭР ЖИН</th><th>ОРЛОГО</th><th>ТООЦООНЫ ЗАДАРГАА</th><th>ТӨЛӨВ</th><th>ШАЛГАЛТ</th></tr></thead>
            <tbody>{filteredRows.map(r=><tr key={r.id}><td><b>{clean(r.trip_code||r.waybill||r.source_trip_number)}</b><small>{dateTime(r.loading_at)}</small></td><td><b>{clean(r.vehicle_plate_snapshot)}</b><small>{clean(r.owner_name_snapshot)}</small></td><td>{clean(r.route_name)}<small>{clean(r.carrier_name)}</small></td><td>{amount(r.loaded_tons)} тн</td><td><b>{money(r.transport_fee_mnt??r.net_income_mnt)}</b></td><td>{calculationDetail(r)}</td><td>{r.calculation_check==='formula_match'?reconciliation('matched'):r.calculation_check==='formula_mismatch'?reconciliation('mismatch'):reconciliation('incomplete')}</td><td>{r.review_status==='pending'?<>{reviewButtons(r,r.calculation_check==='formula_match')}{r.calculation_check!=='formula_match'&&<small className="finance-blocked-hint">Тооцоо таараагүй тул батлах боломжгүй</small>}</>:statusPill(r.review_status)}</td></tr>)}</tbody>
          </>:tab==='fuel'?<>
            <thead><tr><th>ОГНОО · ЭХ СУРВАЛЖ</th><th>МАШИН · ЖОЛООЧ</th><th>ШТС</th><th>ЛИТР · НЭГЖ ҮНЭ</th><th>НИЙТ ДҮН</th><th>ТУЛГАЛТ</th><th>ШАЛГАЛТ</th></tr></thead>
            <tbody>{filteredRows.map(r=><tr key={r.id}><td><b>{dateTime(r.occurred_at)}</b><small>{clean(r.source_sheet)} · мөр {r.source_row_number||'—'}</small></td><td><b>{clean(r.vehicle_plate_snapshot)}</b><small>{clean(r.driver_name_snapshot)}</small></td><td>{clean(r.station)}</td><td>{amount(r.litres)} л × {money(r.unit_price_mnt)}</td><td><b>{money(r.total_mnt)}</b><small>Excel: {money(r.source_total_mnt)}</small></td><td>{reconciliation(r.reconciliation_status)}{r.duplicate_candidate&&<small className="finance-duplicate"><AlertTriangle size={12}/> Давхардлын сэжиг</small>}</td><td>{r.review_status==='pending'?reviewButtons(r,r.reconciliation_status==='matched'&&!r.duplicate_candidate):statusPill(r.review_status)}</td></tr>)}</tbody>
          </>:tab==='road'?<>
            <thead><tr><th>ОГНОО · ПОСТ</th><th>МАШИН · КОМПАНИ</th><th>ЧИГЛЭЛ</th><th>ЦЭВЭР ЖИН</th><th>ТӨЛБӨР</th><th>ТУЛГАЛТ</th><th>ШАЛГАЛТ</th></tr></thead>
            <tbody>{filteredRows.map(r=><tr key={r.id}><td><b>{dateTime(r.occurred_at)}</b><small>{clean(r.post)}</small></td><td><b>{clean(r.vehicle_plate_snapshot)}</b><small>{clean(r.company_name)}</small></td><td>{clean(r.route_name)}<small>{clean(r.mine)}</small></td><td>{amount(r.net_tons)} тн</td><td><b>{money(r.total_amount_mnt)}</b><small>{money(r.base_amount_mnt)} + НӨАТ {money(r.tax_amount_mnt)}</small></td><td>{reconciliation(r.reconciliation_status)}</td><td>{r.review_status==='pending'?reviewButtons(r,r.reconciliation_status==='matched'):statusPill(r.review_status)}</td></tr>)}</tbody>
          </>:<>
            <thead><tr><th>ЗАРДЛЫН ТӨРӨЛ</th><th>ХОЛБООТОЙ БҮРТГЭЛ</th><th>ТАЙЛБАР</th><th>ДҮН</th><th>ЭХ СУРВАЛЖ</th><th>ШАЛГАЛТ</th></tr></thead>
            <tbody>{filteredRows.map(r=><tr key={r.id}><td><b>{clean(r.category)}</b><small>{r.scope==='per_trip'?'Рейс тутмын':r.scope==='monthly'?'Сарын':'Нэг удаагийн'}</small></td><td><b>{r.trip_id?'Рейс '+String(r.trip_id).slice(0,8):'Рейс холбогдоогүй'}</b><small>{r.period_month?String(r.period_month).slice(0,7):'—'}</small></td><td>{clean(r.description)}<small>{clean(r.review_note)}</small></td><td><b>{money(r.amount)} {r.currency==='CNY'?'¥':''}</b></td><td>{clean(r.source_type)}</td><td>{r.status==='pending'?reviewButtons(r):statusPill(r.status)}</td></tr>)}</tbody>
          </>}
        </table>{!filteredRows.length&&<p className="empty">Энэ шүүлтүүрт мэдээлэл алга.</p>}</div>
      )}
{tab!=='drivers'&&<div className="finance-review-footer"><span>{total.toLocaleString('mn-MN')} мөр · {Math.min(total,page*PAGE_SIZE+1)}–{Math.min(total,(page+1)*PAGE_SIZE)}</span><div><button disabled={page===0||loading} onClick={()=>setPage(p=>Math.max(0,p-1))}><ChevronLeft size={16}/> Өмнөх</button><b>{page+1}</b><button disabled={(page+1)*PAGE_SIZE>=total||loading} onClick={()=>setPage(p=>p+1)}>Дараах <ChevronRight size={16}/></button></div></div>}
    </section>
    <div className="finance-review-footnote"><ShieldCheck size={15}/><span>Баталсан мэдээллийн өөрчлөлт түүхэд хадгалагдана. Зөрүүтэй болон давхардсан мэдээллийг эх баримттай тулгаж баталгаажуулна.</span></div>
  </div>
}
