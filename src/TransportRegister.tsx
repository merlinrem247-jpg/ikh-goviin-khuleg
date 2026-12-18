import {useEffect,useMemo,useRef,useState} from 'react'
import {Plus,Search,Truck,Users,Package,ArrowRight,CheckCircle2,Warehouse,Download,ChevronDown} from 'lucide-react'
import { supabase } from './lib/supabase'
import TechnicalRegister from './TechnicalRegister'
import PayrollWorkspace from './PayrollWorkspace'
type Driver={id:string;name:string;phone:string;email?:string;bankAccount?:string;regNumber?:string;user?:string}
type Vehicle={id:string;plate:string;trailer:string;owner:string;ownership?:'company'|'private';source?:string;chassis?:string}
type Leg={id:string;kind:'mine'|'khad'|'port';vehicleId:string;vehiclePlate?:string;driverIds:string[];date:string;ticket:string;gross:number;tare:number;net:number;status:'pending'|'done'}
type Trip={id:string;createdAt:string;mode:'direct'|'transship';mineTicket:string;coalType:string;contract:string;mineLeg:Leg;khadMode:'transload'|'warehouse'|'';khadIn?:Leg;khadOut?:Leg;portLeg?:Leg;status:string;accountingType?:string;owner?:string;carrier?:string;route?:string;trailerType?:string;loadingScale?:string;loadingRate?:number;unloadDate?:string;unloadNet?:number;unloadTicket?:string;shortage?:number;paperwork?:number;loadUnloadFee?:number;exchangeRate?:number;extraCosts?:number}
type ImportedExcelRow={id:string;row_number:number;row_data:Record<string,unknown>;sheet_name:string}
const salaryEditLabels:Record<string,string>={
 _route:'Тээврийн төрөл / чиглэл',route:'Тээврийн чиглэл',_load_date:'Ачилтын огноо',load_date:'Ачилтын огноо',
 _vehicle_plate:'Улсын дугаар',vehicle_plate:'Улсын дугаар',_load_tons:'Ачсан жин (тн)',load_tons:'Ачсан жин (тн)',
 _unload_tons:'Буулгасан жин (тн)',unload_tons:'Буулгасан жин (тн)',_tariff:'Тариф / нэгж үнэ',tariff:'Тариф / нэгж үнэ',
 _total_yuan:'Нийт юань',total_yuan:'Нийт юань',_driver_name:'Жолоочийн нэр',driver_name:'Жолоочийн нэр',
 _bank_account:'Банкны дансны дугаар',bank_account:'Банкны дансны дугаар',_phone:'Утасны дугаар',phone:'Утасны дугаар',
 _registration:'Регистрийн дугаар',registration:'Регистрийн дугаар',_total_amount:'Нийт тооцоолсон дүн',total_amount:'Нийт тооцоолсон дүн',
 _rate:'Ханш / тариф',rate:'Ханш / тариф',_scale_fee:'Пүүний төлбөр',scale_fee:'Пүүний төлбөр',
 _loading_fee:'Ачилтын мөнгө',loading_fee:'Ачилтын мөнгө',_salary:'Бодогдсон цалин',salary:'Бодогдсон цалин',
 _advance:'Урьдчилгаа',advance:'Урьдчилгаа',_paid_amount:'Олгосон мөнгө',paid_amount:'Олгосон мөнгө',
 _paid_date:'Олгосон огноо',paid_date:'Олгосон огноо',_source_row:'Эх Excel-ийн мөр',source_row:'Эх Excel-ийн мөр',
 _source_sheet:'Эх Excel-ийн хуудас',source_sheet:'Эх Excel-ийн хуудас'
}
const salaryEditNumberFields=new Set(['_load_tons','load_tons','_unload_tons','unload_tons','_tariff','tariff','_total_yuan','total_yuan','_total_amount','total_amount','_rate','rate','_scale_fee','scale_fee','_loading_fee','loading_fee','_salary','salary','_advance','advance','_paid_amount','paid_amount','_source_row','source_row'])
const salaryEditDateFields=new Set(['_load_date','load_date','_paid_date','paid_date'])
const parseFuelNumber=(value:unknown)=>{const n=Number(String(value??'').replace(/,/g,'').replace(/\s/g,''));return Number.isFinite(n)?n:0}
const parseFuelDate=(value:unknown)=>{const raw=String(value??'').trim();let m=raw.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);if(m)return m[1]+'-'+m[2].padStart(2,'0')+'-'+m[3].padStart(2,'0');m=raw.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/);if(m){const y=m[3].length===2?'20'+m[3]:m[3];return y+'-'+m[1].padStart(2,'0')+'-'+m[2].padStart(2,'0')}return ''}
const canonicalFuelStation=(value:string)=>{
 const raw=value.trim().replace(/\s+/g,' ')
 if(!raw)return 'Тодорхойгүй'
 const key=raw.toLocaleLowerCase('mn-MN').replace(/[^\p{L}\p{N}]/gu,'')
 if(['содм','содмонгол'].includes(key))return 'Сод Монгол'
 if(key.includes('шунхлай'))return 'Шунхлай'
 if(['хөхийойл','хөхийойлтт','хөхийойлэтт','хөхийэтт','хөхийцхад'].includes(key))return 'Хөхий ойл'
 if(['запрушик','запрушка','зарушка'].includes(key))return 'Запрушик'
 if(key==='icic')return 'ICIC'
 if(key==='icics')return 'ICIC'
 if(key==='ганцмод')return 'Ганцмод'
 if(key==='монсуль')return 'Монсуль'
 if(key==='хонгорбээс')return 'Хонгор бээс'
 return raw
}
type ExcelRecord={id:string;sheet:string;date:string;tripNo:string;vehicle:string;driver:string;ticket:string;weight:string;amount:string;note:string;values?:Record<string,string>;computed?:Record<string,string>}
type FuelEntry={id:string;date:string;vehicleId:string;driverId:string;station?:string;litres:number;unitPrice:number;note:string}
type AdvanceEntry={id:string;date:string;driverId:string;amount:number;note:string}
type DeductionEntry={id:string;date:string;driverId:string;amount:number;reason:string;status:'pending'|'confirmed'}
type DB={drivers:Driver[];vehicles:Vehicle[];trips:Trip[];records?:ExcelRecord[];fuelEntries?:FuelEntry[];fuelStations?:string[];advances?:AdvanceEntry[];deductions?:DeductionEntry[]}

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
type Props={drivers?:{id?:string;name:string;phone:string;email?:string;bankAccount?:string;regNumber?:string;user?:string}[];onDriversChange?:(drivers:{id?:string;name:string;phone:string;email?:string;bankAccount?:string;regNumber?:string;user?:string}[])=>void;vehicles?:{id?:string;plate:string;model?:string;trailer?:string;source?:string;chassis?:string;owner?:string}[];section?:'transport'|'fleet'|'settlement'|'fuel'|'trips'}
const key='ikhgoviin-transport-register-v1'
const blank:DB={drivers:[],vehicles:[],trips:[],records:[],fuelEntries:[],advances:[],deductions:[]}
const uid=()=>String(Date.now())+'-'+Math.random().toString(36).slice(2,7)
const downloadCsv=(filename:string,rows:unknown[][])=>{const csv=rows.map(row=>row.map(v=>'\"'+String(v??'').replace(/\"/g,'\"\"')+'\"').join(',')).join(String.fromCharCode(10));const a=document.createElement('a'),url=URL.createObjectURL(new Blob(['\uFEFF'+csv],{type:'text/csv;charset=utf-8'}));a.href=url;a.download=filename;a.click();URL.revokeObjectURL(url)}
const fmt=(n:number)=>new Intl.NumberFormat('mn-MN',{maximumFractionDigits:2}).format(n)
const plateLatinToCyrillic:Record<string,string>={A:'А',B:'В',C:'С',E:'Е',H:'Н',K:'К',M:'М',O:'О',P:'Р',T:'Т',X:'Х',Y:'У'}
const normalizePlate=(value:string)=>value.normalize('NFKC').toLocaleUpperCase('mn-MN')
 .replace(/[ABCEHKMOPTXY]/g,c=>plateLatinToCyrillic[c]||c)
 .replace(/[\s\-–—_]/g,'').trim()
const findRegisteredPlate=(value:string,vehicles:{plate:string}[])=>{
 const primary=normalizePlate(value)
 const exact=vehicles.find(v=>normalizePlate(v.plate)===primary)
 if(exact)return exact
 if(/[Yy]/.test(value)){
  const alternate=normalizePlate(value.replace(/[Yy]/g,'Ү'))
  return vehicles.find(v=>normalizePlate(v.plate)===alternate)||null
 }
 return null
}

const today=()=>new Date().toISOString().slice(0,16)
export default function TransportRegister({drivers:sourceDrivers=[],onDriversChange,vehicles:sourceVehicles=[],section='transport'}:Props){
 const [db,setDb]=useState<DB>(()=>{try{return {...blank,...JSON.parse(localStorage.getItem(key)||'{}')}}catch{return blank}})
 const [tab,setTab]=useState<string>(section==='fuel'?'fuel':section==='fleet'?'vehicles':section==='settlement'?'payroll':section==='trips'?'total':'movement')
 const [recordSheet,setRecordSheet]=useState('НИЙТ')
 const [importedRows,setImportedRows]=useState<ImportedExcelRow[]>([])
 const [importedPage,setImportedPage]=useState(0)
 const importedTableScrollRef=useRef<HTMLDivElement|null>(null)
 const importedTopScrollRef=useRef<HTMLDivElement|null>(null)
 const [importedSearch,setImportedSearch]=useState('')
 const [searchOpen,setSearchOpen]=useState(false)
 const [searchResults,setSearchResults]=useState<ImportedExcelRow[]>([])
 const [searchLoading,setSearchLoading]=useState(false)
 const [searchPage,setSearchPage]=useState(0)
 const [importedLoading,setImportedLoading]=useState(false)
 const [importedError,setImportedError]=useState('')
 const [editingImported,setEditingImported]=useState<ImportedExcelRow|null>(null)
 const [importedDraft,setImportedDraft]=useState<Record<string,string>>({})
 const [savingImported,setSavingImported]=useState(false)
 const [savingRecord,setSavingRecord]=useState(false)
 const [recordOpen,setRecordOpen]=useState(false)
 const [recordDraft,setRecordDraft]=useState<Record<string,string>>({})
 const [search,setSearch]=useState('')
 const [show,setShow]=useState(false)
 const [formStep,setFormStep]=useState(1)
 const [editing,setEditing]=useState<Trip|null>(null)
 const [toast,setToast]=useState('')
 const [draft,setDraft]=useState({mode:'direct' as 'direct'|'transship',coalType:'Нүүрс',contract:'',mineTicket:'',mineVehicle:'',mineDrivers:[] as string[],mineDate:today(),mineNet:'',accountingType:'Үндсэн тээвэр',owner:'',carrier:'Их говийн хүлэгүүд ХХК',route:'',trailerType:'Давхар',loadingScale:'',loadingRate:'',unloadDate:'',unloadNet:'',unloadTicket:'',shortage:'0',paperwork:'0',loadUnloadFee:'0',exchangeRate:'',extraCosts:'0',khadMode:'transload' as 'transload'|'warehouse',khadVehicle:'',khadDrivers:[] as string[],khadDate:today(),portVehicle:'',portDrivers:[] as string[],portDate:today(),khadTicket:'',khadGross:'',khadTare:'',khadNet:'',portTicket:'',portGross:'',portTare:'',portNet:''})
 const [driverDraft,setDriverDraft]=useState({name:'',phone:'',email:'',bankAccount:'',regNumber:''})
 const [driverSearch,setDriverSearch]=useState('')
 const [editingDriverId,setEditingDriverId]=useState<string|null>(null)
 const [pendingDeleteDriver,setPendingDeleteDriver]=useState<Driver|null>(null)
 const [fuelDraft,setFuelDraft]=useState({date:today().slice(0,10),vehicleId:'',driverId:'',station:'',litres:'',unitPrice:'',note:''})
 const [fuelFormOpen,setFuelFormOpen]=useState(false)
 const [fuelEditId,setFuelEditId]=useState<string|null>(null)
 const [fuelImportedRows,setFuelImportedRows]=useState<ImportedExcelRow[]>([])
 const [fuelImportedLoading,setFuelImportedLoading]=useState(false)
 const [fuelImportedError,setFuelImportedError]=useState('')
 const [fuelPage,setFuelPage]=useState(0)
 const [fuelSearch,setFuelSearch]=useState(''),[fuelStationFilter,setFuelStationFilter]=useState<string[]>([]),[fuelStationFilterOpen,setFuelStationFilterOpen]=useState(false),[fuelStationSearch,setFuelStationSearch]=useState(''),[fuelOwnershipFilter,setFuelOwnershipFilter]=useState('Бүгд'),[fuelFrom,setFuelFrom]=useState(''),[fuelTo,setFuelTo]=useState(''),[importedFrom,setImportedFrom]=useState(''),[importedTo,setImportedTo]=useState('')
 const [advanceDraft,setAdvanceDraft]=useState({date:today().slice(0,10),driverId:'',amount:'',note:''})
 const [advanceSearch,setAdvanceSearch]=useState('')
 const [advanceEditId,setAdvanceEditId]=useState<string|null>(null)
 const [deductionDraft,setDeductionDraft]=useState({date:today().slice(0,10),driverId:'',amount:'',reason:''})
 const [deductionSearch,setDeductionSearch]=useState('')
 const [deductionEditId,setDeductionEditId]=useState<string|null>(null)
 useEffect(()=>{setTab(section==='fuel'?'fuel':section==='fleet'?'vehicles':section==='settlement'?'payroll':section==='trips'?'total':'movement')},[section])
 useEffect(()=>{
  if(!sourceDrivers.length&&!sourceVehicles.length)return
  setDb(current=>{
   const normalize=(value:string)=>value.normalize('NFKC').toLocaleUpperCase('mn-MN').replace(/[\s\-–—_]/g,'').trim()
   const previousVehicles=current.vehicles
   const idByPlate=new Map(previousVehicles.map(v=>[normalize(v.plate),v.id]))
   const vehicles=sourceVehicles.map(v=>({
    id:idByPlate.get(normalize(v.plate))||v.id||'technical-'+normalize(v.plate),
    plate:v.plate.trim(),trailer:v.trailer||'Бүртгэлтэй',
    owner:v.owner||v.source||'',source:v.source,chassis:v.chassis
   }))
   const oldPlateById=new Map(previousVehicles.map(v=>[v.id,v.plate]))
   const keepPlate=(leg?:Leg)=>leg?{...leg,vehiclePlate:leg.vehiclePlate||oldPlateById.get(leg.vehicleId)||vehicles.find(v=>v.id===leg.vehicleId)?.plate||undefined}:undefined
   const trips=current.trips.map(t=>({...t,mineLeg:keepPlate(t.mineLeg)!,khadIn:keepPlate(t.khadIn),khadOut:keepPlate(t.khadOut),portLeg:keepPlate(t.portLeg)}))
   const drivers=sourceDrivers.map((d,i)=>({...current.drivers.find(x=>x.id===d.id||x.name===d.name),id:d.id||current.drivers.find(x=>x.name===d.name)?.id||'main-driver-'+i,...d}))
   return {...current,drivers,vehicles:sourceVehicles.length?vehicles:current.vehicles,trips}
  })
 },[sourceDrivers,sourceVehicles]);
 const loadSharedDrivers=async()=>{
  const {data,error}=await supabase.from('fleet_drivers')
   .select('id,driver_username,full_name,phone,email,reg_number,bank_account,active,created_at')
   .eq('active',true).order('created_at',{ascending:false})
  if(error)throw error
  const mapped:Driver[]=(data||[]).map((row:any)=>({
   id:row.id,name:row.full_name||'',phone:row.phone||'',email:row.email||'',
   bankAccount:row.bank_account||'',regNumber:row.reg_number||'',user:row.driver_username||''
  }))
  setDb(current=>({...current,drivers:mapped}))
  onDriversChange?.(mapped.map(({id,name,phone,email,bankAccount,regNumber,user})=>({id,name,phone,email,bankAccount,regNumber,user})))
  return mapped
 }
 useEffect(()=>{
  let active=true
  const migrateAndLoad=async()=>{
   try{
    const {data:existing,error:readError}=await supabase.from('fleet_drivers')
     .select('id,full_name,phone,email,legacy_key,active')
    if(readError)throw readError
    // Bring local-only entries into the shared table once, without replacing newer cloud values.
    for(const d of sourceDrivers){
     const email=(d.email||'').trim().toLowerCase()
     const phone=(d.phone||'').replace(/\D/g,'')
     const name=d.name.trim().toLocaleLowerCase('mn-MN')
     const matched=(existing||[]).find((x:any)=>
      (email&&String(x.email||'').trim().toLowerCase()===email)||
      (phone&&String(x.phone||'').replace(/\D/g,'')===phone)||
      String(x.full_name||'').trim().toLocaleLowerCase('mn-MN')===name
     )
     if(!matched&&d.name.trim()){
      const stable=email||phone||name.replace(/\s+/g,'-')
      const {error:insertError}=await supabase.from('fleet_drivers').upsert({
       full_name:d.name.trim(),phone:d.phone||'',email:d.email||null,
       reg_number:d.regNumber||null,bank_account:d.bankAccount||null,
       legacy_key:'app-driver:'+stable,active:true
      },{onConflict:'legacy_key',ignoreDuplicates:true})
      if(insertError)throw insertError
     }
    }
    if(active)await loadSharedDrivers()
   }catch(error){
    if(active)note(error instanceof Error?'Жолоочийн нэгдсэн бүртгэл уншигдсангүй: '+error.message:'Жолоочийн нэгдсэн бүртгэлтэй холбогдож чадсангүй.')
   }
  }
  void migrateAndLoad()
  const channel=supabase.channel('fleet-drivers-live-register')
   .on('postgres_changes',{event:'*',schema:'public',table:'fleet_drivers'},()=>{if(active)void loadSharedDrivers().catch(error=>note(error instanceof Error?error.message:'Жолоочийн мэдээлэл шинэчлэгдсэнгүй.'))})
   .subscribe()
  return()=>{active=false;void supabase.removeChannel(channel)}
 },[])
 useEffect(()=>{localStorage.setItem(key,JSON.stringify(db))},[db])
 const importedSheetByTab:Record<string,string>={total:'НИЙТ',main:'Үндсэн',salary:'Цалин'}
 useEffect(()=>{setImportedPage(0);setImportedSearch('')},[tab])
 useEffect(()=>{
  const bottom=importedTableScrollRef.current
  const top=importedTopScrollRef.current
  if(!bottom||!top)return
  const resize=()=>{
   const spacer=top.firstElementChild as HTMLElement|null
   if(spacer)spacer.style.width=bottom.scrollWidth+'px'
   top.style.display=bottom.scrollWidth>bottom.clientWidth+1?'block':'none'
   if(top.scrollLeft!==bottom.scrollLeft)top.scrollLeft=bottom.scrollLeft
  }
  resize()
  const observer=new ResizeObserver(resize)
  observer.observe(bottom)
  if(bottom.firstElementChild)observer.observe(bottom.firstElementChild)
  return()=>observer.disconnect()
 },[tab,importedPage,importedLoading,importedRows.length,importedFrom,importedTo])
 useEffect(()=>{
  if(section!=='fuel'){setFuelImportedRows([]);return}
  let active=true;setFuelImportedLoading(true);setFuelImportedError('')
  ;(async()=>{try{
   const all:ImportedExcelRow[]=[]
   for(const sheetName of ['Түлш ИХ говь','Түлш Сүүнгийн туяа ']){
    for(let offset=0;offset<10000;offset+=1000){
     const {data,error}=await supabase.from('transport_excel_imports').select('id,row_number,row_data,sheet_name').eq('sheet_name',sheetName).order('row_number',{ascending:true}).range(offset,offset+999)
     if(error)throw error
     const batch=(data||[]) as ImportedExcelRow[];all.push(...batch);if(batch.length<1000)break
    }
   }
   if(active)setFuelImportedRows(all)
  }catch(error){if(active){setFuelImportedError(error instanceof Error?error.message:'Өмнөх түлшний Excel мэдээлэл татахад алдаа гарлаа.');setFuelImportedRows([])}}
  finally{if(active)setFuelImportedLoading(false)}})()
  return()=>{active=false}
 },[section])
 useEffect(()=>{setFuelPage(0)},[fuelSearch,fuelStationFilter,fuelOwnershipFilter,fuelFrom,fuelTo])
 useEffect(()=>{setImportedPage(0)},[importedFrom,importedTo,importedSearch])
 useEffect(()=>{const sheetName=importedSheetByTab[tab];if(!sheetName){setImportedRows([]);return}let active=true;setImportedLoading(true);setImportedError('');(async()=>{try{const all:ImportedExcelRow[]=[];for(let offset=0;offset<20000;offset+=1000){const {data,error}=await supabase.from('transport_excel_imports').select('id,row_number,row_data,sheet_name').eq('sheet_name',sheetName).order('row_number',{ascending:false}).order('imported_at',{ascending:false}).range(offset,offset+999);if(error)throw error;const batch=(data||[]) as ImportedExcelRow[];all.push(...batch);if(batch.length<1000)break}if(active)setImportedRows(all)}catch(e){if(active){setImportedError(e instanceof Error?e.message:'Excel мэдээлэл татахад алдаа гарлаа.');setImportedRows([])}}finally{if(active)setImportedLoading(false)}})();return()=>{active=false}},[tab])
 useEffect(()=>{if(!searchOpen)return;const term=importedSearch.trim().toLocaleLowerCase();if(term.length<2){setSearchResults([]);setSearchLoading(false);return}let active=true;const timer=window.setTimeout(async()=>{setSearchLoading(true);setSearchResults([]);setSearchPage(0);try{const sheetName=importedSheetByTab[tab];if(!sheetName)throw new Error('Excel хуудас олдсонгүй.');let offset=0;const all:ImportedExcelRow[]=[];while(true){const {data,error}=await supabase.from('transport_excel_imports').select('id,row_number,row_data,sheet_name').eq('sheet_name',sheetName).order('row_number').range(offset,offset+999);if(error)throw error;const batch=(data||[]) as ImportedExcelRow[];all.push(...batch);if(batch.length<1000)break;offset+=1000;if(!active)return}const found=all.filter(row=>!(sheetName==='Зам Сүүнгийн туяа'&&(['ПОСТ','САР'].includes(String(row.row_data?.__EMPTY||'').trim())||String(row.row_data?.__EMPTY_1||'').trim()==='ПОСТ'))&&Object.values(row.row_data||{}).some(value=>String(value??'').toLocaleLowerCase().includes(term)));if(active)setSearchResults(found)}catch(error){if(active)setImportedError(error instanceof Error?error.message:'Хайлт хийхэд алдаа гарлаа.')}finally{if(active)setSearchLoading(false)}},300);return()=>{active=false;window.clearTimeout(timer)}},[searchOpen,importedSearch,tab])
 const openImportedEdit=(row:ImportedExcelRow)=>{setEditingImported(row);setImportedDraft(Object.fromEntries(Object.entries(row.row_data||{}).map(([k,v])=>[k,v===null||v===undefined?'':String(v)])))}
 const saveImportedEdit=async()=>{if(!editingImported)return;setSavingImported(true);try{const {data:{user},error:authError}=await supabase.auth.getUser();if(authError)throw authError;if(!user)throw new Error('Supabase-д дахин нэвтэрнэ үү.');const nextData:Record<string,unknown>={...editingImported.row_data};for(const [key,value] of Object.entries(importedDraft)){const old=editingImported.row_data[key];nextData[key]=typeof old==='number'&&value.trim()!==''?Number(value):value}const {error:updateError}=await supabase.from('transport_excel_imports').update({row_data:nextData}).eq('id',editingImported.id);if(updateError)throw updateError;const {error:historyError}=await supabase.from('transport_excel_edit_history').insert({import_row_id:editingImported.id,edited_by:user.id,old_row_data:editingImported.row_data,new_row_data:nextData});if(historyError)throw historyError;setImportedRows(current=>current.map(row=>row.id===editingImported.id?{...row,row_data:nextData}:row));setEditingImported(null);note('Excel мөрийн засвар хадгалагдлаа.')}catch(e){note(e instanceof Error?e.message:'Засвар хадгалахад алдаа гарлаа.')}finally{setSavingImported(false)}}
 const note=(s:string)=>{setToast(s);window.setTimeout(()=>setToast(''),2400)}
 const saveRecord=async(sheetName:string,values:Record<string,string>,calculated:Record<string,string>)=>{
  if(!Object.values(values).some(v=>String(v||'').trim()))return note('Бүртгэлийн мэдээлэл оруулна уу.')
  setSavingRecord(true)
  try{
   const {data:{user},error:authError}=await supabase.auth.getUser()
   if(authError)throw authError
   if(!user)throw new Error('Supabase-д дахин нэвтэрнэ үү.')
   const {data:lastRow,error:lastError}=await supabase.from('transport_excel_imports').select('row_number').eq('sheet_name',sheetName).order('row_number',{ascending:false}).limit(1).maybeSingle()
   if(lastError)throw lastError
   const rowNumber=Number(lastRow?.row_number||0)+1
   const rowData:Record<string,unknown>={...values,...calculated}
   const {data,error}=await supabase.from('transport_excel_imports').insert({source_file:'manual-entry',imported_by:user.id,sheet_name:sheetName,row_number:rowNumber,row_data:rowData,import_batch:'manual-'+Date.now()}).select('id,row_number,row_data,sheet_name').single()
   if(error)throw error
   const inserted=data as ImportedExcelRow
   setImportedRows(current=>[inserted,...current].sort((a,b)=>b.row_number-a.row_number))
   setImportedPage(0)
   setRecordOpen(false)
   note(sheetName+' бүртгэл Supabase-д хадгалагдлаа.')
  }catch(e){note(e instanceof Error?e.message:'Бүртгэл хадгалахад алдаа гарлаа.')}
  finally{setSavingRecord(false)}
 }
 const vehicle=(id:string)=>db.vehicles.find(x=>x.id===id)
 const vehiclePlate=(leg?:Leg)=>leg?.vehiclePlate||vehicle(leg?.vehicleId||'')?.plate||'Машин бүртгэлээс олдоогүй'
 const driverNames=(ids:string[])=>ids.map(id=>db.drivers.find(x=>x.id===id)?.name||'').filter(Boolean).join(', ')||'—'
 const trips=useMemo(()=>db.trips.filter(t=>[t.id,t.mineTicket,t.contract,t.coalType,vehiclePlate(t.mineLeg),driverNames(t.mineLeg.driverIds)].join(' ').toLowerCase().includes(search.toLowerCase())),[db,search])
 const visibleDrivers=useMemo(()=>db.drivers.filter(d=>[d.name,d.phone,d.email,d.regNumber,d.bankAccount].join(' ').toLocaleLowerCase('mn-MN').includes(driverSearch.trim().toLocaleLowerCase('mn-MN'))),[db.drivers,driverSearch])
 const visibleAdvances=useMemo(()=>(db.advances||[]).filter(x=>[x.date,db.drivers.find(d=>d.id===x.driverId)?.name,x.amount,x.note].join(' ').toLocaleLowerCase('mn-MN').includes(advanceSearch.trim().toLocaleLowerCase('mn-MN'))),[db.advances,db.drivers,advanceSearch])
 const visibleDeductions=useMemo(()=>(db.deductions||[]).filter(x=>[x.date,db.drivers.find(d=>d.id===x.driverId)?.name,x.amount,x.reason,x.status].join(' ').toLocaleLowerCase('mn-MN').includes(deductionSearch.trim().toLocaleLowerCase('mn-MN'))),[db.deductions,db.drivers,deductionSearch])
 const resetDriverDraft=()=>{setDriverDraft({name:'',phone:'',email:'',bankAccount:'',regNumber:''});setEditingDriverId(null)}
 const addDriver=async()=>{
  if(!driverDraft.name.trim())return note('Жолоочийн нэр оруулна уу.')
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(driverDraft.email.trim()))return note('Gmail хаягаа зөв оруулна уу.')
  if(driverDraft.regNumber.trim()&&!/^[А-ЯӨҮЁ]{2}\d{8}$/i.test(driverDraft.regNumber.trim()))return note('Регистрийн дугаарыг 2 үсэг + 8 тоогоор оруулна уу.')
  const duplicate=db.drivers.find(d=>d.id!==editingDriverId&&((d.email||'').toLowerCase()===(driverDraft.email||'').trim().toLowerCase()||(driverDraft.regNumber&&d.regNumber===driverDraft.regNumber)))
  if(duplicate)return note('Ижил Gmail эсвэл регистрийн дугаартай жолооч бүртгэлтэй байна.')
  try{
   const payload={full_name:driverDraft.name.trim(),phone:driverDraft.phone.trim(),email:driverDraft.email.trim().toLowerCase(),reg_number:driverDraft.regNumber.trim()||null,bank_account:driverDraft.bankAccount.trim()||null,active:true,updated_at:new Date().toISOString()}
   if(editingDriverId){
    const {error}=await supabase.from('fleet_drivers').update(payload).eq('id',editingDriverId)
    if(error)throw error
   }else{
    const {error}=await supabase.from('fleet_drivers').insert({...payload,legacy_key:'register-driver:'+driverDraft.email.trim().toLowerCase()})
    if(error)throw error
   }
   await loadSharedDrivers()
   resetDriverDraft()
   note(editingDriverId?'Жолоочийн мэдээлэл шинэчлэгдлээ.':'Жолоочийн мэдээлэл нэгдсэн санд хадгалагдлаа.')
  }catch(error){note(error instanceof Error?'Жолооч хадгалахад алдаа гарлаа: '+error.message:'Жолооч хадгалахад алдаа гарлаа.')}
 }
 const editDriver=(driver:Driver)=>{setDriverDraft({name:driver.name,phone:driver.phone||'',email:driver.email||'',bankAccount:driver.bankAccount||'',regNumber:driver.regNumber||''});setEditingDriverId(driver.id);requestAnimationFrame(()=>document.querySelector('.driver-register-grid')?.scrollIntoView({behavior:'smooth',block:'center'}))}
 const exportDrivers=()=>downloadCsv('joloochiin-burtgel.csv',[['Нэр','Утас','Gmail','Регистр','Банкны данс','Бүртгэлийн дугаар'],...visibleDrivers.map(d=>[d.name,d.phone,d.email,d.regNumber,d.bankAccount,d.id])])
 const openNewDriver=()=>{resetDriverDraft();requestAnimationFrame(()=>document.querySelector('.driver-register-grid')?.scrollIntoView({behavior:'smooth',block:'center'}))}
 const deleteDriver=(driver:Driver)=>{const linkedTrip=db.trips.some(t=>t.mineLeg.driverIds.includes(driver.id)||!!t.khadIn?.driverIds.includes(driver.id)||!!t.portLeg?.driverIds.includes(driver.id));const linkedFuel=(db.fuelEntries||[]).some(x=>x.driverId===driver.id);const linkedAdvance=(db.advances||[]).some(x=>x.driverId===driver.id);const linkedDeduction=(db.deductions||[]).some(x=>x.driverId===driver.id);if(linkedTrip||linkedFuel||linkedAdvance||linkedDeduction)return note('Энэ жолооч рейс, түлш эсвэл цалингийн түүхтэй тул устгах боломжгүй. Түүхийг хадгалахын тулд бүртгэлийг үлдээнэ үү.');setPendingDeleteDriver(driver)}
 const confirmDeleteDriver=async()=>{
  if(!pendingDeleteDriver)return
  const driver=pendingDeleteDriver
  try{
   const {error}=await supabase.from('fleet_drivers').update({active:false,updated_at:new Date().toISOString()}).eq('id',driver.id)
   if(error)throw error
   await loadSharedDrivers()
   if(editingDriverId===driver.id)resetDriverDraft()
   setPendingDeleteDriver(null)
   note('Жолоочийн бүртгэлийг идэвхгүй болголоо. Түүх хадгалагдсан.')
  }catch(error){note(error instanceof Error?error.message:'Жолоочийн бүртгэлийг шинэчилж чадсангүй.')}
 }
 const importedFuelRows=useMemo(()=>{
  const yearCounts=new Map<string,number>()
  for(const row of fuelImportedRows){
   const data=row.row_data||{}
   const exact=parseFuelDate(row.sheet_name.trim()==='Түлш ИХ говь'?data['Огноо']:data['__EMPTY_2'])
   if(exact){const year=exact.slice(0,4);yearCounts.set(year,(yearCounts.get(year)||0)+1)}
  }
  const inferredYear=Array.from(yearCounts.entries()).sort((a,b)=>b[1]-a[1])[0]?.[0]||String(new Date().getFullYear())
  return fuelImportedRows.map(row=>{
   const data=row.row_data||{}
   const companyA=row.sheet_name.trim()==='Түлш ИХ говь'
   const rawDate=companyA?data['Огноо']:data['__EMPTY_2']
   const exactDate=parseFuelDate(rawDate)
   const monthText=String(companyA?(data['Сар']??''):(data['__EMPTY']??'')).trim()
   let match=monthText.match(/^(\d{4})[-/.](\d{1,2})$/)
   let monthYear=match?.[1]||inferredYear
   let monthNumber=match?.[2]||''
   if(!monthNumber){match=monthText.match(/^(\d{1,2})\s*(?:сар|month)?$/i);monthNumber=match?.[1]||''}
   const monthFallback=monthNumber?monthYear+'-'+monthNumber.padStart(2,'0'):''
   const monthOnly=!exactDate&&Boolean(monthFallback)
   const date=exactDate||(monthFallback?monthFallback+'-01':'')
   const litres=parseFuelNumber(companyA?data['__EMPTY_1']:data['__EMPTY_6'])
   const unitPrice=parseFuelNumber(companyA?data['Нэгж үнэ']:data['__EMPTY_7'])
   const explicitTotal=parseFuelNumber(companyA?data[' Нийт  ']:data['__EMPTY_8'])
   const noteBase=String(companyA?(data['Шатахууны төрөл']??''):(data['ШАТАХУУН 1-12 САР']??'')).trim()
   return {id:'excel-'+row.id,date,dateDisplay:exactDate||monthFallback||'Огноо бүртгээгүй',monthOnly,station:canonicalFuelStation(String(companyA?(data['ШТС']??data['№_1']??''):(data['__EMPTY_1']??''))),vehicle:String(companyA?(data['Улсын дугаар']??''):(data['__EMPTY_3']??'')).trim(),ownership:companyA?'Их говийн хүлэгүүд':'Сүүнгийн туяа',driver:String(companyA?(data['Ачсан жолооч']??''):(data['__EMPTY_4']??'')).trim(),litres,unitPrice,total:explicitTotal||litres*unitPrice,note:monthOnly?(noteBase?'Сарын огноо · '+noteBase:'Өдөр тодорхойгүй · сарын баганаас'):noteBase,imported:true as const}
  }).filter(row=>row.litres>0&&(row.date||row.station!=='Тодорхойгүй'||row.vehicle||row.driver))
 },[fuelImportedRows])
 const manualFuelRows=useMemo(()=>(db.fuelEntries||[]).map(row=>{
  const vehicle=db.vehicles.find(v=>v.id===row.vehicleId);const driver=db.drivers.find(d=>d.id===row.driverId)
  return {id:'manual-'+row.id,date:row.date,dateDisplay:row.date,monthOnly:false,station:canonicalFuelStation(row.station||''),vehicle:vehicle?.plate||'—',ownership:'Гараар бүртгэсэн',driver:driver?.name||'—',litres:row.litres,unitPrice:row.unitPrice,total:row.litres*row.unitPrice,note:row.note||'',imported:false as const}
 }),[db.fuelEntries,db.vehicles,db.drivers])
 const allFuelRows=useMemo(()=>[...manualFuelRows,...importedFuelRows].sort((a,b)=>b.date.localeCompare(a.date)),[manualFuelRows,importedFuelRows])
 const fuelStationOptions=useMemo(()=>Array.from(new Set(allFuelRows.map(row=>row.station).filter(Boolean))).sort((a,b)=>a.localeCompare(b,'mn')),[allFuelRows])
 const fuelStationCounts=useMemo(()=>allFuelRows.reduce((counts,row)=>{if(row.station)counts.set(row.station,(counts.get(row.station)||0)+1);return counts},new Map<string,number>()),[allFuelRows])
 const visibleFuelRows=useMemo(()=>allFuelRows.filter(row=>{const hasDate=Boolean(row.date);const dateMatch=(!fuelFrom&&!fuelTo)||(hasDate&&(row.monthOnly?(!fuelFrom||row.date.slice(0,7)>=fuelFrom.slice(0,7))&&(!fuelTo||row.date.slice(0,7)<=fuelTo.slice(0,7)):(!fuelFrom||row.date>=fuelFrom)&&(!fuelTo||row.date<=fuelTo)));return dateMatch&&(fuelStationFilter.length===0||fuelStationFilter.includes(row.station))&&(fuelOwnershipFilter==='Бүгд'||row.ownership===fuelOwnershipFilter)&&[row.dateDisplay,row.station,row.vehicle,row.driver,row.ownership,row.note].join(' ').toLocaleLowerCase().includes(fuelSearch.trim().toLocaleLowerCase())}),[allFuelRows,fuelFrom,fuelTo,fuelStationFilter,fuelOwnershipFilter,fuelSearch])
 const fuelTotalLitres=visibleFuelRows.reduce((sum,row)=>sum+row.litres,0)
 const fuelTotalCost=visibleFuelRows.reduce((sum,row)=>sum+row.total,0)
 const fuelPageSize=100
 const fuelPageRows=visibleFuelRows.slice(fuelPage*fuelPageSize,(fuelPage+1)*fuelPageSize)
 const fuelPageCount=Math.ceil(visibleFuelRows.length/fuelPageSize)
  const addFuel=()=>{const litres=Number(fuelDraft.litres),unitPrice=Number(fuelDraft.unitPrice),station=fuelDraft.station.trim();if(!fuelDraft.vehicleId||!fuelDraft.driverId||!station||litres<=0||unitPrice<=0)return note('ШТС, машин, жолооч, литр, нэгж үнийг бүрэн оруулна уу.');const entry:FuelEntry={id:fuelEditId||uid(),...fuelDraft,station,litres,unitPrice};setDb(d=>({...d,fuelEntries:fuelEditId?(d.fuelEntries||[]).map(x=>x.id===fuelEditId?entry:x):[entry,...(d.fuelEntries||[])],fuelStations:[...new Set([...(d.fuelStations||[]),station])]}));setFuelDraft({...fuelDraft,station,litres:'',unitPrice:'',note:''});setFuelEditId(null);setFuelFormOpen(false);note(fuelEditId?'Түлшний бүртгэл шинэчлэгдлээ.':'Түлшний бүртгэл хадгалагдлаа.')}
 const editFuel=(id:string)=>{const row=(db.fuelEntries||[]).find(x=>x.id===id);if(!row)return;setFuelEditId(id);setFuelDraft({date:row.date,vehicleId:row.vehicleId,driverId:row.driverId,station:row.station||'',litres:String(row.litres),unitPrice:String(row.unitPrice),note:row.note||''});setFuelFormOpen(true)}
 const addAdvance=()=>{const amount=Number(advanceDraft.amount);if(!advanceDraft.driverId||amount<=0)return note('Жолооч болон урьдчилгааны дүнг оруулна уу.');const entry:AdvanceEntry={id:advanceEditId||uid(),...advanceDraft,amount};setDb(d=>({...d,advances:advanceEditId?(d.advances||[]).map(x=>x.id===advanceEditId?entry:x):[entry,...(d.advances||[])]}));setAdvanceDraft({...advanceDraft,amount:'',note:''});setAdvanceEditId(null);note(advanceEditId?'Урьдчилгааны бүртгэл шинэчлэгдлээ.':'Урьдчилгаа бүртгэгдлээ.')}
 const editAdvance=(row:AdvanceEntry)=>{setAdvanceEditId(row.id);setAdvanceDraft({date:row.date,driverId:row.driverId,amount:String(row.amount),note:row.note||''});requestAnimationFrame(()=>document.querySelector('.advance-register-form')?.scrollIntoView({behavior:'smooth',block:'center'}))}
 const exportAdvances=()=>downloadCsv('joloochiin-urьдчилgaa.csv',[['Огноо','Жолооч','Дүн','Тайлбар'],...visibleAdvances.map(x=>[x.date,db.drivers.find(d=>d.id===x.driverId)?.name||'—',x.amount,x.note])])
 const addDeduction=()=>{const amount=Number(deductionDraft.amount);if(!deductionDraft.driverId||amount<=0||!deductionDraft.reason.trim())return note('Жолооч, дүн, шалтгааныг бүрэн оруулна уу.');const existing=(db.deductions||[]).find(x=>x.id===deductionEditId);const entry:DeductionEntry={id:deductionEditId||uid(),...deductionDraft,amount,status:existing?.status||'pending'};setDb(d=>({...d,deductions:deductionEditId?(d.deductions||[]).map(x=>x.id===deductionEditId?entry:x):[entry,...(d.deductions||[])]}));setDeductionDraft({...deductionDraft,amount:'',reason:''});setDeductionEditId(null);note(deductionEditId?'Суутгалын мэдээлэл шинэчлэгдлээ.':'Суутгал шалгуулахаар бүртгэгдлээ.')}
 const editDeduction=(row:DeductionEntry)=>{if(row.status!=='pending')return note('Баталгаажсан суутгалын мөрийг засах боломжгүй.');setDeductionEditId(row.id);setDeductionDraft({date:row.date,driverId:row.driverId,amount:String(row.amount),reason:row.reason});requestAnimationFrame(()=>document.querySelector('.deduction-register-form')?.scrollIntoView({behavior:'smooth',block:'center'}))}
 const exportDeductions=()=>downloadCsv('joloochiin-suutgal.csv',[['Огноо','Жолооч','Дүн','Шалтгаан','Төлөв'],...visibleDeductions.map(x=>[x.date,db.drivers.find(d=>d.id===x.driverId)?.name||'—',x.amount,x.reason,x.status])])
 const driverTripPay=(t:Trip)=>{const net=t.unloadNet||t.mineLeg.net;const gross=(t.loadingRate||0)*net;const base=Math.max(0,gross-(t.shortage||0)-(t.paperwork||0)-(t.loadUnloadFee||0))*(t.exchangeRate||0)*.9;return base/Math.max(1,t.mineLeg.driverIds.length)}
 // Keep these callbacks explicitly referenced for strict TypeScript builds; their UI handlers and calculation are wired below.
 void addFuel; void addAdvance; void addDeduction; void driverTripPay; void exportDrivers; void exportAdvances; void exportDeductions; void editFuel;
 const create=()=>{if(!draft.mineVehicle||!draft.mineDrivers.length||!draft.mineNet||Number(draft.mineNet)<=0)return note('Уурхайн машин, жолооч, цэвэр жинг бүрэн оруулна уу.')
  const mine:Leg={id:uid(),kind:'mine',vehicleId:draft.mineVehicle,vehiclePlate:vehicle(draft.mineVehicle)?.plate,driverIds:draft.mineDrivers,date:draft.mineDate,ticket:draft.mineTicket,gross:0,tare:0,net:Number(draft.mineNet),status:'done'}
  const directPort:Leg={...mine,id:uid(),kind:'port',date:draft.mineDate,ticket:'',gross:0,tare:0,net:0,status:'pending'};const trip:Trip={id:'ИХ-'+new Date().getFullYear()+'-'+String(db.trips.length+1).padStart(5,'0'),createdAt:today(),mode:draft.mode,mineTicket:draft.mineTicket,coalType:draft.coalType,contract:draft.contract,mineLeg:mine,accountingType:draft.accountingType,owner:draft.owner,carrier:draft.carrier,route:draft.route,trailerType:draft.trailerType,loadingScale:draft.loadingScale,loadingRate:Number(draft.loadingRate)||0,unloadDate:draft.unloadDate,unloadNet:Number(draft.unloadNet)||0,unloadTicket:draft.unloadTicket,shortage:Number(draft.shortage)||0,paperwork:Number(draft.paperwork)||0,loadUnloadFee:Number(draft.loadUnloadFee)||0,exchangeRate:Number(draft.exchangeRate)||0,extraCosts:Number(draft.extraCosts)||0,khadMode:draft.mode==='transship'?draft.khadMode:'',portLeg:draft.mode==='direct'?directPort:undefined,status:'Уурхайн ачилт бүртгэгдсэн'}
  setDb(d=>({...d,trips:[trip,...d.trips]}));setShow(false);setDraft({...draft,mineTicket:'',mineNet:'',contract:''});note('Тээврийн бүртгэл үүслээ.')
 }
 const updateTrip=(id:string,patch:Partial<Trip>)=>setDb(d=>({...d,trips:d.trips.map(t=>t.id===id?{...t,...patch}:t)}))
 const addStage=(trip:Trip,kind:'khad'|'port')=>{const isPort=kind==='port',vehicleId=isPort?draft.portVehicle:draft.khadVehicle,driverIds=isPort?draft.portDrivers:draft.khadDrivers,date=isPort?draft.portDate:draft.khadDate;const ticket=isPort?draft.portTicket:draft.khadTicket, gross=Number(isPort?draft.portGross:draft.khadGross), tare=Number(isPort?draft.portTare:draft.khadTare), enteredNet=Number(isPort?draft.portNet:draft.khadNet), net=enteredNet>0?enteredNet:gross-tare;if(!vehicleId||!driverIds.length)return note('Тухайн шатны машин болон жолоочийг сонгоно уу.');if(!(gross>tare&&net>0))return note('Бохир жин, хоосон жинг зөв оруулж цэвэр жинг баталгаажуулна уу.')
  const leg:Leg={id:uid(),kind,vehicleId,vehiclePlate:vehicle(vehicleId)?.plate,driverIds,date,ticket,gross,tare,net,status:'done'}
  if(kind==='khad')updateTrip(trip.id,{khadIn:leg,status:'Цагаан хаданд хүлээн авсан'})
  else updateTrip(trip.id,{portLeg:leg,status:'Боомтын жин бүртгэгдсэн'})
  setEditing(null);setDraft(d=>({...d,khadTicket:'',khadGross:'',khadTare:'',khadNet:'',portTicket:'',portGross:'',portTare:'',portNet:''}));note(isPort?'Боомтын шат бүртгэгдлээ.':'Цагаан хадны шат бүртгэгдлээ.')
 }
 const completeTrip=(trip:Trip)=>{if(!trip.portLeg||trip.portLeg.net<=0)return note('Боомтын бодит жинг эхлээд бүртгэнэ үү.');updateTrip(trip.id,{status:'Дууссан'})}
 const exportCsv=()=>{const rows=[['Тээврийн дугаар','Төрөл','Гэрээ','Нүүрсний төрөл','Уурхайн машин','Уурхайн жолооч','Ачилтын тн','Цагаан хадны горим','Төлөв'],...trips.map(t=>[t.id,t.mode==='direct'?'Шууд':'Дамжуулан',t.contract,t.coalType,vehicle(t.mineLeg.vehicleId)?.plate,driverNames(t.mineLeg.driverIds),t.mineLeg.net,t.khadMode,t.status])];const csv=rows.map(r=>r.map(v=>'"'+String(v??'').replace(/"/g,'""')+'"').join(',')).join(String.fromCharCode(10));const a=document.createElement('a'),url=URL.createObjectURL(new Blob(['\uFEFF'+csv],{type:'text/csv;charset=utf-8'}));a.href=url;a.download='teevriin-burtgel.csv';a.click();URL.revokeObjectURL(url)}
 const DriverSelect=({value,onChange}:{value:string[];onChange:(v:string[])=>void})=><select multiple value={value} onChange={e=>onChange(Array.from(e.target.selectedOptions).map(o=>o.value))}>{db.drivers.map(d=><option key={d.id} value={d.id}>{d.name}</option>)}</select>
 const VehicleSelect=({value,onChange}:{value:string;onChange:(v:string)=>void})=><select value={value} onChange={e=>onChange(e.target.value)}><option value="">Машин сонгох</option>{db.vehicles.map(v=><option key={v.id} value={v.id}>{v.plate} · {v.trailer}</option>)}</select>
 const legInfo=(leg?:Leg)=><>{leg? <><b>{vehiclePlate(leg)}</b><small>{driverNames(leg.driverIds)} · {leg.date.replace('T',' ')}</small>{leg.ticket&&<small>Тасалбар: {leg.ticket}</small>}{leg.net>0&&<small>Цэвэр жин: {fmt(leg.net)} тн</small>}</>:'Одоогоор бүртгээгүй'}</>
 return <div className="transport-register">
  {section!=='trips'&&section!=='fuel'&&<div className="tr-kpis"><div><Truck/><b>{db.trips.length}</b><small>Нийт тээвэр</small></div><div><Users/><b>{db.drivers.length}</b><small>Жолооч</small></div><div><Package/><b>{fmt(db.trips.reduce((s,t)=>s+t.mineLeg.net,0))} тн</b><small>Уурхайн ачилт</small></div><div><Warehouse/><b>{db.trips.filter(t=>t.khadMode==='warehouse').length}</b><small>Агуулахын горим</small></div></div>}

  {section!=='trips'&&section!=='fuel'&&<div className="tr-tabs tr-excel-tabs">{((section==='transport'?[['movement','Тээврийн явц'],['main','Үндсэн']]:section==='fleet'?[['vehicles','Машины бүртгэл'],['drivers','Жолоочийн бүртгэл']]:section==='settlement'?[['payroll','Сарын цалин'],['drivercalc','Хуучин локал тооцоо'],['advances','Урьдчилгаа'],['deductions','Түлшний зөрчил'],['salary','Excel цалин']]:section==='fuel'?[['fuel','Түлшний бүртгэл']]:[]) as string[][]).map(([id,label])=><button className={tab===id?'active':''} onClick={()=>setTab(id)} key={id}>{label}</button>)}</div>}
   {(()=> {
    const map: Record<string,string> = {total:'НИЙТ',main:'Үндсэн',roadST:'Зам Сүүнгийн туяа',roadS:'Зам сүүн',salary:'Цалин'};
    const sheet = map[tab];
    if (!sheet) return null;
    const def = sheets[sheet];
    // Цалин sheet-ийн мөрийн утгыг эх Excel-ийн бодит баганын байрлалтай тулгасан.
    const salaryColumns=[
      {key:'_route',label:'Тээврийн төрөл / чиглэл',fallback:['__EMPTY']},
      {key:'_load_date',label:'Ачилтын огноо',fallback:['Ачсан огноо']},
      {key:'_vehicle_plate',label:'Улсын дугаар',fallback:['Улсын дугаар','Тээврийн хэрэгслийн дугаар','ТХ дугаар','Машин №']},
      {key:'_load_tons',label:'Ачсан жин (тн)',fallback:['Улсын дугаар']},
      {key:'_unload_tons',label:'Буулгасан жин (тн)',fallback:['Ачсан тн']},
      {key:'_tariff',label:'Тариф / нэгж үнэ',fallback:['Буулгасан тн']},
      {key:'_total_yuan',label:'Нийт юань (эх Excel)',fallback:['__EMPTY_1']},
      {key:'_driver_name',label:'Жолоочийн нэр',fallback:['Бодогдсон нийт юань','Бодогдсон нийт юань']},
      {key:'_bank_account',label:'Банкны дансны дугаар',fallback:['Жолоочийн нэрс']},
      {key:'_phone',label:'Утас',fallback:['Утас']},
      {key:'_registration',label:'Регистрийн дугаар',fallback:['Регист']},
      {key:'_total_amount',label:'Бодогдсон нийт дүн',fallback:['Буудал']},
      {key:'_rate',label:'Ханш / тариф (эх Excel)',fallback:['Бодогдсон юань','Ханш']},
      {key:'_scale_fee',label:'Пүүний төлбөр',fallback:['Пүүний төлбөр']},
      {key:'_loading_fee',label:'Ачилтын мөнгө',fallback:['Ачилтын мөнгө']},
      {key:'_salary',label:'Бодогдсон цалин',fallback:['__EMPTY_2','Бодогдсон цалин ']},
      {key:'_advance',label:'Урьдчилгаа',fallback:['Урьдчилгаа ']},
      {key:'_paid_amount',label:'Олгосон мөнгө',fallback:[]},
      {key:'_paid_date',label:'Олгосон огноо',fallback:[' Олгосон мөнгө ','Олгосон огноо']}
    ] as const;
    const allExcelKeys=[...new Set(importedRows.flatMap(r=>Object.keys(r.row_data||{})))].filter(k=>importedRows.some(r=>{const v=r.row_data?.[k];return v!==null&&v!==undefined&&String(v).trim()!=='';}));
    const totalColumns=[
      ['Огноо','Сар'],['Рейс','Рейс №'],['Эзэмшигч','Эзэмшигч'],['Тээвэр хийсэн байгууллага','Тээвэрлэгч'],['Тээврийн чиглэл','Тээврийн төрөл'],['Ачилт хийсэн огноо','Ачилтын огноо'],['Тээврийн хэрэгслийн дугаар','Улсын дугаар'],['Чиргүүлийн төрөл','Чиргүүл'],[' Ачсан пүүний газар ','Ачилтын пүү'],['Падааны дугаар','Ачилтын падаан'],[' Цэвэр жин(кг) ','Ачилтын жин (тн)'],[' Ханш ','Ханш (¥/тн)'],['Буулгасан он сар','Буулгалтын огноо'],['Буулгасан жин','Буулгасан жин (тн)'],['Падааны дугаар_1','Буулгалтын падаан'],[' Нийт Юань ','Нийт юань'],['Дутагдал','Дутагдал (¥)'],['Бүрдүүлэл','Бүрдүүлэлт (¥)'],['Ачиж буулгах','Ачиж буулгах (¥)'],[' Цэвэр дүн ','Цэвэр юань'],[' Ханш _1','Ханш (₮/¥)'],[' Тээврийн хөлс Юань ','Тээврийн хөлс (¥)'],[' Тээврийн хөлс ','Тээврийн хөлс (₮)'],[' Компаны суутгал ','Компанийн суутгал (₮)']
    ] as const;
    const roadSTColumns=[['__EMPTY','Сар'],['__EMPTY_1','Пост'],['__EMPTY_2','Огноо'],['__EMPTY_3','Тээврийн төрөл'],['__EMPTY_4','Чиглэл'],['__EMPTY_5','ТХ дугаар'],['__EMPTY_6','Цэвэр жин (тн)'],['__EMPTY_7','Компани нэр'],['__EMPTY_8','Уурхай'],['__EMPTY_9','Төлбөрийн дүн 1'],['__EMPTY_10','Төлбөрийн дүн 2'],['__EMPTY_11','Нийт төлбөр']] as const;
    const excelKeys=sheet==='Цалин'?salaryColumns.map(column=>column.key):sheet==='НИЙТ'?totalColumns.map(([k])=>k).filter(k=>importedRows.some(r=>Object.prototype.hasOwnProperty.call(r.row_data,k))):sheet==='Зам Сүүнгийн туяа'?roadSTColumns.map(([k])=>k).filter(k=>allExcelKeys.includes(k)):allExcelKeys.filter(k=>!/^__EMPTY(?:_\d+)?$/i.test(k.trim())&&k.trim()!=='');
    const displayHeader=(k:string)=>sheet==='Цалин'?(salaryColumns.find(column=>column.key===k)?.label||k):sheet==='НИЙТ'?(totalColumns.find(([key])=>key===k)?.[1]||k):sheet==='Зам Сүүнгийн туяа'?(roadSTColumns.find(([key])=>key===k)?.[1]||k):(k==='__EMPTY_1'?'Түлшний хэмжээ':k);
    const displayCell=(row:ImportedExcelRow,k:string)=>{
      let v=row.row_data?.[k];
      if(sheet==='Цалин'&&(v===null||v===undefined||String(v).trim()==='')){
        const column=salaryColumns.find(item=>item.key===k);
        for(const legacyKey of column?.fallback||[]){
          const candidate=row.row_data?.[legacyKey];
          if(candidate!==null&&candidate!==undefined&&String(candidate).trim()!==''){v=candidate;break;}
        }
      }
      return v===null||v===undefined||String(v).trim()===''?'—':String(v).trim();
    };
    const isVehicleExcelField=(k:string)=>['Тээврийн хэрэгслийн дугаар','ТХ дугаар','Улсын дугаар','_vehicle_plate','vehicle_plate','vehicle','Машины дугаар'].includes(k)||(sheet==='Зам Сүүнгийн туяа'&&k==='__EMPTY_5');
    const matchExcelVehicle=(row:ImportedExcelRow,k:string)=>{
      if(!isVehicleExcelField(k))return null;
      const raw=displayCell(row,k);
      if(raw==='—')return null;
      return findRegisteredPlate(raw,sourceVehicles);
    };
    const displayExcelCell=(row:ImportedExcelRow,k:string)=>{
      const value=displayCell(row,k);
      if(!isVehicleExcelField(k)||value==='—')return value;
      const match=matchExcelVehicle(row,k);
      return match?'✓ '+match.plate:value+' · бүртгэлд байхгүй';
    };
    const isHeaderRow=(r:ImportedExcelRow)=>sheet==='Зам Сүүнгийн туяа'&&(['ПОСТ','САР'].includes(String(r.row_data?.__EMPTY||'').trim())||String(r.row_data?.__EMPTY_1||'').trim()==='ПОСТ');
    const rowDate=(r:ImportedExcelRow)=>{const candidates=[r.row_data?._load_date,r.row_data?.['Ачилт хийсэн огноо'],r.row_data?.['Ачсан огноо'],r.row_data?.['Огноо'],r.row_data?.['Буулгасан он сар'],r.row_data?.['Буулгасан огноо'],r.row_data?.['Авсан огноо'],r.row_data?.['__EMPTY_2']];for(const candidate of candidates){const d=String(candidate??'').trim();if(!d)continue;let m=d.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);if(m)return m[1]+'-'+m[2].padStart(2,'0')+'-'+m[3].padStart(2,'0');m=d.match(/^(\d{1,2})[/.](\d{1,2})[/.](\d{2,4})$/);if(m){const year=m[3].length===2?'20'+m[3]:m[3];return year+'-'+m[1].padStart(2,'0')+'-'+m[2].padStart(2,'0')}}return ''}; const visibleRows=importedRows.filter(r=>{const day=rowDate(r);return !isHeaderRow(r)&&(!importedFrom||(day&&day>=importedFrom))&&(!importedTo||(day&&day<=importedTo))&&(!importedSearch.trim()||Object.values(r.row_data||{}).some(v=>String(v??'').toLocaleLowerCase().includes(importedSearch.trim().toLocaleLowerCase())))}); const pageRows=visibleRows.slice(importedPage*100,importedPage*100+100);
    return (
     <>
     <section className="panel">
      <div className="head">
       <div><h2>{section==='trips'?'Нийт рейс / падааны нэгтгэл':def.title+' · бүртгэл'}</h2><p>{section==='trips'?'Excel-ээс импортолсон рейсийн дэлгэрэнгүй мэдээлэл. Хайлт, огнооны шүүлтүүр, CSV таталт ашиглана.':'Excel хуудасны багана тус бүрээр тусад нь бүртгэнэ.'}</p></div>
       {section!=='trips'&&<button className="primary" onClick={() => {setRecordSheet(sheet);setRecordDraft(Object.fromEntries(def.fields.map(x => [x.key,x.kind === 'date' ? today().slice(0,10) : ''])));setRecordOpen(true)}}><Plus size={15}/> Бүртгэл нэмэх</button>}
      </div>
      <div style={{marginTop:18}}>
       <div className="head"><div><h3>Excel-ээс импортолсон мэдээлэл</h3><p>{visibleRows.length.toLocaleString('mn-MN')} мөр · {visibleRows.length===0?'мэдээлэл алга':`${importedPage*100+1}–${Math.min((importedPage+1)*100,visibleRows.length)} мөр`} · 100 мөр/хуудас</p></div></div>
       <div className="excel-import-controls">
       <div className="toolbar excel-import-toolbar" style={{margin:'8px 0',display:'flex',gap:8,alignItems:'center',flexWrap:'wrap',minWidth:0}}>
        <button type="button" className="search excel-search excel-search-launch" style={{flex:'1 1 250px',minWidth:220}} onClick={()=>setSearchOpen(true)}><Search size={17}/><span>{importedSearch||"Бүх хуудсаас мэдээлэл хайх..."}</span><kbd>Хайх</kbd></button><label>Эхлэх огноо<input type="date" value={importedFrom} onChange={e=>setImportedFrom(e.target.value)}/></label><label>Дуусах огноо<input type="date" min={importedFrom||undefined} value={importedTo} onChange={e=>setImportedTo(e.target.value)}/></label><button type="button" onClick={()=>downloadCsv(sheet+'-filtered.csv',[excelKeys.map(displayHeader),...visibleRows.map(row=>excelKeys.map(k=>displayCell(row,k)))])}><Download size={15}/> Шүүсэн мэдээлэл татах</button><button type="button" onClick={()=>{const d=new Date();d.setDate(d.getDate()-6);setImportedSearch('');setImportedFrom(new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,10));setImportedTo(new Date(Date.now()-new Date().getTimezoneOffset()*60000).toISOString().slice(0,10))}}>Сүүлийн 7 хоног</button><button type="button" onClick={()=>{setImportedSearch('');setImportedFrom('');setImportedTo('')}}>Бүх хугацаа</button>
       </div>
       {importedError && <p className="error">{importedError}</p>}
       <div className="excel-import-pagination excel-import-pagination-top" style={{display:'flex',justifyContent:'flex-start',alignItems:'center',gap:12,padding:'8px 10px',margin:'5px 0',background:'#f2f5fb',border:'1px solid #e1e7f0',borderRadius:9}}>
        <span style={{fontSize:13,fontWeight:600,color:'#334155'}}>Нийт {visibleRows.length.toLocaleString('mn-MN')} мөр · Хуудас {visibleRows.length===0?0:importedPage+1} / {Math.max(1,Math.ceil(visibleRows.length/100))}</span>
        <div style={{display:'flex',gap:8}}>
         <button disabled={importedPage===0||importedLoading} onClick={()=>setImportedPage(p=>Math.max(0,p-1))}>← Өмнөх</button>
         <button disabled={(importedPage+1)*100>=visibleRows.length||importedLoading} onClick={()=>setImportedPage(p=>p+1)}>Дараагийн хуудас →</button>
        </div>
       </div>
       </div>
       {importedLoading ? <p className="empty">Excel мэдээлэл татаж байна...</p> : (<>
        <div ref={importedTopScrollRef} className="excel-top-scroll" aria-label="Хүснэгтийг хэвтээ чиглэлд гүйлгэх" onScroll={e=>{const bottom=importedTableScrollRef.current;if(bottom&&bottom.scrollLeft!==e.currentTarget.scrollLeft)bottom.scrollLeft=e.currentTarget.scrollLeft}}>
         <div style={{height:1,width:0}}/>
        </div>
        <div ref={importedTableScrollRef} className="table-scroll excel-import-scroll" onScroll={e=>{const top=importedTopScrollRef.current;if(top&&top.scrollLeft!==e.currentTarget.scrollLeft)top.scrollLeft=e.currentTarget.scrollLeft}} style={{width:'100%',overflowX:'auto',overflowY:'visible'}}>
         <table className="excel-import-table" style={{minWidth:1100,width:'max-content',borderCollapse:'separate',borderSpacing:0,tableLayout:'auto'}}>
          <thead><tr>
           <th style={{position:'sticky',left:0,top:0,zIndex:5,minWidth:105,whiteSpace:'nowrap',background:'#f1f5f9',textAlign:'center'}}>ҮЙЛДЭЛ</th>
           <th style={{position:'sticky',left:105,top:0,zIndex:5,minWidth:70,whiteSpace:'nowrap',background:'#f1f5f9'}}>ЭХ МӨР</th>
           {excelKeys.map(k=><th key={k} style={{position:'sticky',top:0,zIndex:3,minWidth:120,maxWidth:250,whiteSpace:'nowrap',padding:'11px 12px',background:'#f1f5f9',textAlign:'left',fontSize:12,fontWeight:700,color:'#334155'}}>{displayHeader(k)}</th>)}
          </tr></thead>
          <tbody>
           {pageRows.map(r=><tr key={r.id}>
            <td style={{position:'sticky',left:0,zIndex:2,background:'#fff',minWidth:105}}><button onClick={()=>openImportedEdit(r)}>Засах</button></td>
            <td style={{position:'sticky',left:105,zIndex:2,background:'#fff',minWidth:70}}>{r.row_number}</td>
            {excelKeys.map(k=><td key={k} style={{minWidth:120,maxWidth:250,whiteSpace:'nowrap',padding:'10px 12px'}}>{displayExcelCell(r,k)}</td>)}
           </tr>)}
          </tbody>
         </table>
         {!visibleRows.length && <p className="empty">{importedRows.length?'Хайлтад тохирох мөр олдсонгүй.':'Энэ Excel хуудсанд импортолсон мөр алга.'}</p>}
        </div>
       </>)}
       <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:12,padding:'10px 12px',margin:'8px 0',background:'#f8fafc',border:'1px solid #e2e8f0',borderRadius:10}}>
        <span style={{fontSize:13,color:'#475569'}}>Харагдаж буй {pageRows.length} мөр</span>
        <div style={{display:'flex',gap:8}}>
         <button disabled={importedPage===0||importedLoading} onClick={()=>setImportedPage(p=>Math.max(0,p-1))}>← Өмнөх</button>
         <button disabled={(importedPage+1)*100>=visibleRows.length||importedLoading} onClick={()=>setImportedPage(p=>p+1)}>Дараагийн хуудас →</button>
        </div>
       </div>
      </div>
     </section>
     {searchOpen&&<div className="overlay excel-search-overlay" onClick={()=>setSearchOpen(false)}><section className="excel-search-modal" onClick={e=>e.stopPropagation()}><header className="excel-search-modal-head"><div><small>EXCEL МЭДЭЭЛЛИЙН НЭГДСЭН ХАЙЛТ</small><h2>Мэдээлэл хайх</h2><p>{importedSheetByTab[tab]} · Бүх хуудасны мөрөөс хайна</p></div><button type="button" onClick={()=>setSearchOpen(false)}>×</button></header><div className="excel-search-modal-input"><Search size={20}/><input autoFocus value={importedSearch} onChange={e=>setImportedSearch(e.target.value)} onKeyDown={e=>{if(e.key==="Escape")setSearchOpen(false)}} placeholder="Машины дугаар, жолооч, рейс, огноо болон бусад мэдээлэл..."/><button type="button" onClick={()=>setImportedSearch("")} disabled={!importedSearch}>Цэвэрлэх</button></div><div className="excel-search-result-meta">{searchLoading?"Бүх мөрөөс хайж байна...":importedSearch.trim().length<2?"Хайх утгаа 2-оос дээш тэмдэгтээр оруулна уу.":searchResults.length.toLocaleString("mn-MN")+" илэрц олдлоо"}<span>{searchResults.length?"Хуудас "+(searchPage+1)+" / "+Math.max(1,Math.ceil(searchResults.length/80)):""}</span></div><div className="excel-search-results">{searchLoading?<div className="excel-search-empty">Бүх Excel мөрийг шалгаж байна...</div>:searchResults.length?<div className="table-scroll"><table className="excel-import-table"><thead><tr><th>ҮЙЛДЭЛ</th><th>ЭХ МӨР</th>{excelKeys.map(k=><th key={k}>{displayHeader(k)}</th>)}</tr></thead><tbody>{searchResults.slice(searchPage*80,searchPage*80+80).map(row=><tr key={row.id}><td><button onClick={()=>{setSearchOpen(false);openImportedEdit(row)}}>Засах</button></td><td>{row.row_number}</td>{excelKeys.map(k=><td key={k}>{displayExcelCell(row,k)}</td>)}</tr>)}</tbody></table></div>:<div className="excel-search-empty">{importedSearch.trim().length<2?"Хайлтын утга оруулна уу.":"Тохирох мэдээлэл олдсонгүй."}</div>}</div><footer className="excel-search-modal-foot"><span>{searchResults.length?"Нийт "+searchResults.length.toLocaleString("mn-MN")+" илэрц":"Хайлтын цонх"}</span><div><button disabled={searchPage===0||searchLoading} onClick={()=>setSearchPage(p=>Math.max(0,p-1))}>← Өмнөх</button><button disabled={(searchPage+1)*80>=searchResults.length||searchLoading} onClick={()=>setSearchPage(p=>p+1)}>Дараагийн хуудас →</button></div></footer></section></div>}
     </>
    );
   })()}
  
  {editingImported&&<div className="overlay" onClick={()=>setEditingImported(null)}><div className="modal tr-modal" onClick={e=>e.stopPropagation()}><div className="head"><div><h2>{editingImported.sheet_name} · мөр {editingImported.row_number} засах</h2><p>Өөрчилсөн мэдээлэл Supabase-д хадгалагдаж, өмнөх хувилбар түүхэнд үлдэнэ.</p></div><button onClick={()=>setEditingImported(null)}>×</button></div><div className="tr-form-grid">{Object.entries(importedDraft).map(([key,value])=><label key={key}>{editingImported.sheet_name==='Цалин'?(salaryEditLabels[key]||key.replace(/^_+/,'').replace(/_/g,' ')):key}<input type={editingImported.sheet_name==='Цалин'?(salaryEditDateFields.has(key)?'date':salaryEditNumberFields.has(key)?'number':'text'):typeof editingImported.row_data[key]==='number'?'number':'text'} step={salaryEditNumberFields.has(key)?'any':undefined} value={value} onChange={e=>setImportedDraft(d=>({...d,[key]:e.target.value}))}/></label>)}</div><div className="modal-actions"><button onClick={()=>setEditingImported(null)} disabled={savingImported}>Болих</button><button className="primary" onClick={saveImportedEdit} disabled={savingImported}>{savingImported?'Хадгалж байна...':'Өөрчлөлт хадгалах'}</button></div></div></div>}
  {recordOpen&&(()=>{const def=sheets[recordSheet];if(!def)return null;const calc=def.calc?def.calc(recordDraft):{};return <div className="overlay" onClick={()=>setRecordOpen(false)}><div className="modal tr-modal" onClick={e=>e.stopPropagation()}><div className="head"><div><h2>{def.title} · шинэ бүртгэл</h2><p>Энэ хуудасны талбаруудыг бөглөнө үү.</p></div><button onClick={()=>setRecordOpen(false)}>×</button></div><div className="tr-form-grid">{def.fields.map(field=><label key={field.key}>{field.label}<input type={field.kind==='number'?'number':field.kind==='date'?'date':'text'} min={field.kind==='number'?'0':undefined} step={field.kind==='number'?'0.01':undefined} value={recordDraft[field.key]||''} onChange={e=>setRecordDraft(v=>({...v,[field.key]:e.target.value}))}/></label>)}</div>{Object.keys(calc).length>0&&<div className="tr-accounting-preview"><b>Тооцоолол</b>{Object.entries(calc).map(([k,v])=><span key={k}>{({totalYuan:'Нийт юань',net:'Цэвэр дүн',transportFee:'Тээврийн хөлс',deduction:'Компаны суутгал',totalCost:'Нийт зардал',payable:'Гарт олгох',total:'Нийт үнэ',base:'Бодогдсон нийт юань',amount:'Бодогдсон юань',salary:'Бодогдсон цалин',paid:'Олгосон мөнгө'} as Record<string,string>)[k]||k}: <b>{v}</b></span>)}</div>}<div className="modal-actions"><button onClick={()=>setRecordOpen(false)}>Болих</button><button className="primary" disabled={savingRecord} onClick={()=>void saveRecord(recordSheet,recordDraft,calc)}>{savingRecord?'Хадгалж байна...':'Supabase-д хадгалах'}</button></div></div></div>})()}
  {tab==='movement'&&<section className="panel"><div className="head"><div><h2>Уурхай → Цагаан хад → Боомт</h2><p>Нэг тээврийн дугаарт бүх шатны бүртгэл холбогдоно.</p></div><button className="primary" onClick={()=>setShow(true)}><Plus size={15}/> Шинэ тээвэр</button></div><div className="toolbar"><div className="search"><Search size={15}/><input placeholder="Тээврийн дугаар, машин, жолооч, гэрээ хайх" value={search} onChange={e=>setSearch(e.target.value)}/></div><button onClick={exportCsv}><Download size={15}/> CSV</button></div>
   <div className="tr-list">{trips.map(t=><article className="tr-card" key={t.id}><div className="tr-card-head"><div><b>{t.id}</b><small>{t.mode==='direct'?'Шууд тээвэр':'Дамжуулан тээвэр'} · {t.accountingType||'Тооцооны төрөл сонгоогүй'} · {t.contract||'Гэрээ сонгоогүй'} · {t.coalType}</small></div><span className="pill info">{t.status}</span></div><div className="tr-flow"><div className="tr-stage done"><CheckCircle2/><b>Уурхайн ачилт</b>{legInfo(t.mineLeg)}{t.owner&&<small>Эзэмшигч: {t.owner} · {t.carrier}</small>}{t.loadingScale&&<small>Пүү: {t.loadingScale} · Чиргүүл: {t.trailerType}</small>}</div><ArrowRight/><div className={'tr-stage '+(t.khadIn?'done':'')}><Warehouse/><b>Цагаан хад</b><small>{t.mode==='direct'?'Дамжин өнгөрөх':t.khadMode==='warehouse'?'Агуулахад буулгах':'Шууд шилжүүлэн ачих'}</small>{legInfo(t.khadIn)}</div><ArrowRight/><div className={'tr-stage '+(t.portLeg?'done':'')}><Truck/><b>Боомт</b>{legInfo(t.portLeg)}</div></div><div className="tr-actions">{t.mode==='transship'&&!t.khadIn&&<button onClick={()=>{setEditing(t);setTab('trips')}}>Цагаан хадны шат нэмэх</button>}{t.mode==='transship'&&t.khadIn&&!t.portLeg&&<button onClick={()=>setEditing({...t,portLeg:{id:'',kind:'port',vehicleId:'',driverIds:[],date:today(),ticket:'',gross:0,tare:0,net:0,status:'pending'}})}>Боомтын шат нэмэх</button>}{t.mode==='direct'&&t.portLeg&&t.portLeg.net===0&&<button onClick={()=>{setEditing({...t,portLeg:{...t.portLeg!,id:'',vehicleId:'',driverIds:[],net:0}});setDraft(d=>({...d,portVehicle:t.mineLeg.vehicleId,portDrivers:t.mineLeg.driverIds,portDate:today()}))}}>Боомтын жин бүртгэх</button>}{t.portLeg&&t.portLeg.net>0&&t.status!=='Дууссан'&&<button className="primary" onClick={()=>completeTrip(t)}>Тээвэр дуусгах</button>}{t.unloadNet&&<small>Буулгалт: {fmt(t.unloadNet)} тн · {t.unloadTicket||'Падаангүй'}</small>}</div></article>)}{!trips.length&&<p className="empty">Одоогоор тээврийн бүртгэл алга. Шинэ тээвэр үүсгэнэ үү.</p>}</div>
  </section>}
  {tab==='drivers'&&<section className="panel driver-register-panel">
    <div className="head driver-register-heading"><div><div className="driver-register-title"><Users size={19}/><h2>{editingDriverId?'Жолоочийн мэдээлэл засах':'Жолоочийн бүртгэл'}</h2></div><p>Жолоочийн холбоо барих болон төлбөр тооцооны мэдээллийг нэг дор удирдана.</p></div><div className="driver-register-total"><b>{db.drivers.length}</b><span>Идэвхтэй жолооч</span></div></div>
   <div className="tr-form-grid driver-register-grid">
    <label>Жолоочийн нэр *<input value={driverDraft.name} onChange={e=>setDriverDraft({...driverDraft,name:e.target.value})} placeholder="Овог, нэр"/></label>
    <label>Утасны дугаар<input value={driverDraft.phone} onChange={e=>setDriverDraft({...driverDraft,phone:e.target.value})} placeholder="9911-2233"/></label>
    <label>Gmail хаяг *<input type="email" value={driverDraft.email} onChange={e=>setDriverDraft({...driverDraft,email:e.target.value.trim()})} placeholder="name@gmail.com"/></label>
    <label>Регистрийн дугаар<input value={driverDraft.regNumber} maxLength={10} onChange={e=>setDriverDraft({...driverDraft,regNumber:e.target.value.toUpperCase().replace(/[^А-ЯӨҮЁ0-9]/g,'')})} placeholder="АБ12345678"/></label>
    <label>Банкны дансны дугаар<input value={driverDraft.bankAccount} onChange={e=>setDriverDraft({...driverDraft,bankAccount:e.target.value.replace(/[^0-9]/g,'').slice(0,20)})} inputMode="numeric" placeholder="Дансны дугаар"/></label>
    <div className="driver-form-actions"><button className="primary" onClick={addDriver}>{editingDriverId?'Хадгалах':'Нэмэх'}</button>{editingDriverId&&<button type="button" onClick={resetDriverDraft}>Болих</button>}</div>
   </div>
   <div className="toolbar driver-register-toolbar">
    <div className="search"><Search size={15}/><input value={driverSearch} onChange={e=>setDriverSearch(e.target.value)} placeholder="Жолооч, утас, Gmail, регистр хайх..."/></div>
    <button type="button" onClick={exportDrivers}><Download size={15}/> Татах</button>
    <button type="button" className="primary" onClick={openNewDriver}><Plus size={15}/> Нэмэх</button>
   </div>
   <div className="driver-register-meta"><span>Хайлтын үр дүн <b>{visibleDrivers.length}</b></span><span>Нийт бүртгэл <b>{db.drivers.length}</b></span></div>
   <div className="table-scroll driver-register-scroll"><table className="driver-register-table">
    <thead><tr><th>ЖОЛООЧ</th><th>УТАС</th><th>РЕГИСТР</th><th>БАНКНЫ ДАНС</th><th>GMAIL</th><th>ДУГААР</th><th>ҮЙЛДЭЛ</th></tr></thead>
    <tbody>{visibleDrivers.map(d=><tr key={d.id}>
     <td><div className="driver-identity"><span>{d.name.trim().split(/\s+/).map(part=>part[0]).slice(0,2).join('').toLocaleUpperCase('mn-MN')}</span><b>{d.name}</b></div></td>
     <td><span className="driver-data-text">{d.phone||'Бүртгээгүй'}</span></td>
     <td><span className="driver-data-text">{d.regNumber||'—'}</span></td>
     <td className="mono driver-bank-account">{d.bankAccount||'—'}</td>
     <td><span className="driver-email-text">{d.email||'Gmail бүртгээгүй'}</span></td>
     <td><span className="driver-id-pill">{d.id.slice(-5).toLocaleUpperCase()}</span></td>
     <td><div className="driver-row-actions"><button type="button" onClick={()=>editDriver(d)}>Засах</button><button type="button" className="danger" onClick={()=>deleteDriver(d)}>Идэвхгүй</button></div></td>
    </tr>)}</tbody>
   </table>{!visibleDrivers.length&&<p className="empty">Хайлтад тохирох жолооч олдсонгүй.</p>}</div>
  </section>}
  {tab==='payroll'&&<PayrollWorkspace/>}
   {tab==='drivercalc'&&<section className="panel"><div className="head"><div><h2>Хуучин локал тооцоо</h2><p>Энэ нь өмнөх localStorage мэдээлэл дээр суурилсан хуучин тооцоо. Албан ёсны сарын цалинг шинэ “Сарын цалин” табаас бэлтгэнэ.</p></div></div><div className="table-scroll"><table><thead><tr><th>ЖОЛООЧ</th><th>РЕЙС</th><th>БОДОГДСОН ХӨЛС</th><th>УРЬДЧИЛГАА</th><th>ХУВИЙН МАШИНЫ ТҮЛШ</th><th>БАТАЛГААЖСАН ЗӨРЧИЛ</th><th>ҮЛДЭГДЭЛ</th></tr></thead><tbody>{db.drivers.map(d=>{const trips=db.trips.filter(t=>t.status==='Дууссан'&&t.mineLeg.driverIds.includes(d.id));const earned=trips.reduce((sum,t)=>sum+driverTripPay(t),0);const advances=(db.advances||[]).filter(x=>x.driverId===d.id).reduce((sum,x)=>sum+x.amount,0);const privateFuel=(db.fuelEntries||[]).filter(x=>x.driverId===d.id&&db.vehicles.find(v=>v.id===x.vehicleId)?.ownership==='private').reduce((sum,x)=>sum+x.litres*x.unitPrice,0);const deductions=(db.deductions||[]).filter(x=>x.driverId===d.id&&x.status==='confirmed').reduce((sum,x)=>sum+x.amount,0);return <tr key={d.id}><td>{d.name}</td><td>{trips.length}</td><td>{fmt(earned)} ₮</td><td>{fmt(advances)} ₮</td><td>{fmt(privateFuel)} ₮</td><td>{fmt(deductions)} ₮</td><td><b>{fmt(earned-advances-privateFuel-deductions)} ₮</b></td></tr>})}</tbody></table></div><p className="empty">Тооцоонд зөвхөн “Дууссан” төлөвтэй рейс орно. Компанийн машины түлш цалингаас хасагдахгүй.</p></section>}
  {tab==='fuel'&&<section className="panel fuel-register-panel">
   <div className="head fuel-register-head">
    <div>
     <h2>Түлшний бүртгэл</h2>
     <p>Өмнөх Excel импорт болон шинээр гараар бүртгэсэн түлшийг нэг жагсаалтаас харна.</p>
     <small className="fuel-import-meta">{fuelImportedLoading?'Excel-ийн өмнөх бүртгэлүүдийг татаж байна...':'Excel-ээс '+importedFuelRows.length.toLocaleString('mn-MN')+' мөр · гараар '+manualFuelRows.length.toLocaleString('mn-MN')+' бүртгэл'}</small>
    </div>
    <button type="button" className="primary" onClick={()=>setFuelFormOpen(true)}><Plus size={15}/> Түлш бүртгэх</button>
   </div>
   {fuelImportedError&&<p className="error">{fuelImportedError}</p>}
   <div className="fuel-summary-row">
    <div><small>Шүүсэн бүртгэл</small><b>{visibleFuelRows.length.toLocaleString('mn-MN')}</b></div>
    <div><small>Нийт литр</small><b>{fmt(fuelTotalLitres)} л</b></div>
    <div><small>Нийт дүн</small><b>{fmt(fuelTotalCost)} ₮</b></div>
   </div>
   <div className="toolbar fuel-toolbar">
    <div className="search"><Search size={15}/><input placeholder="ШТС, машин, жолооч хайх..." value={fuelSearch} onChange={e=>setFuelSearch(e.target.value)}/></div>
    <div className="fuel-station-filter-wrap">
     <button type="button" className="fuel-station-filter-trigger" aria-expanded={fuelStationFilterOpen} onClick={()=>setFuelStationFilterOpen(v=>!v)}>
      <span>{fuelStationFilter.length===0?'Бүх ШТС':fuelStationFilter.length===1?fuelStationFilter[0]:fuelStationFilter.length+' ШТС сонгосон'}</span><ChevronDown size={14}/>
     </button>
     {fuelStationFilterOpen&&<div className="fuel-station-filter-menu">
      <div className="fuel-station-filter-menu-head"><b>ШТС сонгох</b><button type="button" onClick={()=>setFuelStationFilter([])}>Бүгдийг сонгох</button></div>
      <div className="fuel-station-filter-search"><Search size={13}/><input value={fuelStationSearch} onChange={e=>setFuelStationSearch(e.target.value)} placeholder="ШТС-ийн нэр хайх..."/></div>
      {fuelStationOptions.filter(name=>name.toLocaleLowerCase('mn-MN').includes(fuelStationSearch.trim().toLocaleLowerCase('mn-MN'))).map(name=><label key={name} className="fuel-station-filter-option"><input type="checkbox" checked={fuelStationFilter.includes(name)} onChange={e=>setFuelStationFilter(current=>e.target.checked?[...current,name]:current.filter(x=>x!==name))}/><span>{name}</span><small>{fuelStationCounts.get(name)||0}</small></label>)}
      <div className="fuel-station-filter-menu-foot"><button type="button" onClick={()=>setFuelStationFilter([])}>Цэвэрлэх</button><button type="button" className="primary" onClick={()=>setFuelStationFilterOpen(false)}>Болсон</button></div>
     </div>}
    </div>
    <select value={fuelOwnershipFilter} onChange={e=>setFuelOwnershipFilter(e.target.value)}><option value="Бүгд">Бүх эх үүсвэр</option><option value="Их говийн хүлэгүүд">Их говийн хүлэгүүд</option><option value="Сүүнгийн туяа">Сүүнгийн туяа</option><option value="Гараар бүртгэсэн">Гараар бүртгэсэн</option></select>
    <label>Эхлэх огноо<input type="date" value={fuelFrom} onChange={e=>setFuelFrom(e.target.value)}/></label>
    <label>Дуусах огноо<input type="date" min={fuelFrom||undefined} value={fuelTo} onChange={e=>setFuelTo(e.target.value)}/></label>
    <button type="button" onClick={()=>downloadCsv('tulshnii-burtgel.csv',[['Огноо','ШТС','Машин','Эх үүсвэр','Жолооч','Литр','Нэгж үнэ','Нийт','Тайлбар'],...visibleFuelRows.map(x=>[x.date,x.station,x.vehicle,x.ownership,x.driver,x.litres,x.unitPrice,x.total,x.note])])}><Download size={15}/> Татах</button>
    <button type="button" onClick={()=>{setFuelSearch('');setFuelStationFilter([]);setFuelStationFilterOpen(false);setFuelStationSearch('');setFuelOwnershipFilter('Бүгд');setFuelFrom('');setFuelTo('')}}>Арилгах</button>
   </div>
   {visibleFuelRows.length>0&&<div className="fuel-pagination fuel-pagination-top">
    <span>Нийт {visibleFuelRows.length.toLocaleString('mn-MN')} бүртгэл · {fuelPage+1} / {fuelPageCount} хуудас · {fuelPage*fuelPageSize+1}–{Math.min((fuelPage+1)*fuelPageSize,visibleFuelRows.length)}</span>
    <div><button type="button" disabled={fuelPage===0} onClick={()=>setFuelPage(p=>Math.max(0,p-1))}>← Өмнөх</button><button type="button" disabled={fuelPage+1>=fuelPageCount} onClick={()=>setFuelPage(p=>Math.min(fuelPageCount-1,p+1))}>Дараах →</button></div>
   </div>}
   <div className="table-scroll fuel-table-scroll">
    <table className="fuel-table">
     <thead><tr><th>ОГНОО</th><th>ШТС</th><th>МАШИН</th><th>ЭХ ҮҮСВЭР</th><th>ЖОЛООЧ</th><th>ЛИТР</th><th>НЭГЖ ҮНЭ</th><th>НИЙТ</th><th>ТАЙЛБАР</th><th>ҮЙЛДЭЛ</th></tr></thead>
     <tbody>{fuelPageRows.map(row=><tr key={row.id}><td>{row.dateDisplay||'—'}</td><td>{row.station||'—'}</td><td>{row.vehicle||'—'}</td><td>{row.ownership}</td><td>{row.driver||'—'}</td><td>{fmt(row.litres)} л</td><td>{row.unitPrice?fmt(row.unitPrice)+' ₮':'—'}</td><td>{fmt(row.total)} ₮</td><td>{row.note||'—'}</td><td>{row.imported?<small>Excel эх мөр</small>:<button type="button" onClick={()=>editFuel(row.id.replace(/^manual-/,''))}>Засах</button>}</td></tr>)}</tbody>
    </table>
    {!fuelImportedLoading&&!visibleFuelRows.length&&<p className="empty">Энэ шүүлтүүрт тохирох түлшний бүртгэл олдсонгүй.</p>}
   </div>
   {visibleFuelRows.length>0&&<div className="fuel-pagination"><span>Нийт {visibleFuelRows.length.toLocaleString('mn-MN')} бүртгэл · {fuelPage+1} / {fuelPageCount} хуудас</span><div><button type="button" disabled={fuelPage===0} onClick={()=>setFuelPage(p=>Math.max(0,p-1))}>← Өмнөх</button><button type="button" disabled={fuelPage+1>=fuelPageCount} onClick={()=>setFuelPage(p=>Math.min(fuelPageCount-1,p+1))}>Дараах →</button></div></div>}
   {fuelFormOpen&&<div className="overlay fuel-entry-overlay" onClick={()=>setFuelFormOpen(false)}>
    <div className="modal tr-modal fuel-entry-modal" onClick={e=>e.stopPropagation()}>
     <div className="head"><div><h2>{fuelEditId?'Түлшний мэдээлэл засах':'Шинэ түлш бүртгэх'}</h2><p>ШТС, машин, жолооч болон түлшний хэмжээг оруулна.</p></div><button type="button" onClick={()=>setFuelFormOpen(false)}>×</button></div>
     <div className="tr-form-grid">
      <label>Огноо<input type="date" value={fuelDraft.date} onChange={e=>setFuelDraft({...fuelDraft,date:e.target.value})}/></label>
      <label>ШТС / Шатахуун түгээх станц<input list="fuel-station-options" value={fuelDraft.station} onChange={e=>setFuelDraft({...fuelDraft,station:e.target.value})} placeholder="ШТС-ийн нэр оруулах"/><datalist id="fuel-station-options">{fuelStationOptions.map(x=><option key={x} value={x}/>)}</datalist></label>
      <label>Машин<select value={fuelDraft.vehicleId} onChange={e=>setFuelDraft({...fuelDraft,vehicleId:e.target.value})}><option value="">Машин сонгох</option>{db.vehicles.map(v=><option key={v.id} value={v.id}>{v.plate} · {v.ownership==='private'?'Хувийн':'Компанийн'}</option>)}</select></label>
      <label>Жолооч<select value={fuelDraft.driverId} onChange={e=>setFuelDraft({...fuelDraft,driverId:e.target.value})}><option value="">Жолооч сонгох</option>{db.drivers.map(d=><option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
      <label>Түлш (литр)<input type="number" min="0.01" step="0.01" value={fuelDraft.litres} onChange={e=>setFuelDraft({...fuelDraft,litres:e.target.value})}/></label>
      <label>Нэгж үнэ (₮/л)<input type="number" min="0.01" step="0.01" value={fuelDraft.unitPrice} onChange={e=>setFuelDraft({...fuelDraft,unitPrice:e.target.value})}/></label>
      <label className="fuel-note-field">Тайлбар<input value={fuelDraft.note} onChange={e=>setFuelDraft({...fuelDraft,note:e.target.value})}/></label>
     </div>
     <div className="fuel-entry-total"><span>Нийт дүн</span><b>{fmt((Number(fuelDraft.litres)||0)*(Number(fuelDraft.unitPrice)||0))} ₮</b></div>
     <div className="modal-actions"><button type="button" onClick={()=>{setFuelFormOpen(false);setFuelEditId(null)}}>Болих</button><button type="button" className="primary" onClick={addFuel}>{fuelEditId?'Өөрчлөлт хадгалах':'Түлш бүртгэх'}</button></div>
    </div>
   </div>}
  </section>}
  {tab==='advances'&&<section className="panel">
   <div className="head"><div><h2>Жолоочийн урьдчилгаа</h2><p>Хайлт, таталт, засвар болон шинэ урьдчилгаа бүртгэл.</p></div></div>
   <div className="tr-form-grid advance-register-form">
    <label>Огноо<input type="date" value={advanceDraft.date} onChange={e=>setAdvanceDraft({...advanceDraft,date:e.target.value})}/></label>
    <label>Жолооч<select value={advanceDraft.driverId} onChange={e=>setAdvanceDraft({...advanceDraft,driverId:e.target.value})}><option value="">Жолооч сонгох</option>{db.drivers.map(d=><option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
    <label>Дүн (₮)<input type="number" min="1" value={advanceDraft.amount} onChange={e=>setAdvanceDraft({...advanceDraft,amount:e.target.value})}/></label>
    <label>Тайлбар<input value={advanceDraft.note} onChange={e=>setAdvanceDraft({...advanceDraft,note:e.target.value})}/></label>
   </div>
   <div className="toolbar"><button className="primary" onClick={addAdvance}>{advanceEditId?'Өөрчлөлт хадгалах':'Нэмэх'}</button>{advanceEditId&&<button onClick={()=>{setAdvanceEditId(null);setAdvanceDraft({date:today().slice(0,10),driverId:'',amount:'',note:''})}}>Болих</button>}</div>
   <div className="toolbar"><div className="search"><Search size={15}/><input value={advanceSearch} onChange={e=>setAdvanceSearch(e.target.value)} placeholder="Жолооч, огноо, дүн, тайлбар хайх..."/></div><button type="button" onClick={exportAdvances}><Download size={15}/> Татах</button><button type="button" className="primary" onClick={()=>{setAdvanceEditId(null);setAdvanceDraft({date:today().slice(0,10),driverId:'',amount:'',note:''});document.querySelector('.advance-register-form')?.scrollIntoView({behavior:'smooth',block:'center'})}}><Plus size={15}/> Нэмэх</button></div>
   <div className="table-scroll"><table><thead><tr><th>ОГНОО</th><th>ЖОЛООЧ</th><th>ДҮН</th><th>ТАЙЛБАР</th><th>ҮЙЛДЭЛ</th></tr></thead>
    <tbody>{visibleAdvances.map(x=><tr key={x.id}><td>{x.date}</td><td>{db.drivers.find(d=>d.id===x.driverId)?.name||'—'}</td><td>{fmt(x.amount)} ₮</td><td>{x.note||'—'}</td><td><button type="button" onClick={()=>editAdvance(x)}>Засах</button></td></tr>)}</tbody>
   </table>{!visibleAdvances.length&&<p className="empty">Хайлтад тохирох урьдчилгаа олдсонгүй.</p>}</div>
  </section>}
  {tab==='deductions'&&<section className="panel">
   <div className="head"><div><h2>Түлшний зөрчил / суутгал</h2><p>Шалгуулсан үед л тооцооноос хасна. Баталгаажсан мөрийг засварлахгүй.</p></div></div>
   <div className="tr-form-grid deduction-register-form">
    <label>Огноо<input type="date" value={deductionDraft.date} onChange={e=>setDeductionDraft({...deductionDraft,date:e.target.value})}/></label>
    <label>Жолооч<select value={deductionDraft.driverId} onChange={e=>setDeductionDraft({...deductionDraft,driverId:e.target.value})}><option value="">Жолооч сонгох</option>{db.drivers.map(d=><option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
    <label>Суутгах дүн (₮)<input type="number" min="1" value={deductionDraft.amount} onChange={e=>setDeductionDraft({...deductionDraft,amount:e.target.value})}/></label>
    <label>Шалтгаан / баримт<input value={deductionDraft.reason} onChange={e=>setDeductionDraft({...deductionDraft,reason:e.target.value})}/></label>
   </div>
   <div className="toolbar"><button className="primary" onClick={addDeduction}>{deductionEditId?'Өөрчлөлт хадгалах':'Нэмэх'}</button>{deductionEditId&&<button onClick={()=>{setDeductionEditId(null);setDeductionDraft({date:today().slice(0,10),driverId:'',amount:'',reason:''})}}>Болих</button>}</div>
   <div className="toolbar"><div className="search"><Search size={15}/><input value={deductionSearch} onChange={e=>setDeductionSearch(e.target.value)} placeholder="Жолооч, огноо, дүн, шалтгаан хайх..."/></div><button type="button" onClick={exportDeductions}><Download size={15}/> Татах</button><button type="button" className="primary" onClick={()=>{setDeductionEditId(null);setDeductionDraft({date:today().slice(0,10),driverId:'',amount:'',reason:''});document.querySelector('.deduction-register-form')?.scrollIntoView({behavior:'smooth',block:'center'})}}><Plus size={15}/> Нэмэх</button></div>
   <div className="table-scroll"><table><thead><tr><th>ОГНОО</th><th>ЖОЛООЧ</th><th>ДҮН</th><th>ШАЛТГААН</th><th>ТӨЛӨВ</th><th>ҮЙЛДЭЛ</th></tr></thead>
    <tbody>{visibleDeductions.map(x=><tr key={x.id}><td>{x.date}</td><td>{db.drivers.find(d=>d.id===x.driverId)?.name||'—'}</td><td>{fmt(x.amount)} ₮</td><td>{x.reason}</td><td>{x.status==='confirmed'?'Баталгаажсан':'Шалгаж байна'}</td><td><div className="driver-row-actions">{x.status==='pending'&&<button type="button" onClick={()=>editDeduction(x)}>Засах</button>}{x.status==='pending'&&<button onClick={()=>setDb(d=>({...d,deductions:(d.deductions||[]).map(y=>y.id===x.id?{...y,status:'confirmed'}:y)}))}>Баталгаажуулах</button>}</div></td></tr>)}</tbody>
   </table>{!visibleDeductions.length&&<p className="empty">Хайлтад тохирох суутгал олдсонгүй.</p>}</div>
  </section>}
  {tab==='vehicles'&&<TechnicalRegister/>}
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
  {pendingDeleteDriver&&<div className="overlay" role="presentation" onClick={()=>setPendingDeleteDriver(null)}><div className="modal" role="dialog" aria-modal="true" aria-labelledby="delete-driver-title" onClick={e=>e.stopPropagation()}><div className="head"><div><h2 id="delete-driver-title">Жолоочийн бүртгэл устгах</h2><p>Энэ үйлдлийг буцаах боломжгүй.</p></div><button type="button" onClick={()=>setPendingDeleteDriver(null)}>×</button></div><div className="confirm-delete-content"><div className="confirm-delete-icon">!</div><div><b>{pendingDeleteDriver.name}</b><p>Жолоочийн бүртгэлийг устгахдаа итгэлтэй байна уу?</p><small>Холбогдсон рейс, түлш, цалингийн түүх байгаа бол устгал хийхгүй.</small></div></div><div className="modal-actions"><button type="button" onClick={()=>setPendingDeleteDriver(null)}>Болих</button><button type="button" className="danger" onClick={confirmDeleteDriver}>Бүртгэл устгах</button></div></div></div>}
  {toast&&<div className="toast">{toast}</div>}
 </div>
}
