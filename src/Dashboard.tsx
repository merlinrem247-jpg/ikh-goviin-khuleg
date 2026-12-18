import {useEffect,useMemo,useState} from 'react'
import {Activity,AlertTriangle,ArrowUpRight,CalendarDays,CheckCircle2,ClipboardList,Fuel,Plus,RefreshCw,Truck,Wallet,Weight} from 'lucide-react'
import {supabase} from './lib/supabase'

type ImportRow={id:string;row_number:number;row_data:Record<string,unknown>;sheet_name:string}
type Props={onNavigate:(page:string)=>void;onNewTrip:()=>void}
type Totals={count:number;loaded:number;unloaded:number;unloadedCount:number;missingUnload:number;fee:number;vehicles:number;monthly:{month:string;tons:number;trips:number}[];types:{name:string;tons:number;trips:number}[];recent:ImportRow[]}
const textOf=(row:ImportRow,key:string)=>{const exact=row.row_data?.[key];if(exact!==undefined&&exact!==null)return String(exact).trim();const found=Object.keys(row.row_data||{}).find(k=>k.trim()===key.trim());const value=found?row.row_data[found]:undefined;return value===undefined||value===null?'':String(value).trim()}
const numberOf=(row:ImportRow,key:string)=>{const raw=textOf(row,key).replace(/[\s,]/g,'').replace(/[₮¥]/g,'');const n=Number(raw);return Number.isFinite(n)?n:0}
const monthOf=(row:ImportRow)=>{const month=textOf(row,'Огноо');if(/^\d{4}[-/.]\d{1,2}/.test(month))return month.slice(0,7).replace(/[/.]/g,'-');return textOf(row,'Ачилт хийсэн огноо').slice(0,7)}
const fuelMonthOf=(row:ImportRow)=>{
 const dateCandidates=['Огноо','Ачилт хийсэн огноо','Авсан огноо','Огноо, цаг','__EMPTY_2','date','Date']
 const yearFromDate=()=>{
  for(const key of dateCandidates){
   const raw=textOf(row,key)
   if(!raw)continue
   let match=raw.match(/^(\d{4})[-/.](\d{1,2})/)
   if(match)return match[1]
   match=raw.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/)
   if(match)return match[3].length===2?'20'+match[3]:match[3]
   match=raw.match(/^(\d{1,2})[.-](\d{1,2})[.-](\d{2}|\d{4})$/)
   if(match)return match[3].length===2?'20'+match[3]:match[3]
  }
  return ''
 }
 for(const key of ['Сар','month','Month','__EMPTY']){
  const raw=textOf(row,key)
  if(!raw)continue
  let match=raw.match(/^(\d{4})[-/.](\d{1,2})/)
  if(match)return match[1]+'-'+match[2].padStart(2,'0')
  match=raw.match(/^(\d{1,2})\s*(?:сар|month)(?:\s|$)/i)
  if(match){
   const year=yearFromDate()
   if(year)return year+'-'+match[1].padStart(2,'0')
  }
 }
 for(const key of dateCandidates){
  const raw=textOf(row,key)
  if(!raw)continue
  let match=raw.match(/^(\d{4})[-/.](\d{1,2})/)
  if(match)return match[1]+'-'+match[2].padStart(2,'0')
  match=raw.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/)
  if(match){
   const year=match[3].length===2?'20'+match[3]:match[3]
   return year+'-'+match[1].padStart(2,'0')
  }
  match=raw.match(/^(\d{1,2})[.-](\d{1,2})[.-](\d{2}|\d{4})$/)
  if(match){
   const year=match[3].length===2?'20'+match[3]:match[3]
   return year+'-'+match[2].padStart(2,'0')
  }
 }
 return ''
}
const fuelQuantityOf=(row:ImportRow)=>{
 const preferred=row.sheet_name.trim()==='Түлш ИХ говь'?'__EMPTY_1':'__EMPTY_6'
 for(const key of [preferred,'Литр','литр','litres','liters','Түлшний хэмжээ','Түлшний хэмжээ (л)']){
  const quantity=numberOf(row,key)
  if(quantity>0)return quantity
 }
 return 0
}
const fmt=(n:number,digits=1)=>new Intl.NumberFormat('mn-MN',{maximumFractionDigits:digits}).format(n)
const money=(n:number)=>n>=1_000_000_000?fmt(n/1_000_000_000,2)+' тэрбум ₮':n>=1_000_000?fmt(n/1_000_000,1)+' сая ₮':fmt(n,0)+' ₮'
const monthName=(month:string)=>month.length>=7?month.slice(5,7)+' сар':month

export default function Dashboard({onNavigate,onNewTrip}:Props){
 const [tripRows,setTripRows]=useState<ImportRow[]>([])
 const [fuelRows,setFuelRows]=useState<ImportRow[]>([])
 const [loading,setLoading]=useState(true)
 const [error,setError]=useState('')
 const [period,setPeriod]=useState('all')
 const [reload,setReload]=useState(0)

 useEffect(()=>{
  let active=true
  const loadSheet=async(sheet:string)=>{
   const rows:ImportRow[]=[]
   for(let start=0;start<10000;start+=1000){
    const {data,error:queryError}=await supabase.from('transport_excel_imports').select('id,row_number,row_data,sheet_name').eq('sheet_name',sheet).order('row_number').range(start,start+999)
    if(queryError)throw queryError
    const batch=(data||[]) as ImportRow[]
    rows.push(...batch)
    if(batch.length<1000)break
   }
   return rows
  }
  setLoading(true);setError('')
  Promise.all([loadSheet('НИЙТ'),loadSheet('Түлш ИХ говь'),loadSheet('Түлш Сүүнгийн туяа ')])
   .then(([trips,fuelA,fuelB])=>{if(active){setTripRows(trips);setFuelRows([...fuelA,...fuelB])}})
   .catch(e=>{if(active)setError(e instanceof Error?e.message:'Хяналтын самбарын мэдээлэл татахад алдаа гарлаа.')})
   .finally(()=>{if(active)setLoading(false)})
  return()=>{active=false}
 },[reload])

 const months=useMemo(()=>Array.from(new Set(tripRows.map(monthOf).filter(Boolean))).sort(),[tripRows])
 const filteredTrips=useMemo(()=>tripRows.filter(row=>!period||period==='all'||monthOf(row)===period),[tripRows,period])
 const totals=useMemo<Totals>(()=>{
  const valid=filteredTrips.filter(row=>textOf(row,'Тээврийн хэрэгслийн дугаар'))
  const loaded=valid.reduce((sum,row)=>sum+numberOf(row,'Цэвэр жин(кг)'),0)
  const unloaded=valid.reduce((sum,row)=>sum+numberOf(row,'Буулгасан жин'),0)
  const withUnload=valid.filter(row=>textOf(row,'Буулгасан он сар')!==''||numberOf(row,'Буулгасан жин')>0)
  const fee=valid.reduce((sum,row)=>sum+numberOf(row,'Тээврийн хөлс'),0)
  const plates=new Set(valid.map(row=>textOf(row,'Тээврийн хэрэгслийн дугаар').toUpperCase()).filter(Boolean))
  const monthlyMap=new Map<string,{tons:number;trips:number}>()
  const typeMap=new Map<string,{tons:number;trips:number}>()
  for(const row of tripRows){
   const month=monthOf(row)
   if(month){
    const item=monthlyMap.get(month)||{tons:0,trips:0}
    item.tons+=numberOf(row,'Цэвэр жин(кг)');item.trips+=1;monthlyMap.set(month,item)
   }
   const type=textOf(row,'Тээврийн чиглэл')||'Ангилаагүй'
   const group=typeMap.get(type)||{tons:0,trips:0}
   group.tons+=numberOf(row,'Цэвэр жин(кг)');group.trips+=1;typeMap.set(type,group)
  }
  const recent=[...valid].sort((a,b)=>textOf(b,'Ачилт хийсэн огноо').localeCompare(textOf(a,'Ачилт хийсэн огноо'))||b.row_number-a.row_number).slice(0,6)
  return {count:valid.length,loaded,unloaded,unloadedCount:withUnload.length,missingUnload:Math.max(0,valid.length-withUnload.length),fee,vehicles:plates.size,monthly:Array.from(monthlyMap,([month,value])=>({month,...value})).sort((a,b)=>a.month.localeCompare(b.month)),types:Array.from(typeMap,([name,value])=>({name,...value})).sort((a,b)=>b.trips-a.trips),recent}
 },[tripRows,filteredTrips])
 const fuelTotals=useMemo(()=>{
  let litres=0,cost=0,records=0
  for(const row of fuelRows){
   const month=fuelMonthOf(row)
   if(!month||!months.includes(month)||(period!=='all'&&month!==period))continue
   const isCompany=row.sheet_name.trim()==='Түлш ИХ говь'
   const qty=fuelQuantityOf(row)
   const amount=numberOf(row,isCompany?'Нийт':'__EMPTY_8')
   if(qty>0){litres+=qty;records+=1}
   cost+=amount
  }
  return {litres,cost,records}
 },[fuelRows,months,period])
 const fuelMonthly=useMemo(()=>{
  const monthlyMap=new Map<string,{litres:number;records:number}>()
  for(const row of fuelRows){
   const month=fuelMonthOf(row)
   const litres=fuelQuantityOf(row)
   if(!month||litres<=0)continue
   const item=monthlyMap.get(month)||{litres:0,records:0}
   item.litres+=litres
   item.records+=1
   monthlyMap.set(month,item)
  }
  return Array.from(monthlyMap,([month,value])=>({month,...value})).sort((a,b)=>a.month.localeCompare(b.month))
 },[fuelRows])
 const visibleFuelMonthly=useMemo(()=>{
  const matching=fuelMonthly.filter(item=>months.includes(item.month))
  return period==='all'?matching:matching.filter(item=>item.month===period)
 },[fuelMonthly,months,period])
 const maxMonth=Math.max(1,...totals.monthly.map(x=>x.tons))
 const maxFuelMonth=Math.max(1,...visibleFuelMonthly.map(x=>x.litres))
 const visibleFuelTotal=visibleFuelMonthly.reduce((sum,item)=>sum+item.litres,0)
 const maxType=Math.max(1,...totals.types.map(x=>x.trips))

 return <div className="dashboard-screen">
  <div className="dashboard-toolbar">
   <div><span className="dashboard-eyebrow">ӨГӨГДЛИЙН НЭГДСЭН ТОЙМ</span><p>Импортолсон рейс, падаан болон түлшний бодит бүртгэлийн мэдээлэл.</p></div>
   <div className="dashboard-toolbar-actions">
    <label><CalendarDays size={15}/><select value={period} onChange={e=>setPeriod(e.target.value)}><option value="all">Бүх хугацаа</option>{months.map(month=><option key={month} value={month}>{monthName(month)}</option>)}</select></label>
    <button type="button" onClick={()=>setReload(x=>x+1)} disabled={loading}><RefreshCw size={15}/> Шинэчлэх</button>
    <button type="button" className="primary" onClick={onNewTrip}><Plus size={15}/> Шинэ рейс</button>
   </div>
  </div>
  {error&&<div className="dashboard-error"><AlertTriangle size={17}/><span>{error}</span><button onClick={()=>setReload(x=>x+1)}>Дахин оролдох</button></div>}
  <div className="dashboard-kpis">
   <article className="dashboard-kpi"><div className="dashboard-kpi-icon"><ClipboardList size={19}/></div><div><small>Нийт рейс</small><strong>{loading?'—':fmt(totals.count,0)}</strong><span>{period==='all'?'Excel-ийн нэгтгэсэн бүртгэл':monthName(period)+' сарын бүртгэл'}</span></div></article>
   <article className="dashboard-kpi"><div className="dashboard-kpi-icon"><Weight size={19}/></div><div><small>Нийт ачсан жин</small><strong>{loading?'—':fmt(totals.loaded)+' тн'}</strong><span>Ачилтын цэвэр жингийн нийлбэр</span></div></article>
   <article className="dashboard-kpi"><div className="dashboard-kpi-icon"><CheckCircle2 size={19}/></div><div><small>Буулгалт бүртгэлтэй</small><strong>{loading?'—':fmt(totals.unloadedCount,0)}</strong><span>{loading?'':fmt(totals.unloaded)+' тн буулгасан жин'}</span></div></article>
   <article className="dashboard-kpi"><div className="dashboard-kpi-icon"><Wallet size={19}/></div><div><small>Тээврийн хөлс</small><strong>{loading?'—':money(totals.fee)}</strong><span>Excel-д бүртгэсэн төгрөгийн дүн</span></div></article>
  </div>
  <div className="dashboard-mini-kpis">
   <article><Truck size={18}/><div><small>Рейст ашигласан машин</small><b>{loading?'—':fmt(totals.vehicles,0)}</b></div></article>
   <article><Fuel size={18}/><div><small>{period==='all'?'Нийт түлшний зарцуулалт':monthName(period)+' · түлшний зарцуулалт'}</small><b>{loading?'—':fmt(fuelTotals.litres)+' л'}</b></div></article>
   <article><Activity size={18}/><div><small>{period==='all'?'Түлшний нийт дүн':monthName(period)+' · түлшний дүн'}</small><b>{loading?'—':money(fuelTotals.cost)}</b></div></article>
  </div>
  <div className="dashboard-panels">
   <section className="dashboard-panel dashboard-volume">
    <div className="dashboard-panel-head"><div><h2>Сар бүрийн ачилтын хэмжээ</h2><p>Нийт импортолсон рейсийн ачилтын цэвэр жин</p></div><span className="dashboard-legend"><i/> Ачилт · тн</span></div>
    {loading?<p className="empty">Графикийн мэдээлэл татаж байна...</p>:totals.monthly.length?<div className="dashboard-bars">{totals.monthly.map(item=><div className="dashboard-bar-column" key={item.month}><b>{fmt(item.tons,0)}</b><div className="dashboard-bar-track"><i style={{height:Math.max(3,item.tons/maxMonth*100)+'%'}}/></div><small>{monthName(item.month)}</small></div>)}</div>:<p className="empty">График харуулах мэдээлэл алга.</p>}
   </section>
   <section className="dashboard-panel dashboard-fuel-monthly">
    <div className="dashboard-panel-head"><div><h2>Сар бүрийн түлшний зарцуулалт</h2><p>Хоёр компанийн түлшний литрийн нийлбэр</p></div><span className="dashboard-legend"><i/> Зарцуулалт · л</span></div>
    {loading?<p className="empty">Түлшний мэдээлэл татаж байна...</p>:visibleFuelMonthly.length?<><div className="dashboard-bars">{visibleFuelMonthly.map(item=><div className="dashboard-bar-column" key={item.month} title={item.month+' · '+fmt(item.litres,0)+' л · '+item.records+' бүртгэл'}><b>{fmt(item.litres,0)}</b><div className="dashboard-bar-track"><i style={{height:Math.max(3,item.litres/maxFuelMonth*100)+'%'}}/></div><small>{monthName(item.month)}</small></div>)}</div><p className="dashboard-fuel-total">Харагдаж буй хугацаа: {fmt(visibleFuelTotal)} л · {visibleFuelMonthly.length} сар</p></>:<p className="empty">Сонгосон хугацаанд огноо болон литрийн утгатай түлшний бүртгэл олдсонгүй.</p>}
   </section>
  </div>
  <section className="dashboard-panel dashboard-types-full">
   <div className="dashboard-panel-head"><div><h2>Тээврийн төрлөөр</h2><p>Рейсийн тоо болон ачилтын хэмжээ</p></div></div>
   {loading?<p className="empty">Мэдээлэл татаж байна...</p>:totals.types.map(item=><div className="dashboard-type-row" key={item.name}><div><b>{item.name}</b><span>{fmt(item.trips,0)} рейс · {fmt(item.tons)} тн</span></div><div className="dashboard-type-track"><i style={{width:(item.trips/maxType*100)+'%'}}/></div></div>)}
  </section>
  <div className="dashboard-bottom-grid">
   <section className="dashboard-panel dashboard-attention">
    <div className="dashboard-panel-head"><div><h2>Анхаарах мэдээлэл</h2><p>Excel-д буулгалтын огноо эсвэл жин дутуу бүртгэл</p></div><AlertTriangle size={18}/></div>
    <div className="dashboard-attention-number">{loading?'—':fmt(totals.missingUnload,0)} <small>рейс</small></div>
    <p>Эдгээр мөрөнд буулгалтын мэдээлэл бүрэн орсон эсэхийг Рейс / падаан хэсгээс шалгана уу.</p>
    <button type="button" onClick={()=>onNavigate('trips')}>Рейс / падаан нээх <ArrowUpRight size={15}/></button>
   </section>
   <section className="dashboard-panel dashboard-completion">
    <div className="dashboard-panel-head"><div><h2>Буулгалтын бүртгэлийн явц</h2><p>Буулгалтын огноо эсвэл жинтэй мөрийн эзлэх хувь</p></div></div>
    <div className="dashboard-completion-track"><i style={{width:(loading||totals.count===0?0:totals.unloadedCount/totals.count*100)+'%'}}/></div>
    <div className="dashboard-completion-labels"><b>{loading?'—':fmt(totals.unloadedCount,0)+' бүртгэлтэй'}</b><span>{loading?'—':fmt(totals.missingUnload,0)+' мэдээлэл дутуу'}</span></div>
    <button type="button" onClick={()=>onNavigate('trips')}>Бүртгэл дэлгэрэнгүй <ArrowUpRight size={15}/></button>
   </section>
  </div>
  <section className="dashboard-panel dashboard-recent">
   <div className="dashboard-panel-head"><div><h2>Сүүлийн импортолсон рейсүүд</h2><p>Ачилтын огноогоор эрэмбэлсэн сүүлийн бүртгэл</p></div><button type="button" onClick={()=>onNavigate('trips')}>Бүгдийг харах <ArrowUpRight size={15}/></button></div>
   {loading?<p className="empty">Бүртгэл татаж байна...</p>:<div className="table-scroll"><table><thead><tr><th>АЧИЛТЫН ОГНОО</th><th>УЛСЫН ДУГААР</th><th>ЭЗЭМШИГЧ</th><th>ТЭЭВРИЙН ТӨРӨЛ</th><th>АЧСАН ЖИН</th><th>БУУЛГАСАН ЖИН</th><th>ТЭЭВРИЙН ХӨЛС</th></tr></thead><tbody>{totals.recent.map(row=><tr key={row.id}><td>{textOf(row,'Ачилт хийсэн огноо')||textOf(row,'Огноо')||'—'}</td><td><b className="mono">{textOf(row,'Тээврийн хэрэгслийн дугаар')||'—'}</b></td><td>{textOf(row,'Эзэмшигч')||'—'}</td><td>{textOf(row,'Тээврийн чиглэл')||'—'}</td><td>{fmt(numberOf(row,'Цэвэр жин(кг)'))} тн</td><td>{numberOf(row,'Буулгасан жин')?fmt(numberOf(row,'Буулгасан жин'))+' тн':'—'}</td><td>{money(numberOf(row,'Тээврийн хөлс'))}</td></tr>)}</tbody></table>{!totals.recent.length&&<p className="empty">Одоогоор мэдээлэл алга.</p>}</div>}
  </section>
  <p className="dashboard-source-note">Эх сурвалж: Supabase дахь “НИЙТ”, “Түлш ИХ говь”, “Түлш Сүүнгийн туяа” импортолсон Excel хуудас. Хугацааны сонголт нь рейсийн үзүүлэлт болон түлшний сарын графикт хамт үйлчилнэ.</p>
 </div>
}
