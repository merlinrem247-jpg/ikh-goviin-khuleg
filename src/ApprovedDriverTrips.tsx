import {useCallback,useEffect,useMemo,useState} from 'react'
import {RefreshCw,Search} from 'lucide-react'
import {supabase} from './lib/supabase'

type TripRow={
 id:string
 trip_code:string|null
 loading_at:string|null
 route_name:string|null
 vehicle_plate_snapshot:string|null
 loaded_tons:number|null
 loading_scale:string|null
 review_status:string
 calculation_check:string
 status:string
}
type DriverRow={id:string;full_name:string}
type AssignmentRow={trip_id:string;driver_id:string}

const dateLabel=(value:string|null)=>{
 if(!value)return '—'
 const date=new Date(value)
 return Number.isNaN(date.getTime())?'—':date.toLocaleString('mn-MN',{timeZone:'Asia/Ulaanbaatar',year:'numeric',month:'2-digit',day:'2-digit'})
}

export default function ApprovedDriverTrips({refreshKey=0}:{refreshKey?:number}){
 const [rows,setRows]=useState<TripRow[]>([])
 const [driverNames,setDriverNames]=useState<Record<string,string>>({})
 const [loading,setLoading]=useState(true)
 const [error,setError]=useState('')
 const [search,setSearch]=useState('')

 const load=useCallback(async()=>{
  setLoading(true);setError('')
  try{
   const {data:tripData,error:tripError}=await supabase
    .from('transport_trips')
    .select('id,trip_code,loading_at,route_name,vehicle_plate_snapshot,loaded_tons,loading_scale,review_status,calculation_check,status')
    .like('trip_code','DR-%')
    .order('loading_at',{ascending:false})
    .limit(100)
   if(tripError)throw tripError
   const trips=(tripData||[]) as TripRow[]
   setRows(trips)
   if(!trips.length){setDriverNames({});return}

   const tripIds=trips.map(row=>row.id)
   const {data:assignmentData,error:assignmentError}=await supabase
    .from('transport_trip_drivers')
    .select('trip_id,driver_id')
    .in('trip_id',tripIds)
   if(assignmentError)throw assignmentError
   const assignments=(assignmentData||[]) as AssignmentRow[]
   const driverIds=[...new Set(assignments.map(row=>row.driver_id))]
   if(!driverIds.length){setDriverNames({});return}

   const {data:driverData,error:driverError}=await supabase
    .from('fleet_drivers')
    .select('id,full_name')
    .in('id',driverIds)
   if(driverError)throw driverError
   const namesById:Record<string,string>={}
   ;((driverData||[]) as DriverRow[]).forEach(row=>{namesById[row.id]=row.full_name||'—'})
   const namesByTrip:Record<string,string[]>={}
   assignments.forEach(row=>{
    const name=namesById[row.driver_id]
    if(!name)return
    ;(namesByTrip[row.trip_id]??=[]).push(name)
   })
   const combined:Record<string,string>={}
   Object.entries(namesByTrip).forEach(([tripId,names])=>{combined[tripId]=names.join(', ')})
   setDriverNames(combined)
  }catch(err){
   setError(err instanceof Error?err.message:'Жолоочоос баталгаажсан рейсүүдийг татаж чадсангүй.')
  }finally{setLoading(false)}
 },[])

 useEffect(()=>{void load()},[load,refreshKey])

 const visibleRows=useMemo(()=>rows.filter(row=>[
  row.trip_code,row.route_name,row.vehicle_plate_snapshot,driverNames[row.id],row.loading_scale
 ].join(' ').toLocaleLowerCase('mn-MN').includes(search.trim().toLocaleLowerCase('mn-MN'))),[rows,driverNames,search])

 return <section className="panel approved-driver-trips">
  <div className="head">
   <div>
    <h2>Үндсэн санд орсон жолоочийн рейс</h2>
    <div className="approved-driver-trips-meta">
     <span>Баталгаажсан мэдээлэл · Supabase-ийн үндсэн рейсийн сангаас</span>
     <span className="approved-driver-trips-count">{rows.length}</span>
    </div>
   </div>
   <div className="approved-driver-trips-tools">
    <label className="search"><Search size={14}/><input value={search} onChange={event=>setSearch(event.target.value)} placeholder="Рейс, машин, жолооч хайх..."/></label>
    <button type="button" onClick={()=>void load()} disabled={loading}><RefreshCw size={14}/> Шинэчлэх</button>
   </div>
  </div>
  {error&&<p className="approved-driver-trips-error">{error}</p>}
  <div className="approved-driver-trips-scroll">
   <table>
    <thead><tr><th>АЧИЛТЫН ОГНОО</th><th>РЕЙСИЙН ДУГААР</th><th>ЧИГЛЭЛ</th><th>УЛСЫН ДУГААР</th><th>ЖОЛООЧ</th><th>АЧСАН ЖИН</th><th>САНХҮҮГИЙН ТӨЛӨВ</th></tr></thead>
    <tbody>
     {visibleRows.map(row=><tr key={row.id}>
      <td>{dateLabel(row.loading_at)}</td>
      <td><span className="approved-trip-code">{row.trip_code||'—'}</span></td>
      <td>{row.route_name||'—'}{row.loading_scale&&<small>Ачилтын пүү: {row.loading_scale}</small>}</td>
      <td>{row.vehicle_plate_snapshot||'—'}</td>
      <td>{driverNames[row.id]||'Жолооч холбоогүй'}</td>
      <td>{Number(row.loaded_tons||0).toLocaleString('mn-MN',{maximumFractionDigits:3})} тн</td>
      <td><span className="approved-trip-finance">{row.review_status==='approved'?'Санхүү баталсан':row.review_status==='rejected'?'Буцаасан':'Хүлээгдэж байна'}</span></td>
     </tr>)}
    </tbody>
   </table>
   {!loading&&!error&&!visibleRows.length&&<p className="approved-driver-trips-empty">{rows.length?'Хайлтад тохирох рейс олдсонгүй.':'Жолоочийн баталгаажсан рейс одоогоор алга.'}</p>}
   {loading&&<p className="approved-driver-trips-empty">Үндсэн рейсийн мэдээлэл татаж байна...</p>}
  </div>
 </section>
}
