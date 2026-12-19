import {useEffect,useMemo,useState} from 'react'
import type {FormEvent} from 'react'
import {Camera,CheckCircle2,ChevronDown,Edit3,FileImage,FileSpreadsheet,Plus,Printer,RefreshCw,Save,Send,X} from 'lucide-react'
import {supabase} from './lib/supabase'
type Props={isAdmin:boolean;driverUsername?:string;driverName?:string;vehicles?:{plate:string}[];routes?:{name:string}[];onApproved?:()=>void}
type Report={id:string;driver_user_id:string;driver_username:string;driver_name:string;transport_direction:string;loading_date:string;vehicle_plate:string;loading_weighbridge:string;net_weight_kg:number;unloading_weighbridge:string;waybill_photo_path:string;status:string;admin_note:string|null;transport_trip_id?:string|null;created_at:string}
const directions=['AGV терминал цэнэг','Үндсэн тээврийн богино','ТТХК-ЦТТерминал УРТ','ЧТТерминал-Ганцмод','ЕТТ ЧТтерминал-Ганц мод'],loadingPlaces=['И ЭС Би Би ӨҮ','Бэх гурван'],unloadingPlaces=['Тахидаг хайрхан','Ёл ресурс','Таныговь','Ногоолин хэрлэн','Талын цэнхэг трейд']
const today=()=>new Date().toLocaleDateString('en-CA')
export default function DriverTripReports({isAdmin,driverUsername='',driverName='',vehicles=[],routes=[],onApproved}:Props){
 const [reports,setReports]=useState<Report[]>([]),[formOpen,setFormOpen]=useState(false),[loading,setLoading]=useState(true),[sending,setSending]=useState(false),[toast,setToast]=useState(''),[direction,setDirection]=useState(''),[date,setDate]=useState(today()),[vehicle,setVehicle]=useState(''),[loadingPlace,setLoadingPlace]=useState(''),[weight,setWeight]=useState(''),[unloadingPlace,setUnloadingPlace]=useState(''),[photo,setPhoto]=useState<File|null>(null),[preview,setPreview]=useState(''),[photoUrls,setPhotoUrls]=useState<Record<string,string>>({}),[editing,setEditing]=useState<Report|null>(null),[editForm,setEditForm]=useState({direction:'',date:today(),vehicle:'',loadingPlace:'',weight:'',unloadingPlace:''}),[savingEdit,setSavingEdit]=useState(false),[reviewingId,setReviewingId]=useState<string|null>(null)
 const load=async()=>{setLoading(true);const q=supabase.from('driver_trip_submissions').select('*').order('created_at',{ascending:false});const {data,error}=isAdmin?await q:await q.eq('driver_username',driverUsername);if(error)setToast('Мэдээлэл татахад алдаа: '+error.message);else setReports((data||[]) as Report[]);setLoading(false)}
 useEffect(()=>{void load()},[isAdmin,driverUsername])
 useEffect(()=>{if(!photo){setPreview('');return}const u=URL.createObjectURL(photo);setPreview(u);return()=>URL.revokeObjectURL(u)},[photo])
 useEffect(()=>{if(isAdmin&&reports.length){void Promise.all(reports.map(async r=>{const {data}=await supabase.storage.from('driver-waybill-photos').createSignedUrl(r.waybill_photo_path,3600);return [r.id,data?.signedUrl||''] as const})).then(p=>setPhotoUrls(Object.fromEntries(p)))}},[isAdmin,reports])
 const vehicleOptions=useMemo(()=>[...new Set(vehicles.map(v=>v.plate).filter(Boolean))],[vehicles]),routeOptions=useMemo(()=>[...new Set([...routes.map(r=>r.name),...directions])],[routes])
 const submit=async(e:FormEvent)=>{e.preventDefault();if(!direction.trim()||!date||!vehicle.trim()||!loadingPlace.trim()||!unloadingPlace.trim()||!photo||!Number.isFinite(Number(weight))||Number(weight)<=0){setToast('Бүх талбарыг бөглөж, падааны зураг хавсаргана уу.');return}if(!['image/jpeg','image/png','image/webp'].includes(photo.type)||photo.size>10*1024*1024){setToast('JPG, PNG, WEBP зураг 10 MB-аас бага байх ёстой.');return}setSending(true);try{const {data:{user},error:userError}=await supabase.auth.getUser();if(userError||!user)throw new Error('Нэвтрэх эрхээ шалгана уу.');const ext=photo.type==='image/png'?'png':photo.type==='image/webp'?'webp':'jpg',path=user.id+'/'+crypto.randomUUID()+'.'+ext;const {error:uploadError}=await supabase.storage.from('driver-waybill-photos').upload(path,photo,{contentType:photo.type,upsert:false});if(uploadError)throw uploadError;const {error:insertError}=await supabase.from('driver_trip_submissions').insert({driver_user_id:user.id,driver_username:driverUsername,driver_name:driverName,transport_direction:direction.trim(),loading_date:date,vehicle_plate:vehicle.trim(),loading_weighbridge:loadingPlace.trim(),net_weight_kg:Number(weight),unloading_weighbridge:unloadingPlace.trim(),waybill_photo_path:path});if(insertError)throw insertError;setDirection('');setDate(today());setVehicle('');setLoadingPlace('');setWeight('');setUnloadingPlace('');setPhoto(null);setFormOpen(false);setToast('Мэдээлэл болон падааны зураг удирдлагад илгээгдлээ.');await load()}catch(err){setToast(err instanceof Error?err.message:'Илгээхэд алдаа гарлаа.')}finally{setSending(false)}}
 const startEdit=(r:Report)=>{
  if(r.status!=='Хүлээгдэж буй'||r.transport_trip_id){setToast('Зөвхөн үндсэн рейст баталгаажаагүй, хүлээгдэж буй мэдээллийг засна.');return}
  setEditing(r)
  setEditForm({direction:r.transport_direction,date:r.loading_date,vehicle:r.vehicle_plate,loadingPlace:r.loading_weighbridge,weight:String(r.net_weight_kg),unloadingPlace:r.unloading_weighbridge})
 }
 const saveEdit=async(e:FormEvent)=>{
  e.preventDefault()
  if(!editing)return
  const n=Number(editForm.weight)
  if(!editForm.direction.trim()||!editForm.date||!editForm.vehicle.trim()||!editForm.loadingPlace.trim()||!editForm.unloadingPlace.trim()||!Number.isFinite(n)||n<=0){setToast('Бүх талбарыг зөв бөглөнө үү.');return}
  setSavingEdit(true);setToast('')
  try{
   const {data,error}=await supabase.from('driver_trip_submissions').update({
    transport_direction:editForm.direction.trim(),loading_date:editForm.date,vehicle_plate:editForm.vehicle.trim().toUpperCase(),
    loading_weighbridge:editForm.loadingPlace.trim(),net_weight_kg:n,unloading_weighbridge:editForm.unloadingPlace.trim()
   }).eq('id',editing.id).eq('status','Хүлээгдэж буй').is('transport_trip_id',null).select('id').maybeSingle()
   if(error)throw error
   if(!data)throw new Error('Энэ мэдээлэл аль хэдийн шийдвэрлэгдсэн байна. Жагсаалтыг шинэчилнэ үү.')
   setEditing(null);setToast('Жолоочийн илгээсэн мэдээллийг засаж хадгаллаа.');await load()
  }catch(err){setToast(err instanceof Error?err.message:'Засвар хадгалахад алдаа гарлаа.')}
  finally{setSavingEdit(false)}
 }
 const downloadCsv=()=>{
  const rows=[
   ['Огноо','Жолооч','Тээврийн чиглэл','Машины дугаар','Ачсан пүүний газар','Цэвэр жин (кг)','Буулгах пүүний газар','Төлөв','Буцаасан тайлбар','Үндсэн рейс ID'],
   ...reports.map(r=>[r.loading_date,r.driver_name,r.transport_direction,r.vehicle_plate,r.loading_weighbridge,r.net_weight_kg,r.unloading_weighbridge,r.status,r.admin_note||'',r.transport_trip_id||''])
  ]
  const csv=rows.map(row=>row.map(value=>'"'+String(value??'').replace(/"/g,'""')+'"').join(',')).join('\r\n')
  const blob=new Blob([String.fromCharCode(0xfeff),csv],{type:'text/csv;charset=utf-8'})
  const url=URL.createObjectURL(blob),a=document.createElement('a')
  a.href=url;a.download='joloochiin-reysiin-medeelel-'+today()+'.csv';a.click();URL.revokeObjectURL(url)
 }
 const review=async(r:Report,status:'Баталгаажсан'|'Буцаасан')=>{
  if(reviewingId)return
  if(status==='Баталгаажсан'){
   setReviewingId(r.id);setToast('')
   try{
    const {error}=await supabase.rpc('approve_driver_trip_submission',{p_submission_id:r.id})
    if(error)throw error
    setToast('Мэдээлэл баталгаажиж үндсэн рейсэд холбогдлоо. Санхүүгийн тооцоог тусад нь шалгана.')
    await load()
    onApproved?.()
   }catch(err){setToast(err instanceof Error?err.message:'Батлах үед алдаа гарлаа.')}
   finally{setReviewingId(null)}
   return
  }
  const adminNote=window.prompt('Буцаах шалтгаан бичнэ үү.')
  if(!adminNote?.trim())return
  setReviewingId(r.id);setToast('')
  try{
   const {data:{user},error:userError}=await supabase.auth.getUser()
   if(userError)throw userError
   const {error}=await supabase.from('driver_trip_submissions').update({status,admin_note:adminNote.trim(),reviewed_at:new Date().toISOString(),reviewed_by:user?.id||null}).eq('id',r.id).eq('status','Хүлээгдэж буй')
   if(error)throw error
   setToast('Мэдээллийг шалтгаантай буцаалаа.');await load()
  }catch(err){setToast(err instanceof Error?err.message:'Буцаах үед алдаа гарлаа.')}
  finally{setReviewingId(null)}
 }
 return <section className="panel driver-report-panel"><div className="head"><div><h2>{isAdmin?'Жолоочоос ирсэн рейсийн мэдээлэл':'Рейсийн мэдээлэл илгээх'}</h2><p>{isAdmin?'Жолоочийн бөглөсөн мэдээлэл болон падааны зургийг шалгана.':'Мэдээллээ бөглөж, падааны зургаа хавсаргана уу.'}</p></div>{isAdmin?<div className="driver-report-header-actions"><button type="button" onClick={downloadCsv} disabled={!reports.length}><FileSpreadsheet size={15}/> CSV татах</button><button type="button" onClick={()=>window.print()} disabled={!reports.length}><Printer size={15}/> Хэвлэх</button><button type="button" onClick={()=>void load()}><RefreshCw size={15}/> Шинэчлэх</button></div>:<button type="button" className="driver-report-toggle" aria-expanded={formOpen} onClick={()=>setFormOpen(v=>!v)}>{formOpen?<><X size={15}/> Хаах</>:<><Plus size={15}/> Мэдээлэл нэмэх</>}<ChevronDown size={14} className={formOpen?'is-open':''}/></button>}</div>
 {!isAdmin&&formOpen&&<form className="driver-report-form" onSubmit={submit}>
 <label>Тээврийн чиглэл *<input list="report-directions" value={direction} onChange={e=>setDirection(e.target.value)} placeholder="Сонгох эсвэл бичих"/><datalist id="report-directions">{routeOptions.map(x=><option key={x} value={x}/>)}</datalist></label>
 <label>Ачилт хийсэн огноо *<input type="date" value={date} onChange={e=>setDate(e.target.value)}/></label><label>Овог, нэр<input value={driverName} readOnly/></label>
 <label>Тээврийн хэрэгслийн дугаар *<input list="report-vehicles" value={vehicle} onChange={e=>setVehicle(e.target.value)} placeholder="Сонгох эсвэл бичих"/><datalist id="report-vehicles">{vehicleOptions.map(x=><option key={x} value={x}/>)}</datalist></label>
 <label>Ачсан пүүний газар *<input list="report-loading" value={loadingPlace} onChange={e=>setLoadingPlace(e.target.value)} placeholder="Сонгох эсвэл бичих"/><datalist id="report-loading">{loadingPlaces.map(x=><option key={x} value={x}/>)}</datalist></label>
 <label>Цэвэр жин (кг) *<input type="number" min="0.1" step="0.1" value={weight} onChange={e=>setWeight(e.target.value)} placeholder="Жинг кг-аар"/></label>
 <label>Буулгах пүүний газар *<input list="report-unloading" value={unloadingPlace} onChange={e=>setUnloadingPlace(e.target.value)} placeholder="Сонгох эсвэл бичих"/><datalist id="report-unloading">{unloadingPlaces.map(x=><option key={x} value={x}/>)}</datalist></label>
 <div className="driver-photo-field"><span>Падааны зураг *</span><label className="driver-photo-picker"><input type="file" accept="image/jpeg,image/png,image/webp" capture="environment" onChange={e=>setPhoto(e.target.files?.[0]||null)}/>{preview?<img src={preview} alt="Падааны урьдчилсан зураг"/>:<><Camera size={22}/><b>Зураг сонгох / Камер нээх</b><small>JPG, PNG, WEBP · 10 MB хүртэл</small></>}</label>{photo&&<button type="button" className="driver-photo-remove" onClick={()=>setPhoto(null)}><X size={14}/> Зураг солих</button>}</div>
 <div className="driver-report-submit"><button className="primary" type="submit" disabled={sending}>{sending?'Илгээж байна...':'Удирдлагад илгээх'} <Send size={15}/></button></div></form>}
 {isAdmin&&editing&&<div className="driver-report-edit-backdrop" role="presentation"><form className="driver-report-edit-modal" onSubmit={saveEdit} role="dialog" aria-modal="true" aria-labelledby="driver-report-edit-title"><div className="driver-report-edit-head"><div><span>ЖОЛООЧИЙН ИЛГЭЭЛТ</span><h3 id="driver-report-edit-title">Мэдээлэл засах</h3></div><button type="button" onClick={()=>setEditing(null)} aria-label="Хаах"><X size={18}/></button></div><div className="driver-report-edit-grid"><label>Тээврийн чиглэл<input value={editForm.direction} onChange={e=>setEditForm(v=>({...v,direction:e.target.value}))}/></label><label>Ачилт хийсэн огноо<input type="date" value={editForm.date} onChange={e=>setEditForm(v=>({...v,date:e.target.value}))}/></label><label>Машины дугаар<input value={editForm.vehicle} onChange={e=>setEditForm(v=>({...v,vehicle:e.target.value.toUpperCase()}))}/></label><label>Ачсан пүүний газар<input value={editForm.loadingPlace} onChange={e=>setEditForm(v=>({...v,loadingPlace:e.target.value}))}/></label><label>Цэвэр жин (кг)<input type="number" min="0.1" step="0.1" value={editForm.weight} onChange={e=>setEditForm(v=>({...v,weight:e.target.value}))}/></label><label>Буулгах пүүний газар<input value={editForm.unloadingPlace} onChange={e=>setEditForm(v=>({...v,unloadingPlace:e.target.value}))}/></label></div><p className="driver-report-edit-hint">Падааны эх зураг хэвээр хадгалагдана. Батлагдсан рейсийг энэ цонхоор өөрчлөхгүй.</p><div className="driver-report-edit-footer"><button type="button" onClick={()=>setEditing(null)} disabled={savingEdit}>Болих</button><button className="primary" type="submit" disabled={savingEdit}>{savingEdit?'Хадгалж байна...':<><Save size={15}/> Хадгалах</>}</button></div></form></div>} {toast&&<p className="driver-report-toast" role="status">{toast}</p>}<div className="driver-report-list-head"><b>{isAdmin?'Ирсэн мэдээллүүд':'Миний илгээсэн мэдээлэл'}</b><span>{reports.length} бүртгэл</span></div>
 {loading?<p className="empty">Мэдээлэл уншиж байна...</p>:!reports.length?<p className="empty">Одоогоор илгээсэн мэдээлэл алга.</p>:<div className="table-scroll"><table className="driver-report-table"><thead><tr><th>ОГНОО</th><th>ЖОЛООЧ</th><th>ЧИГЛЭЛ</th><th>МАШИН</th><th>АЧСАН ПҮҮ</th><th>ЦЭВЭР ЖИН</th><th>БУУЛГАХ ПҮҮ</th><th>ПАДААН</th><th>ТӨЛӨВ</th>{isAdmin&&<th>ҮЙЛДЭЛ</th>}</tr></thead><tbody>{reports.map(r=><tr key={r.id}><td>{r.loading_date}</td><td>{r.driver_name}</td><td>{r.transport_direction}</td><td>{r.vehicle_plate}</td><td>{r.loading_weighbridge}</td><td>{Number(r.net_weight_kg).toLocaleString('mn-MN')} кг</td><td>{r.unloading_weighbridge}</td><td>{photoUrls[r.id]?<a href={photoUrls[r.id]} target="_blank" rel="noreferrer" className="driver-report-photo-link"><FileImage size={15}/> Зураг харах</a>:'—'}</td><td><span className={'pill '+(r.status==='Баталгаажсан'?'ok':r.status==='Буцаасан'?'wait':'info')}>{r.status}</span>{r.admin_note&&<small>{r.admin_note}</small>}{r.transport_trip_id&&<small>Рейс ID: {r.transport_trip_id.slice(0,8)}</small>}</td>{isAdmin&&<td><div className="driver-report-actions">{r.status==='Хүлээгдэж буй'&&!r.transport_trip_id&&<><button type="button" className="driver-report-edit-button" disabled={reviewingId===r.id} onClick={()=>startEdit(r)}><Edit3 size={13}/> Засах</button><button type="button" disabled={reviewingId===r.id} onClick={()=>void review(r,'Баталгаажсан')}>{reviewingId===r.id?'Баталж байна...':<><CheckCircle2 size={14}/> Батлах</>}</button><button type="button" className="driver-report-reject" disabled={reviewingId===r.id} onClick={()=>void review(r,'Буцаасан')}>Буцаах</button></>}{r.transport_trip_id&&<span className="driver-report-linked-trip">Үндсэн рейст орсон</span>}</div></td>}</tr>)}</tbody></table></div>}</section>
}