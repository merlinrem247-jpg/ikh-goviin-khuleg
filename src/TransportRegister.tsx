import {useEffect,useMemo,useState} from 'react'
import {Plus,Search,Truck,Users,Package,ArrowRight,CheckCircle2,Warehouse,Download} from 'lucide-react'
import { supabase } from './lib/supabase'
type Driver={id:string;name:string;phone:string}
type Vehicle={id:string;plate:string;trailer:string;owner:string;ownership?:'company'|'private'}
type Leg={id:string;kind:'mine'|'khad'|'port';vehicleId:string;driverIds:string[];date:string;ticket:string;gross:number;tare:number;net:number;status:'pending'|'done'}
type Trip={id:string;createdAt:string;mode:'direct'|'transship';mineTicket:string;coalType:string;contract:string;mineLeg:Leg;khadMode:'transload'|'warehouse'|'';khadIn?:Leg;khadOut?:Leg;portLeg?:Leg;status:string;accountingType?:string;owner?:string;carrier?:string;route?:string;trailerType?:string;loadingScale?:string;loadingRate?:number;unloadDate?:string;unloadNet?:number;unloadTicket?:string;shortage?:number;paperwork?:number;loadUnloadFee?:number;exchangeRate?:number;extraCosts?:number}
type ImportedExcelRow={id:string;row_number:number;row_data:Record<string,unknown>;sheet_name:string}
type ExcelRecord={id:string;sheet:string;date:string;tripNo:string;vehicle:string;driver:string;ticket:string;weight:string;amount:string;note:string;values?:Record<string,string>;computed?:Record<string,string>}
type FuelEntry={id:string;date:string;vehicleId:string;driverId:string;litres:number;unitPrice:number;note:string}
type AdvanceEntry={id:string;date:string;driverId:string;amount:number;note:string}
type DeductionEntry={id:string;date:string;driverId:string;amount:number;reason:string;status:'pending'|'confirmed'}
type DB={drivers:Driver[];vehicles:Vehicle[];trips:Trip[];records?:ExcelRecord[];fuelEntries?:FuelEntry[];advances?:AdvanceEntry[];deductions?:DeductionEntry[]}

type Field={key:string;label:string;kind?:'text'|'number'|'date'}
type Sheet={title:string;fields:Field[];calc?:(v:Record<string,string>)=>Record<string,string>}
const num=(v:string|undefined)=>Number(v)||0
const money=(v:number)=>String(Math.round(v*100)/100)
const sheets:Record<string,Sheet>={
'НИЙТ':{title:'НИЙТ',fields:[
{key:'month',label:'Огноо / сар'},{key:'trip',label:'Рейс',kind:'number'},{key:'owner',label:'Эзэмшигч'},{key:'carrier',label:'Тээвэр хийсэн байгууллага'},{key:'route',label:'Тээврийн чиглэл'},{key:'loadDate',label:'Ачилт хийсэн огноо',kind:'date'},{key:'vehicle',label:'Тээврийн хэрэгслийн дугаар'},{key:'trailer',label:'Чиргүүлийн төрөл'},{key:'scale',label:'Ачсан пүүний газар'},{key:'loadTicket',label:'Ачилтын падааны дугаар'},{key:'loadWeight',label:'Цэвэр жин (тн)',kind:'number'},{key:'loadRate',label:'Ханш',kind:'number'},{key:'unloadDate',label:'Буулгасан он сар',kind:'date'},{key:'unloadWeight',label:'Буулгасан жин',kind:'number'},{key:'unloadTicket',label:'Буулгалтын падааны дугаар'},{key:'shortage',label:'Дутагдал',kind:'number'},{key:'paperwork',label:'Бүрдүүлэл',kind:'number'},{key:'loadUnload',label:'Ачиж буулгах',kind:'number'},{key:'exchangeRate',label:'Ханш (₮)',kind:'number'}],
calc:v=>{const p=num(v.loadRate)*num(v.unloadWeight),t=p-num(v.shortage)-num(v.paperwork)-num(v.loadUnload),w=t*num(v.exchangeRate);return {totalYuan:money(p),net:money(t),transportFee:money(w),deduction:money(w*.1)}}},
'Үндсэн':{title:'Үндсэн',fields:[
{key:'month',label:'Огноо / сар'},{key:'trip',label:'Рейс',kind:'number'},{key:'owner',label:'Эзэмшигч'},{key:'carrier',label:'Тээвэр хийсэн байгууллага'},{key:'route',label:'Тээврийн чиглэл'},{key:'loadDate',label:'Ачилт хийсэн огноо',kind:'date'},{key:'vehicle',label:'Тээврийн хэрэгслийн дугаар'},{key:'trailer',label:'Чиргүүлийн төрөл'},{key:'scale',label:'Ачсан пүүний газар'},{key:'loadTicket',label:'Ачилтын падааны дугаар'},{key:'loadWeight',label:'Цэвэр жин (тн)',kind:'number'},{key:'loadRate',label:'Ханш',kind:'number'},{key:'unloadDate',label:'Буулгасан он сар',kind:'date'},{key:'unloadWeight',label:'Буулгасан жин',kind:'number'},{key:'unloadTicket',label:'Буулгалтын падааны дугаар'},{key:'shortage',label:'Дутагдал',kind:'number'},{key:'paperwork',label:'Бүрдүүлэл',kind:'number'},{key:'loadUnload',label:'Ачиж буулгах',kind:'number'},{key:'exchangeRate',label:'Ханш (₮)',kind:'number'},{key:'scaleCost',label:'Пүү',kind:'number'},{key:'umnegovi',label:'Өмнөговь кропраци',kind:'number'},{key:'gps',label:'ЖИ ПИ ЭС',kind:'number'},{key:'sz',label:'с зөв автотээвэрт',kind:'number'}],
calc:v=>{const p=num(v.loadRate)*num(v.unloadWeight),t=p-num(v.shortage)-num(v.paperwork)-num(v.loadUnload),w=t*num(v.exchangeRate),x=w*.1,c=x+num(v.scaleCost)+num(v.umnegovi)+num(v.gps)+num(v.sz);return {totalYuan:money(p),net:money(t),transportFee:money(w),deduction:money(x),totalCost:money(c),payable:money(w-c)}}},
'China energi МТЗ':{title:'China energi МТЗ',fields:[
{key:'month',label:'Огноо / сар'},{key:'trip',label:'Рейс',kind:'number'},{key:'owner',label:'Эзэмшигч'},{key:'carrier',label:'Тээвэр хийсэн байгууллага'},{key:'route',label:'Тээврийн чиглэл'},{key:'loadDate',label:'Ачилт хийсэн огноо',kind:'date'},{key:'vehicle',label:'Тээврийн хэрэгслийн дугаар'},{key:'trailer',label:'Чиргүүлийн төрөл'},{key:'scale',label:'Ачсан пүүний газар'},{key:'ticket',label:'Падааны дугаар'},{key:'weight',label:'Цэвэр жин (тн)',kind:'number'},{key:'rate',label:'Ханш',kind:'number'},{key:'paperwork',label:'Бүрдүүлэл',kind:'number'},{key:'net',label:'Цэвэр дүн',kind:'number'},{key:'fee',label:'Тээврийн хөлс',kind:'number'},{key:'deduction',label:'Компаны суутгал',kind:'number'},{key:'development',label:'Хөгжил хөрөнгө оруулалт',kind:'number'},{key:'operating',label:'ҮА зардал',kind:'number'},{key:'payable',label:'Гарт олгох',kind:'number'}]},
'Түлш ИХ говь':{title:'Түлш · Их говь',fields:[
{key:'rowNo',label:'№',kind:'number'},{key:'month',label:'Сар'},{key:'station',label:'ШТС'},{key:'stationNo',label:'ШТС №'},{key:'date',label:'Огноо',kind:'date'},{key:'vehicle',label:'Улсын дугаар'},{key:'driver',label:'Ачсан жолооч'},{key:'fuelType',label:'Шатахууны төрөл'},{key:'litres',label:'Литр',kind:'number'},{key:'unitPrice',label:'Нэгж үнэ',kind:'number'}],
calc:v=>({total:money(num(v.litres)*num(v.unitPrice))})},
'Түлш Сүүнгийн туяа':{title:'Түлш · Сүүнгийн туяа',fields:[
{key:'month',label:'Огноо / сар'},{key:'station',label:'ШТС'},{key:'branch',label:'Салбар/нэгж'},{key:'date',label:'Авсан огноо',kind:'date'},{key:'vehicle',label:'ТХ дугаар'},{key:'driver',label:'Жолооч нэр'},{key:'fuelType',label:'Шатахууны төрөл'},{key:'litres',label:'Литр /дт',kind:'number'},{key:'unitPrice',label:'Нэгж үнэ',kind:'number'}],
calc:v=>({total:money(num(v.litres)*num(v.unitPrice))})},
'Зам Сүүнгийн туяа':{title:'Зам · Сүүнгийн туяа',fields:[
{key:'month',label:'Сар'},{key:'post',label:'Пост'},{key:'date',label:'Огноо, цаг'},{key:'transportType',label:'Тээврийн төрөл'},{key:'route',label:'Чиглэл'},{key:'vehicle',label:'ТХ дугаар'},{key:'weight',label:'Цэвэр жин',kind:'number'},{key:'company',label:'Компани нэр'},{key:'mine',label:'Уурхай'},{key:'feeBase',label:'Постын төлбөр',kind:'number'},{key:'feeTax',label:'Нэмэлт төлбөр',kind:'number'},{key:'feeTotal',label:'Нийт төлбөр',kind:'number'}]},
'Зам сүүн':{title:'Зам · Сүүн',fields:[
{key:'month',label:'Пост / сар'},{key:'date',label:'Огноо, цаг'},{key:'transportType',label:'Тээврийн төрөл'},{key:'route',label:'Чиглэл'},{key:'vehicle',label:'ТХ дугаар'},{key:'weight',label:'Цэвэр жин',kind:'number'},{key:'company',label:'Компани нэр'},{key:'location',label:'Байршил'},{key:'mine',label:'Уурхай'},{key:'feeBase',label:'Төлбөр 1',kind:'number'},{key:'feeTax',label:'Төлбөр 2',kind:'number'},{key:'feeTotal',label:'Нийт төлбөр',kind:'number'}]},
'Цалин':{title:'Цалин',fields:[
{key:'__EMPTY',label:'Тээврийн төрөл'},{key:'Ачсан огноо',label:'Ачсан огноо',kind:'date'},{key:'Буулгасан огноо',label:'Улсын дугаар'},{key:'Улсын дугаар',label:'Ачсан тн',kind:'number'},{key:'Ачсан тн',label:'Буулгасан тн',kind:'number'},{key:'__EMPTY_1',label:'Бодогдсон нийт юань',kind:'number'},{key:'Бодогдсон нийт юань',label:'Жолоочийн нэр'},{key:'Жолоочийн нэрс',label:'Дансны дугаар'},{key:'Утас',label:'Утас'},{key:'Буудал',label:'Бодогдсон юань',kind:'number'},{key:'Бодогдсон юань',label:'Ханш',kind:'number'},{key:'Пүүний төлбөр',label:'Пүүний төлбөр',kind:'number'},{key:'Ачилтын мөнгө',label:'Ачилтын мөнгө',kind:'number'},{key:'__EMPTY_2',label:'Бодогдсон цалин',kind:'number'},{key:'Урьдчилгаа ',label:'Урьдчилгаа',kind:'number'},{key:'Олгосон мөнгө ',label:'Олгосон огноо',kind:'date'}],
calc:v=>{const gross=num(v['Буудал']),rate=num(v['Бодогдсон юань']),salary=num(v['__EMPTY_2']);return {gross:money(gross),exchangeRate:money(rate),salary:money(salary),paid:money(salary-num(v['Урьдчилгаа ']))}}}
}
type Props={drivers?:{name:string;phone:string}[];vehicles?:{plate:string;model?:string}[];section?:'transport'|'fleet'|'settlement'|'dashboard'}
const key='ikhgoviin-transport-register-v1'
const blank:DB={drivers:[],vehicles:[],trips:[],records:[],fuelEntries:[],advances:[],deductions:[]}
const uid=()=>String(Date.now())+'-'+Math.random().toString(36).slice(2,7)
const fmt=(n:number)=>new Intl.NumberFormat('mn-MN',{maximumFractionDigits:2}).format(n)
const today=()=>new Date().toISOString().slice(0,16)
export default function TransportRegister({drivers:sourceDrivers=[],vehicles:sourceVehicles=[],section='transport'}:Props){
 const [db,setDb]=useState<DB>(()=>{try{return {...blank,...JSON.parse(localStorage.getItem(key)||'{}')}}catch{return blank}})
 const [tab,setTab]=useState<string>(section==='fleet'?'fuelIG':section==='settlement'?'salary':section==='dashboard'?'total':'trips')
 const [recordSheet,setRecordSheet]=useState('НИЙТ')
 const [importedRows,setImportedRows]=useState<ImportedExcelRow[]>([])
 const [importedTotal,setImportedTotal]=useState(0)
 const [importedPage,setImportedPage]=useState(0)
 const [importedSearch,setImportedSearch]=useState('')
 const [importedLoading,setImportedLoading]=useState(false)
 const [importedError,setImportedError]=useState('')
 const [editingImported,setEditingImported]=useState<ImportedExcelRow|null>(null)
 const [importedDraft,setImportedDraft]=useState<Record<string,string>>({})
 const [savingImported,setSavingImported]=useState(false)
 const [recordOpen,setRecordOpen]=useState(false)
 const [recordDraft,setRecordDraft]=useState<Record<string,string>>({})
 const [search,setSearch]=useState('')
 const [show,setShow]=useState(false)
 const [formStep,setFormStep]=useState(1)
 const [editing,setEditing]=useState<Trip|null>(null)
 const [toast,setToast]=useState('')
 const [draft,setDraft]=useState({mode:'direct' as 'direct'|'transship',coalType:'Нүүрс',contract:'',mineTicket:'',mineVehicle:'',mineDrivers:[] as string[],mineDate:today(),mineNet:'',accountingType:'Үндсэн тээвэр',owner:'',carrier:'Их говийн хүлэгүүд ХХК',route:'',trailerType:'Давхар',loadingScale:'',loadingRate:'',unloadDate:'',unloadNet:'',unloadTicket:'',shortage:'0',paperwork:'0',loadUnloadFee:'0',exchangeRate:'',extraCosts:'0',khadMode:'transload' as 'transload'|'warehouse',khadVehicle:'',khadDrivers:[] as string[],khadDate:today(),portVehicle:'',portDrivers:[] as string[],portDate:today(),khadTicket:'',khadGross:'',khadTare:'',khadNet:'',portTicket:'',portGross:'',portTare:'',portNet:''})
 const [driverDraft,setDriverDraft]=useState({name:'',phone:''})
 const [vehicleDraft,setVehicleDraft]=useState({plate:'',trailer:'Давхар',owner:'',ownership:'company' as 'company'|'private'})
 const [fuelDraft,setFuelDraft]=useState({date:today().slice(0,10),vehicleId:'',driverId:'',litres:'',unitPrice:'',note:''})
 const [advanceDraft,setAdvanceDraft]=useState({date:today().slice(0,10),driverId:'',amount:'',note:''})
 const [deductionDraft,setDeductionDraft]=useState({date:today().slice(0,10),driverId:'',amount:'',reason:''})
 useEffect(()=>{setTab(section==='fleet'?'fuelIG':section==='settlement'?'salary':section==='dashboard'?'total':'trips')},[section])
 useEffect(()=>{if((sourceDrivers.length||sourceVehicles.length)&&(!db.drivers.length||!db.vehicles.length)){setDb(current=>({...current,drivers:current.drivers.length?current.drivers:sourceDrivers.map((d,i)=>({id:'main-driver-'+i,name:d.name,phone:d.phone})),vehicles:current.vehicles.length?current.vehicles:sourceVehicles.map((v,i)=>({id:'main-vehicle-'+i,plate:v.plate,trailer:'Бүртгэлтэй',owner:v.model||''}))}))}},[sourceDrivers,sourceVehicles]);
 useEffect(()=>{localStorage.setItem(key,JSON.stringify(db))},[db])
 const importedSheetByTab:Record<string,string>={trips:'НИЙТ',total:'НИЙТ',main:'Үндсэн',china:'China energi МТЗ',fuelIG:'Түлш ИХ говь',fuelST:'Түлш Сүүнгийн туяа',roadST:'Зам Сүүнгийн туяа',roadS:'Зам сүүн',salary:'Цалин'}
 useEffect(()=>{setImportedPage(0);setImportedSearch('')},[tab])
 useEffect(()=>{const sheetName=importedSheetByTab[tab];if(!sheetName){setImportedRows([]);setImportedTotal(0);return}let active=true;setImportedLoading(true);setImportedError('');supabase.from('transport_excel_imports').select('id,row_number,row_data,sheet_name',{count:'exact'}).eq('sheet_name',sheetName).order('row_number').range(importedPage*100,importedPage*100+99).then(({data,error,count})=>{if(!active)return;if(error){setImportedError(error.message);setImportedRows([]);setImportedTotal(0)}else{setImportedRows((data||[]) as ImportedExcelRow[]);setImportedTotal(count||0)}setImportedLoading(false)});return()=>{active=false}},[tab,importedPage])
 const openImportedEdit=(row:ImportedExcelRow)=>{setEditingImported(row);setImportedDraft(Object.fromEntries(Object.entries(row.row_data||{}).map(([k,v])=>[k,v===null||v===undefined?'':String(v)])))}
 const saveImportedEdit=async()=>{if(!editingImported)return;setSavingImported(true);try{const {data:{user},error:authError}=await supabase.auth.getUser();if(authError)throw authError;if(!user)throw new Error('Supabase-д дахин нэвтэрнэ үү.');const nextData:Record<string,unknown>={...editingImported.row_data};for(const [key,value] of Object.entries(importedDraft)){const old=editingImported.row_data[key];nextData[key]=typeof old==='number'&&value.trim()!==''?Number(value):value}const {error:updateError}=await supabase.from('transport_excel_imports').update({row_data:nextData}).eq('id',editingImported.id);if(updateError)throw updateError;const {error:historyError}=await supabase.from('transport_excel_edit_history').insert({import_row_id:editingImported.id,edited_by:user.id,old_row_data:editingImported.row_data,new_row_data:nextData});if(historyError)throw historyError;setImportedRows(current=>current.map(row=>row.id===editingImported.id?{...row,row_data:nextData}:row));setEditingImported(null);note('Excel мөрийн засвар хадгалагдлаа.')}catch(e){note(e instanceof Error?e.message:'Засвар хадгалахад алдаа гарлаа.')}finally{setSavingImported(false)}}
 const note=(s:string)=>{setToast(s);window.setTimeout(()=>setToast(''),2400)}
 const vehicle=(id:string)=>db.vehicles.find(x=>x.id===id)
 const driverNames=(ids:string[])=>ids.map(id=>db.drivers.find(x=>x.id===id)?.name||'').filter(Boolean).join(', ')||'—'
 const trips=useMemo(()=>db.trips.filter(t=>[t.id,t.mineTicket,t.contract,t.coalType,vehicle(t.mineLeg.vehicleId)?.plate,driverNames(t.mineLeg.driverIds)].join(' ').toLowerCase().includes(search.toLowerCase())),[db,search])
 const addDriver=()=>{if(!driverDraft.name.trim())return note('Жолоочийн нэр оруулна уу.');setDb(d=>({...d,drivers:[...d.drivers,{id:uid(),...driverDraft}]}));setDriverDraft({name:'',phone:''});note('Жолооч нэмэгдлээ.')}
 const addVehicle=()=>{if(!vehicleDraft.plate.trim())return note('Улсын дугаар оруулна уу.');setDb(d=>({...d,vehicles:[...d.vehicles,{id:uid(),...vehicleDraft}]}));setVehicleDraft({plate:'',trailer:'Давхар',owner:'',ownership:'company'});note('Машин нэмэгдлээ.')}
 const addFuel=()=>{const litres=Number(fuelDraft.litres),unitPrice=Number(fuelDraft.unitPrice);if(!fuelDraft.vehicleId||!fuelDraft.driverId||litres<=0||unitPrice<=0)return note('Машин, жолооч, литр, нэгж үнийг бүрэн оруулна уу.');const entry:FuelEntry={id:uid(),...fuelDraft,litres,unitPrice};setDb(d=>({...d,fuelEntries:[entry,...(d.fuelEntries||[])]}));setFuelDraft({...fuelDraft,litres:'',unitPrice:'',note:''});note('Түлшний бүртгэл хадгалагдлаа.')}
 const addAdvance=()=>{const amount=Number(advanceDraft.amount);if(!advanceDraft.driverId||amount<=0)return note('Жолооч болон урьдчилгааны дүнг оруулна уу.');setDb(d=>({...d,advances:[{id:uid(),...advanceDraft,amount},...(d.advances||[])]}));setAdvanceDraft({...advanceDraft,amount:'',note:''});note('Урьдчилгаа бүртгэгдлээ.')}
 const addDeduction=()=>{const amount=Number(deductionDraft.amount);if(!deductionDraft.driverId||amount<=0||!deductionDraft.reason.trim())return note('Жолооч, дүн, шалтгааныг бүрэн оруулна уу.');setDb(d=>({...d,deductions:[{id:uid(),...deductionDraft,amount,status:'pending'},...(d.deductions||[])]}));setDeductionDraft({...deductionDraft,amount:'',reason:''});note('Суутгал шалгуулахаар бүртгэгдлээ.')}
 const driverTripPay=(t:Trip)=>{const net=t.unloadNet||t.mineLeg.net;const gross=(t.loadingRate||0)*net;const base=Math.max(0,gross-(t.shortage||0)-(t.paperwork||0)-(t.loadUnloadFee||0))*(t.exchangeRate||0)*.9;return base/Math.max(1,t.mineLeg.driverIds.length)}
 const create=()=>{if(!draft.mineVehicle||!draft.mineDrivers.length||!draft.mineNet||Number(draft.mineNet)<=0)return note('Уурхайн машин, жолооч, цэвэр жинг бүрэн оруулна уу.')
  const mine:Leg={id:uid(),kind:'mine',vehicleId:draft.mineVehicle,driverIds:draft.mineDrivers,date:draft.mineDate,ticket:draft.mineTicket,gross:0,tare:0,net:Number(draft.mineNet),status:'done'}
  const directPort:Leg={...mine,id:uid(),kind:'port',date:draft.mineDate,ticket:'',gross:0,tare:0,net:0,status:'pending'};const trip:Trip={id:'ИХ-'+new Date().getFullYear()+'-'+String(db.trips.length+1).padStart(5,'0'),createdAt:today(),mode:draft.mode,mineTicket:draft.mineTicket,coalType:draft.coalType,contract:draft.contract,mineLeg:mine,accountingType:draft.accountingType,owner:draft.owner,carrier:draft.carrier,route:draft.route,trailerType:draft.trailerType,loadingScale:draft.loadingScale,loadingRate:Number(draft.loadingRate)||0,unloadDate:draft.unloadDate,unloadNet:Number(draft.unloadNet)||0,unloadTicket:draft.unloadTicket,shortage:Number(draft.shortage)||0,paperwork:Number(draft.paperwork)||0,loadUnloadFee:Number(draft.loadUnloadFee)||0,exchangeRate:Number(draft.exchangeRate)||0,extraCosts:Number(draft.extraCosts)||0,khadMode:draft.mode==='transship'?draft.khadMode:'',portLeg:draft.mode==='direct'?directPort:undefined,status:'Уурхайн ачилт бүртгэгдсэн'}
  setDb(d=>({...d,trips:[trip,...d.trips]}));setShow(false);setDraft({...draft,mineTicket:'',mineNet:'',contract:''});note('Тээврийн бүртгэл үүслээ.')
 }
 const updateTrip=(id:string,patch:Partial<Trip>)=>setDb(d=>({...d,trips:d.trips.map(t=>t.id===id?{...t,...patch}:t)}))
 const addStage=(trip:Trip,kind:'khad'|'port')=>{const isPort=kind==='port',vehicleId=isPort?draft.portVehicle:draft.khadVehicle,driverIds=isPort?draft.portDrivers:draft.khadDrivers,date=isPort?draft.portDate:draft.khadDate;const ticket=isPort?draft.portTicket:draft.khadTicket, gross=Number(isPort?draft.portGross:draft.khadGross), tare=Number(isPort?draft.portTare:draft.khadTare), enteredNet=Number(isPort?draft.portNet:draft.khadNet), net=enteredNet>0?enteredNet:gross-tare;if(!vehicleId||!driverIds.length)return note('Тухайн шатны машин болон жолоочийг сонгоно уу.');if(!(gross>tare&&net>0))return note('Бохир жин, хоосон жинг зөв оруулж цэвэр жинг баталгаажуулна уу.')
  const leg:Leg={id:uid(),kind,vehicleId,driverIds,date,ticket,gross,tare,net,status:'done'}
  if(kind==='khad')updateTrip(trip.id,{khadIn:leg,status:'Цагаан хаданд хүлээн авсан'})
  else updateTrip(trip.id,{portLeg:leg,status:'Боомтын жин бүртгэгдсэн'})
  setEditing(null);setDraft(d=>({...d,khadTicket:'',khadGross:'',khadTare:'',khadNet:'',portTicket:'',portGross:'',portTare:'',portNet:''}));note(isPort?'Боомтын шат бүртгэгдлээ.':'Цагаан хадны шат бүртгэгдлээ.')
 }
 const completeTrip=(trip:Trip)=>{if(!trip.portLeg||trip.portLeg.net<=0)return note('Боомтын бодит жинг эхлээд бүртгэнэ үү.');updateTrip(trip.id,{status:'Дууссан'})}
 const exportCsv=()=>{const rows=[['Тээврийн дугаар','Төрөл','Гэрээ','Нүүрсний төрөл','Уурхайн машин','Уурхайн жолооч','Ачилтын тн','Цагаан хадны горим','Төлөв'],...trips.map(t=>[t.id,t.mode==='direct'?'Шууд':'Дамжуулан',t.contract,t.coalType,vehicle(t.mineLeg.vehicleId)?.plate,driverNames(t.mineLeg.driverIds),t.mineLeg.net,t.khadMode,t.status])];const csv=rows.map(r=>r.map(v=>'"'+String(v??'').replace(/"/g,'""')+'"').join(',')).join(String.fromCharCode(10));const a=document.createElement('a'),url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));a.href=url;a.download='teevriin-burtgel.csv';a.click();URL.revokeObjectURL(url)}
 const DriverSelect=({value,onChange}:{value:string[];onChange:(v:string[])=>void})=><select multiple value={value} onChange={e=>onChange(Array.from(e.target.selectedOptions).map(o=>o.value))}>{db.drivers.map(d=><option key={d.id} value={d.id}>{d.name}</option>)}</select>
 const VehicleSelect=({value,onChange}:{value:string;onChange:(v:string)=>void})=><select value={value} onChange={e=>onChange(e.target.value)}><option value="">Машин сонгох</option>{db.vehicles.map(v=><option key={v.id} value={v.id}>{v.plate} · {v.trailer}</option>)}</select>
 const legInfo=(leg?:Leg)=><>{leg? <><b>{vehicle(leg.vehicleId)?.plate||'Машин сонгоогүй'}</b><small>{driverNames(leg.driverIds)} · {leg.date.replace('T',' ')}</small>{leg.ticket&&<small>Тасалбар: {leg.ticket}</small>}{leg.net>0&&<small>Цэвэр жин: {fmt(leg.net)} тн</small>}</>:'Одоогоор бүртгээгүй'}</>
 return <div className="transport-register">
  <div className="tr-kpis"><div><Truck/><b>{db.trips.length}</b><small>Нийт тээвэр</small></div><div><Users/><b>{db.drivers.length}</b><small>Жолооч</small></div><div><Package/><b>{fmt(db.trips.reduce((s,t)=>s+t.mineLeg.net,0))} тн</b><small>Уурхайн ачилт</small></div><div><Warehouse/><b>{db.trips.filter(t=>t.khadMode==='warehouse').length}</b><small>Агуулахын горим</small></div></div>

  <div className="tr-tabs tr-excel-tabs">{((section==='transport'?[['trips','Нийт тээвэр'],['main','Үндсэн'],['china','China energi МТЗ']]:section==='fleet'?[['fuelIG','Түлш · Их говь'],['fuelST','Түлш · Сүүнгийн туяа'],['roadST','Зам · Сүүнгийн туяа'],['roadS','Зам · Сүүн']]:section==='settlement'?[['salary','Цалин']]:[['total','НИЙТ']]) as string[][]).map(([id,label])=><button className={tab===id?'active':''} onClick={()=>setTab(id)} key={id}>{label}</button>)}</div>
   {(()=> {
    const map: Record<string,string> = {trips:'НИЙТ',total:'НИЙТ',main:'Үндсэн',china:'China energi МТЗ',fuelIG:'Түлш ИХ говь',fuelST:'Түлш Сүүнгийн туяа',roadST:'Зам Сүүнгийн туяа',roadS:'Зам сүүн',salary:'Цалин'};
    const sheet = map[tab];
    if (!sheet) return null;
    const def = sheets[sheet];
    const rows = (db.records || []).filter(x => x.sheet === sheet);
    // Цалин sheet-ийн мөрийн утгыг эх Excel-ийн бодит баганын байрлалтай тулгасан.
    const salaryColumnMap:Record<string,string>={
      '__EMPTY':'Тээврийн төрөл',
      'Ачсан огноо':'Ачсан огноо',
      'Буулгасан огноо':'Тээврийн хэрэгслийн дугаар',
      'Улсын дугаар':'Ачсан жин (тн)',
      'Ачсан тн':'Буулгасан жин (тн)',
      'Буулгасан тн':'Буулгасан хэмжээ',
      '__EMPTY_1':'Түлшний хэмжээ',
      'Бодогдсон нийт юань':'Жолоочийн нэр',
      'Жолоочийн нэрс':'Дансны дугаар',
      'Данс':'Дансны нэмэлт мэдээлэл',
      'Утас':'Утас',
      'Буудал':'Бодогдсон нийт дүн',
      'Бодогдсон юань':'Ханш',
      'Ханш':'Ханшийн нэмэлт мэдээлэл',
      'Пүүний төлбөр':'Пүүний төлбөр',
      'Ачилтын мөнгө':'Ачилтын мөнгө',
      '__EMPTY_2':'Бодогдсон цалин',
      'Бодогдсон цалин ':'Цалингийн нэмэлт мэдээлэл',
      'Урьдчилгаа ':'Урьдчилгаа',
      ' Олгосон мөнгө ':'Олгосон огноо',
      '__EMPTY_3':'Засвар'
    };
    const salaryOrder=['__EMPTY','Ачсан огноо','Буулгасан огноо','Улсын дугаар','Ачсан тн','Буулгасан тн','__EMPTY_1','Бодогдсон нийт юань','Жолоочийн нэрс','Данс','Утас','Буудал','Бодогдсон юань','Ханш','Пүүний төлбөр','Ачилтын мөнгө','__EMPTY_2','Бодогдсон цалин ','Урьдчилгаа ',' Олгосон мөнгө ','__EMPTY_3'];
    const allExcelKeys=[...new Set(importedRows.flatMap(r=>Object.keys(r.row_data||{})))].filter(k=>importedRows.some(r=>{const v=r.row_data?.[k];return v!==null&&v!==undefined&&String(v).trim()!=='';}));
    const roadSTColumns=[['__EMPTY','Сар'],['__EMPTY_1','Пост'],['__EMPTY_2','Огноо'],['__EMPTY_3','Тээврийн төрөл'],['__EMPTY_4','Чиглэл'],['__EMPTY_5','ТХ дугаар'],['__EMPTY_6','Цэвэр жин (тн)'],['__EMPTY_7','Компани нэр'],['__EMPTY_8','Уурхай'],['__EMPTY_9','Төлбөрийн дүн 1'],['__EMPTY_10','Төлбөрийн дүн 2'],['__EMPTY_11','Нийт төлбөр']] as const;
    const excelKeys=sheet==='Цалин'?salaryOrder.filter(k=>allExcelKeys.includes(k)):sheet==='Зам Сүүнгийн туяа'?roadSTColumns.map(([k])=>k).filter(k=>allExcelKeys.includes(k)):allExcelKeys.filter(k=>!/^__EMPTY(?:_\\d+)?$/i.test(k.trim())&&k.trim()!=='');
    const displayHeader=(k:string)=>sheet==='Цалин'?(salaryColumnMap[k]||k):sheet==='Зам Сүүнгийн туяа'?(roadSTColumns.find(([key])=>key===k)?.[1]||k):(k==='__EMPTY_1'?'Түлшний хэмжээ':k);
    const displayCell=(row:ImportedExcelRow,k:string)=>{const v=row.row_data?.[k];return v===null||v===undefined||String(v).trim()===''?'—':String(v).trim();};
    const isHeaderRow=(r:ImportedExcelRow)=>sheet==='Зам Сүүнгийн туяа'&&(['ПОСТ','САР'].includes(String(r.row_data?.__EMPTY||'').trim())||String(r.row_data?.__EMPTY_1||'').trim()==='ПОСТ');
    const visibleRows = importedRows.filter(r => !isHeaderRow(r) && (!importedSearch.trim() || Object.values(r.row_data || {}).some(v => String(v ?? '').toLocaleLowerCase().includes(importedSearch.trim().toLocaleLowerCase()))));
    return (
     <section className="panel">
      <div className="head">
       <div><h2>{def.title} · бүртгэл</h2><p>Excel хуудасны багана тус бүрээр тусад нь бүртгэнэ.</p></div>
       <button className="primary" onClick={() => {setRecordSheet(sheet);setRecordDraft(Object.fromEntries(def.fields.map(x => [x.key,x.kind === 'date' ? today().slice(0,10) : ''])));setRecordOpen(true)}}><Plus size={15}/> Бүртгэл нэмэх</button>
      </div>
      <div className="tr-warehouse-summary"><b>{rows.length}</b><span>Нийт бүртгэл</span></div>
      <div className="table-scroll">
       <table><thead><tr><th>Огноо</th><th>Рейс</th><th>Машин</th><th>Жолооч</th><th>Жин / хэмжээ</th><th>Дүн</th></tr></thead>
        <tbody>{rows.map(x => <tr key={x.id}><td>{x.date || x.values?.date || x.values?.loadDate || x.values?.month || '—'}</td><td>{x.tripNo || x.values?.trip || '—'}</td><td>{x.vehicle || x.values?.vehicle || '—'}</td><td>{x.driver || x.values?.driver || '—'}</td><td>{x.weight || x.values?.weight || x.values?.loadWeight || x.values?.litres || '—'}</td><td>{x.amount || x.computed?.payable || x.computed?.paid || x.computed?.total || '—'}</td></tr>)}</tbody>
       </table>
       {!rows.length && <p className="empty">Шинээр гараар бүртгэсэн мэдээлэл одоогоор алга.</p>}
      </div>
      <div style={{marginTop:18}}>
       <div className="head"><div><h3>Excel-ээс импортолсон мэдээлэл</h3><p>{importedTotal.toLocaleString('mn-MN')} мөр · {importedTotal===0?'мэдээлэл алга':`${importedPage*100+1}–${Math.min((importedPage+1)*100,importedTotal)} мөр`} · 100 мөр/хуудас</p></div></div>
       <div className="toolbar" style={{margin:'10px 0',display:'flex',gap:10,alignItems:'center'}}>
        <div className="search" style={{flex:1}}><Search size={15}/><input placeholder="Одоогийн хуудасны мөрөөс хайх..." value={importedSearch} onChange={e=>setImportedSearch(e.target.value)}/></div>
       </div>
       {importedError && <p className="error">{importedError}</p>}
       <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:12,padding:'10px 12px',margin:'8px 0',background:'#f8fafc',border:'1px solid #e2e8f0',borderRadius:10}}>
        <span style={{fontSize:13,fontWeight:600,color:'#334155'}}>Нийт {importedTotal.toLocaleString('mn-MN')} мөр · Хуудас {importedTotal===0?0:importedPage+1} / {Math.max(1,Math.ceil(importedTotal/100))}</span>
        <div style={{display:'flex',gap:8}}>
         <button disabled={importedPage===0||importedLoading} onClick={()=>setImportedPage(p=>Math.max(0,p-1))}>← Өмнөх</button>
         <button disabled={(importedPage+1)*100>=importedTotal||importedLoading} onClick={()=>setImportedPage(p=>p+1)}>Дараагийн хуудас →</button>
        </div>
       </div>
       {importedLoading ? <p className="empty">Excel мэдээлэл татаж байна...</p> : (
        <div className="table-scroll" style={{width:'100%',overflowX:'auto',overflowY:'visible'}}>
         <table style={{minWidth:1100,width:'max-content',borderCollapse:'separate',borderSpacing:0,tableLayout:'auto'}}>
          <thead><tr>
           <th style={{position:'sticky',left:0,top:0,zIndex:5,minWidth:105,whiteSpace:'nowrap',background:'#f1f5f9',textAlign:'center'}}>ҮЙЛДЭЛ</th>
           <th style={{position:'sticky',left:105,top:0,zIndex:5,minWidth:70,whiteSpace:'nowrap',background:'#f1f5f9'}}>ЭХ МӨР</th>
           {excelKeys.map(k=><th key={k} style={{position:'sticky',top:0,zIndex:3,minWidth:120,maxWidth:250,whiteSpace:'nowrap',padding:'11px 12px',background:'#f1f5f9',textAlign:'left',fontSize:12,fontWeight:700,color:'#334155'}}>{displayHeader(k)}</th>)}
          </tr></thead>
          <tbody>
           {visibleRows.map(r=><tr key={r.id}>
            <td style={{position:'sticky',left:0,zIndex:2,background:'#fff',minWidth:105}}><button onClick={()=>openImportedEdit(r)}>Засах</button></td>
            <td style={{position:'sticky',left:105,zIndex:2,background:'#fff',minWidth:70}}>{r.row_number}</td>
            {excelKeys.map(k=><td key={k} style={{minWidth:120,maxWidth:250,whiteSpace:'nowrap',padding:'10px 12px'}}>{displayCell(r,k)}</td>)}
           </tr>)}
          </tbody>
         </table>
         {!visibleRows.length && <p className="empty">{importedRows.length?'Хайлтад тохирох мөр олдсонгүй.':'Энэ Excel хуудсанд импортолсон мөр алга.'}</p>}
        </div>
       )}
       <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:12,padding:'10px 12px',margin:'8px 0',background:'#f8fafc',border:'1px solid #e2e8f0',borderRadius:10}}>
        <span style={{fontSize:13,color:'#475569'}}>Харагдаж буй {visibleRows.length} мөр</span>
        <div style={{display:'flex',gap:8}}>
         <button disabled={importedPage===0||importedLoading} onClick={()=>setImportedPage(p=>Math.max(0,p-1))}>← Өмнөх</button>
         <button disabled={(importedPage+1)*100>=importedTotal||importedLoading} onClick={()=>setImportedPage(p=>p+1)}>Дараагийн хуудас →</button>
        </div>
       </div>
      </div>
     </section>
    );
   })()}
  {editingImported&&<div className="overlay" onClick={()=>setEditingImported(null)}><div className="modal tr-modal" onClick={e=>e.stopPropagation()}><div className="head"><div><h2>{editingImported.sheet_name} · мөр {editingImported.row_number} засах</h2><p>Өөрчилсөн мэдээлэл Supabase-д хадгалагдаж, өмнөх хувилбар түүхэнд үлдэнэ.</p></div><button onClick={()=>setEditingImported(null)}>×</button></div><div className="tr-form-grid">{Object.entries(importedDraft).map(([key,value])=><label key={key}>{key}<input type={typeof editingImported.row_data[key]==='number'?'number':'text'} step="any" value={value} onChange={e=>setImportedDraft(d=>({...d,[key]:e.target.value}))}/></label>)}</div><div className="modal-actions"><button onClick={()=>setEditingImported(null)} disabled={savingImported}>Болих</button><button className="primary" onClick={saveImportedEdit} disabled={savingImported}>{savingImported?'Хадгалж байна...':'Өөрчлөлт хадгалах'}</button></div></div></div>}
  {recordOpen&&(()=>{const def=sheets[recordSheet];if(!def)return null;const calc=def.calc?def.calc(recordDraft):{};return <div className="overlay" onClick={()=>setRecordOpen(false)}><div className="modal tr-modal" onClick={e=>e.stopPropagation()}><div className="head"><div><h2>{def.title} · шинэ бүртгэл</h2><p>Энэ хуудасны талбаруудыг бөглөнө үү.</p></div><button onClick={()=>setRecordOpen(false)}>×</button></div><div className="tr-form-grid">{def.fields.map(field=><label key={field.key}>{field.label}<input type={field.kind==='number'?'number':field.kind==='date'?'date':'text'} min={field.kind==='number'?'0':undefined} step={field.kind==='number'?'0.01':undefined} value={recordDraft[field.key]||''} onChange={e=>setRecordDraft(v=>({...v,[field.key]:e.target.value}))}/></label>)}</div>{Object.keys(calc).length>0&&<div className="tr-accounting-preview"><b>Тооцоолол</b>{Object.entries(calc).map(([k,v])=><span key={k}>{({totalYuan:'Нийт юань',net:'Цэвэр дүн',transportFee:'Тээврийн хөлс',deduction:'Компаны суутгал',totalCost:'Нийт зардал',payable:'Гарт олгох',total:'Нийт үнэ',base:'Бодогдсон нийт юань',amount:'Бодогдсон юань',salary:'Бодогдсон цалин',paid:'Олгосон мөнгө'} as Record<string,string>)[k]||k}: <b>{v}</b></span>)}</div>}<div className="modal-actions"><button onClick={()=>setRecordOpen(false)}>Болих</button><button className="primary" onClick={()=>{if(!Object.values(recordDraft).some(v=>String(v||'').trim()))return note('Бүртгэлийн мэдээлэл оруулна уу.');const row:ExcelRecord={id:uid(),sheet:recordSheet,date:recordDraft.date||recordDraft.loadDate||recordDraft.month||'',tripNo:recordDraft.trip||'',vehicle:recordDraft.vehicle||'',driver:recordDraft.driver||'',ticket:recordDraft.ticket||recordDraft.loadTicket||recordDraft.unloadTicket||'',weight:recordDraft.weight||recordDraft.loadWeight||recordDraft.litres||'',amount:calc.payable||calc.paid||calc.total||calc.salary||'',note:'',values:{...recordDraft},computed:calc};setDb(d=>({...d,records:[row,...(d.records||[])]}));setRecordOpen(false);note(def.title+' бүртгэл хадгалагдлаа.')}}>Хадгалах</button></div></div></div>})()}
  {tab==='trips'&&<section className="panel"><div className="head"><div><h2>Уурхай → Цагаан хад → Боомт</h2><p>Нэг тээврийн дугаарт бүх шатны бүртгэл холбогдоно.</p></div><button className="primary" onClick={()=>setShow(true)}><Plus size={15}/> Шинэ тээвэр</button></div><div className="toolbar"><div className="search"><Search size={15}/><input placeholder="Тээврийн дугаар, машин, жолооч, гэрээ хайх" value={search} onChange={e=>setSearch(e.target.value)}/></div><button onClick={exportCsv}><Download size={15}/> CSV</button></div>
   <div className="tr-list">{trips.map(t=><article className="tr-card" key={t.id}><div className="tr-card-head"><div><b>{t.id}</b><small>{t.mode==='direct'?'Шууд тээвэр':'Дамжуулан тээвэр'} · {t.accountingType||'Тооцооны төрөл сонгоогүй'} · {t.contract||'Гэрээ сонгоогүй'} · {t.coalType}</small></div><span className="pill info">{t.status}</span></div><div className="tr-flow"><div className="tr-stage done"><CheckCircle2/><b>Уурхайн ачилт</b>{legInfo(t.mineLeg)}{t.owner&&<small>Эзэмшигч: {t.owner} · {t.carrier}</small>}{t.loadingScale&&<small>Пүү: {t.loadingScale} · Чиргүүл: {t.trailerType}</small>}</div><ArrowRight/><div className={'tr-stage '+(t.khadIn?'done':'')}><Warehouse/><b>Цагаан хад</b><small>{t.mode==='direct'?'Дамжин өнгөрөх':t.khadMode==='warehouse'?'Агуулахад буулгах':'Шууд шилжүүлэн ачих'}</small>{legInfo(t.khadIn)}</div><ArrowRight/><div className={'tr-stage '+(t.portLeg?'done':'')}><Truck/><b>Боомт</b>{legInfo(t.portLeg)}</div></div><div className="tr-actions">{t.mode==='transship'&&!t.khadIn&&<button onClick={()=>{setEditing(t);setTab('trips')}}>Цагаан хадны шат нэмэх</button>}{t.mode==='transship'&&t.khadIn&&!t.portLeg&&<button onClick={()=>setEditing({...t,portLeg:{id:'',kind:'port',vehicleId:'',driverIds:[],date:today(),ticket:'',gross:0,tare:0,net:0,status:'pending'}})}>Боомтын шат нэмэх</button>}{t.mode==='direct'&&t.portLeg&&t.portLeg.net===0&&<button onClick={()=>{setEditing({...t,portLeg:{...t.portLeg!,id:'',vehicleId:'',driverIds:[],net:0}});setDraft(d=>({...d,portVehicle:t.mineLeg.vehicleId,portDrivers:t.mineLeg.driverIds,portDate:today()}))}}>Боомтын жин бүртгэх</button>}{t.portLeg&&t.portLeg.net>0&&t.status!=='Дууссан'&&<button className="primary" onClick={()=>completeTrip(t)}>Тээвэр дуусгах</button>}{t.unloadNet&&<small>Буулгалт: {fmt(t.unloadNet)} тн · {t.unloadTicket||'Падаангүй'}</small>}</div></article>)}{!trips.length&&<p className="empty">Одоогоор тээврийн бүртгэл алга. Шинэ тээвэр үүсгэнэ үү.</p>}</div>
  </section>}
  {tab==='drivers'&&<section className="panel"><div className="head"><h2>Жолоочийн бүртгэл</h2></div><div className="tr-form-grid"><label>Жолоочийн нэр<input value={driverDraft.name} onChange={e=>setDriverDraft({...driverDraft,name:e.target.value})}/></label><label>Утас<input value={driverDraft.phone} onChange={e=>setDriverDraft({...driverDraft,phone:e.target.value})}/></label><button className="primary" onClick={addDriver}><Plus size={15}/> Нэмэх</button></div><div className="table-scroll"><table><thead><tr><th>НЭР</th><th>УТАС</th><th>БҮРТГЭЛИЙН ДУГААР</th></tr></thead><tbody>{db.drivers.map(d=><tr key={d.id}><td>{d.name}</td><td>{d.phone||'—'}</td><td className="mono">{d.id.slice(-5)}</td></tr>)}</tbody></table></div></section>}
  {tab==='vehicles'&&<section className="panel"><div className="head"><h2>Тээврийн хэрэгслийн бүртгэл</h2></div><div className="tr-form-grid"><label>Улсын дугаар<input value={vehicleDraft.plate} onChange={e=>setVehicleDraft({...vehicleDraft,plate:e.target.value})}/></label><label>Чиргүүлийн төрөл<select value={vehicleDraft.trailer} onChange={e=>setVehicleDraft({...vehicleDraft,trailer:e.target.value})}><option>Дан</option><option>Давхар</option><option>Бусад</option></select></label><label>Эзэмшигч<input value={vehicleDraft.owner} onChange={e=>setVehicleDraft({...vehicleDraft,owner:e.target.value})}/></label><button className="primary" onClick={addVehicle}><Plus size={15}/> Нэмэх</button></div><div className="table-scroll"><table><thead><tr><th>УЛСЫН ДУГААР</th><th>ЧИРГҮҮЛ</th><th>ЭЗЭМШИГЧ</th></tr></thead><tbody>{db.vehicles.map(v=><tr key={v.id}><td className="mono">{v.plate}</td><td>{v.trailer}</td><td>{v.owner||'—'}</td></tr>)}</tbody></table></div></section>}
  {tab==='warehouse'&&<section className="panel"><h2>Цагаан хадны агуулахын хөдөлгөөн</h2><p>Энэ хувилбарт агуулахын бодит үлдэгдлийн орлого/зарлагын бүртгэл дараагийн алхамд нэмэгдэнэ.</p><div className="tr-warehouse-summary"><b>{db.trips.filter(t=>t.khadMode==='warehouse').length}</b><span>Агуулахын горимоор явсан тээвэр</span></div></section>}
  {show&&<div className="overlay" onClick={()=>setShow(false)}><div className="modal tr-modal tr-wizard" onClick={e=>e.stopPropagation()}>
   <div className="head"><div><h2>Шинэ тээвэр бүртгэх</h2><p>Мэдээллийг 3 алхмаар бөглөнө.</p></div><button onClick={()=>setShow(false)}>×</button></div>
   <div className="tr-wizard-progress"><div className="tr-wizard-steps">{[['1','Үндсэн'],['2','Ачилт'],['3','Тооцоо']].map(([n,label],i)=><button key={n} className={formStep===i+1?'active':formStep>i+1?'complete':''} onClick={()=>setFormStep(i+1)}><b>{n}</b><span>{label}</span></button>)}</div><div className="tr-wizard-track"><i style={{width:(formStep-1)*50+'%'}}/></div></div>
   {formStep===1&&<><div className="tr-wizard-intro"><b>Рейсийн үндсэн мэдээлэл</b><small>Нэг удаа сонгоход дараагийн шатанд автоматаар ашиглана.</small></div><div className="tr-form-grid">
    <label>Тээврийн төрөл<select value={draft.mode} onChange={e=>setDraft({...draft,mode:e.target.value as 'direct'|'transship'})}><option value="direct">Шууд тээвэр · Уурхай → Боомт</option><option value="transship">Дамжуулан тээвэр · Цагаан хад</option></select></label>
    <label>Excel тооцооны төрөл<select value={draft.accountingType} onChange={e=>setDraft({...draft,accountingType:e.target.value})}><option>Үндсэн тээвэр</option><option>Холимог тээвэр</option><option>China energi МТЗ</option></select></label>
    <label>Эзэмшигч<input list="owners" value={draft.owner} onChange={e=>setDraft({...draft,owner:e.target.value})} placeholder="Эзэмшигч сонгох"/><datalist id="owners"><option value="Сүмбэр"/><option value="Наран-Эрдэнэ"/><option value="Очирданзан"/><option value="Шоамин"/><option value="Баганаа"/></datalist></label>
    <label>Тээвэр хийсэн байгууллага<input list="carriers" value={draft.carrier} onChange={e=>setDraft({...draft,carrier:e.target.value})}/><datalist id="carriers"><option value="Их говийн хүлэгүүд ХХК"/><option value="Сүүнгийн туяа ХХК"/></datalist></label>
    <label>Тээврийн чиглэл<input value={draft.route} onChange={e=>setDraft({...draft,route:e.target.value})} placeholder="Жишээ: China energi МТЗ"/></label>
    <label>Гэрээ / харилцагч<input value={draft.contract} onChange={e=>setDraft({...draft,contract:e.target.value})} placeholder="Заавал биш"/></label>
    <label>Нүүрсний төрөл<input value={draft.coalType} onChange={e=>setDraft({...draft,coalType:e.target.value})}/></label>
    <label>Уурхайн машин<VehicleSelect value={draft.mineVehicle} onChange={v=>{const found=vehicle(v);setDraft({...draft,mineVehicle:v,trailerType:found?.trailer||draft.trailerType,owner:draft.owner||found?.owner||''})}}/></label>
    <label>Уурхайн жолооч<DriverSelect value={draft.mineDrivers} onChange={v=>setDraft({...draft,mineDrivers:v})}/><small>Олон жолооч бол Ctrl / Command дарж сонгоно.</small></label>
   </div></>}
   {formStep===2&&<><div className="tr-wizard-intro"><b>Ачилт ба буулгалтын мэдээлэл</b><small>Жин, падаан, пүүний мэдээллээ оруулна.</small></div><div className="tr-form-grid">
    <label>Ачилтын огноо<input type="datetime-local" value={draft.mineDate} onChange={e=>setDraft({...draft,mineDate:e.target.value})}/></label>
    <label>Уурхайн падааны дугаар<input value={draft.mineTicket} onChange={e=>setDraft({...draft,mineTicket:e.target.value})}/></label>
    <label>Ачсан цэвэр жин (тн)<input type="number" min="0.01" step="0.01" value={draft.mineNet} onChange={e=>setDraft({...draft,mineNet:e.target.value})} placeholder="0.00"/><small>0 болон сөрөг жин зөвшөөрөхгүй.</small></label>
    <label>Чиргүүлийн төрөл<select value={draft.trailerType} onChange={e=>setDraft({...draft,trailerType:e.target.value})}><option>Дан</option><option>Давхар</option></select></label>
    <label>Ачсан пүүний газар<input list="scales" value={draft.loadingScale} onChange={e=>setDraft({...draft,loadingScale:e.target.value})}/><datalist id="scales"><option value="Төмөр зам богино"/><option value="Таны говь"/><option value="Хаппи Өлзийт зам"/></datalist></label>
    <label>Буулгасан огноо<input type="date" value={draft.unloadDate} onChange={e=>setDraft({...draft,unloadDate:e.target.value})}/></label>
    <label>Буулгасан жин (тн)<input type="number" min="0" step="0.01" value={draft.unloadNet} onChange={e=>setDraft({...draft,unloadNet:e.target.value})}/></label>
    <label>Буулгалтын падаан<input value={draft.unloadTicket} onChange={e=>setDraft({...draft,unloadTicket:e.target.value})}/></label>
    {draft.mode==='transship'&&<label>Цагаан хадны ажиллагаа<select value={draft.khadMode} onChange={e=>setDraft({...draft,khadMode:e.target.value as 'transload'|'warehouse'})}><option value="transload">Шууд өөр машинд шилжүүлэн ачих</option><option value="warehouse">Агуулахад буулгаж хадгалах</option></select></label>}
   </div></>}
   {formStep===3&&<><div className="tr-wizard-intro"><b>Санхүүгийн мэдээлэл</b><small>Мэдэгдэж байгаа утгаа бөглөнө. Бусдыг дараа нь нөхөж болно.</small></div><div className="tr-form-grid">
    <label>Ханш (Юань/тн)<input type="number" min="0" step="0.0001" value={draft.loadingRate} onChange={e=>setDraft({...draft,loadingRate:e.target.value})}/></label>
    <label>Бүрдүүлэл<input type="number" min="0" step="0.01" value={draft.paperwork} onChange={e=>setDraft({...draft,paperwork:e.target.value})}/></label>
    {draft.accountingType!=='China energi МТЗ'&&<><label>Дутагдал<input type="number" min="0" step="0.01" value={draft.shortage} onChange={e=>setDraft({...draft,shortage:e.target.value})}/></label><label>Ачиж буулгах<input type="number" min="0" step="0.01" value={draft.loadUnloadFee} onChange={e=>setDraft({...draft,loadUnloadFee:e.target.value})}/></label><label>Төгрөгийн ханш<input type="number" min="0" step="0.01" value={draft.exchangeRate} onChange={e=>setDraft({...draft,exchangeRate:e.target.value})}/></label></>}
    {draft.accountingType==='China energi МТЗ'?<><label>Хөгжил хөрөнгө оруулалт<input type="number" min="0" step="1" value={draft.extraCosts} onChange={e=>setDraft({...draft,extraCosts:e.target.value})}/></label><label>ҮА зардал<input type="number" min="0" step="1" value={draft.loadUnloadFee} onChange={e=>setDraft({...draft,loadUnloadFee:e.target.value})}/></label></>:<label>Нэмэлт зардал (₮)<input type="number" min="0" step="1" value={draft.extraCosts} onChange={e=>setDraft({...draft,extraCosts:e.target.value})}/></label>}
   </div><div className="tr-accounting-preview"><b>Тооцооны хураангуй</b>{draft.accountingType==='China energi МТЗ'?<small>China energi МТЗ-ийн тусгай багануудыг хадгална. Дүнг баталгаажаагүй томьёогоор автоматаар бодохгүй.</small>:<><small>Нийт Юань = ханш × буулгасан жин · Цэвэр дүн = нийт Юань − дутагдал − бүрдүүлэл − ачиж буулгах</small><span>{fmt((Number(draft.loadingRate)||0)*(Number(draft.unloadNet)||0))} ¥ нийт · {fmt(Math.max(0,(Number(draft.loadingRate)||0)*(Number(draft.unloadNet)||0)-(Number(draft.shortage)||0)-(Number(draft.paperwork)||0)-(Number(draft.loadUnloadFee)||0)))} ¥ цэвэр</span><span>{fmt(Math.max(0,((Number(draft.loadingRate)||0)*(Number(draft.unloadNet)||0)-(Number(draft.shortage)||0)-(Number(draft.paperwork)||0)-(Number(draft.loadUnloadFee)||0)))*(Number(draft.exchangeRate)||0))} ₮ тээврийн хөлс · {fmt(Math.max(0,((Number(draft.loadingRate)||0)*(Number(draft.unloadNet)||0)-(Number(draft.shortage)||0)-(Number(draft.paperwork)||0)-(Number(draft.loadUnloadFee)||0)))*(Number(draft.exchangeRate)||0)*0.1)} ₮ компанийн суутгал</span></>}</div></>}
   <div className="modal-actions tr-wizard-actions"><button onClick={()=>formStep===1?setShow(false):setFormStep(n=>n-1)}>{formStep===1?'Болих':'Буцах'}</button>{formStep<3?<button className="primary" onClick={()=>{if(formStep===1&&(!draft.mineVehicle||!draft.mineDrivers.length))return note('Машин болон жолоочоо сонгоно уу.');if(formStep===2&&(!draft.mineNet||Number(draft.mineNet)<=0))return note('Ачилтын цэвэр жин 0-ээс их байх ёстой.');setFormStep(n=>n+1)}}>Дараах алхам <ArrowRight size={15}/></button>:<button className="primary" onClick={create}>Тээвэр бүртгэх</button>}</div>
  </div></div>}
  {editing&&<div className="overlay" onClick={()=>setEditing(null)}><div className="modal tr-modal" onClick={e=>e.stopPropagation()}><div className="head"><h2>{editing.portLeg?'Боомтын шат':'Цагаан хадны шат'} · {editing.id}</h2><button onClick={()=>setEditing(null)}>×</button></div><div className="tr-form-grid"><label>Машин<VehicleSelect value={editing.portLeg?draft.portVehicle:draft.khadVehicle} onChange={v=>editing.portLeg?setDraft({...draft,portVehicle:v}):setDraft({...draft,khadVehicle:v})}/></label><label>Жолооч (олон сонгож болно)<DriverSelect value={editing.portLeg?draft.portDrivers:draft.khadDrivers} onChange={v=>editing.portLeg?setDraft({...draft,portDrivers:v}):setDraft({...draft,khadDrivers:v})}/></label><label>Огноо, цаг<input type="datetime-local" value={editing.portLeg?draft.portDate:draft.khadDate} onChange={e=>editing.portLeg?setDraft({...draft,portDate:e.target.value}):setDraft({...draft,khadDate:e.target.value})}/></label><label>Пүүний тасалбарын дугаар<input value={editing.portLeg?draft.portTicket:draft.khadTicket} onChange={e=>editing.portLeg?setDraft({...draft,portTicket:e.target.value}):setDraft({...draft,khadTicket:e.target.value})}/></label><label>Бохир жин (тн)<input type="number" min="0.01" step="0.01" value={editing.portLeg?draft.portGross:draft.khadGross} onChange={e=>editing.portLeg?setDraft({...draft,portGross:e.target.value}):setDraft({...draft,khadGross:e.target.value})}/></label><label>Хоосон жин (тн)<input type="number" min="0" step="0.01" value={editing.portLeg?draft.portTare:draft.khadTare} onChange={e=>editing.portLeg?setDraft({...draft,portTare:e.target.value}):setDraft({...draft,khadTare:e.target.value})}/></label><label>Цэвэр жин (тн)<input type="number" min="0.01" step="0.01" value={editing.portLeg?draft.portNet:draft.khadNet} onChange={e=>editing.portLeg?setDraft({...draft,portNet:e.target.value}):setDraft({...draft,khadNet:e.target.value})}/><small>Гараар оруулахгүй бол бохир жин − хоосон жингээр тооцно.</small></label></div><div className="modal-actions"><button onClick={()=>setEditing(null)}>Болих</button><button className="primary" onClick={()=>addStage(editing,editing.portLeg?'port':'khad')}>Үе шат бүртгэх</button></div></div></div>}
  {toast&&<div className="toast">{toast}</div>}
 </div>
}
