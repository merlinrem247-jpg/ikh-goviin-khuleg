import { useEffect, useMemo, useState } from 'react'
import { Search, RefreshCw, ChevronLeft, ChevronRight, Database } from 'lucide-react'
import { supabase } from './lib/supabase'
type ImportedRow={id:string;sheet_name:string;row_number:number;row_data:Record<string,unknown>;source_file:string;imported_at:string}
const PAGE_SIZE=50
const cell=(v:unknown)=>v===null||v===undefined?'—':typeof v==='object'?JSON.stringify(v):String(v)
export default function ImportedData(){
 const [sheets,setSheets]=useState<string[]>([]),[sheet,setSheet]=useState(''),[rows,setRows]=useState<ImportedRow[]>([]),[total,setTotal]=useState(0),[page,setPage]=useState(0),[query,setQuery]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('')
 const load=async()=>{
  setBusy(true);setError('')
  try{
   const {data:{session}}=await supabase.auth.getSession()
   if(!session)throw new Error('Supabase-д нэвтэрсэн байх шаардлагатай. Үүлэн хадгалалтын цонхоор нэвтэрнэ үү.')
   const {data:sh,error:shErr}=await supabase.from('transport_excel_imports').select('sheet_name').order('sheet_name')
   if(shErr)throw shErr
   const names=[...new Set((sh||[]).map(x=>x.sheet_name))]
   setSheets(names)
   const selected=sheet&&names.includes(sheet)?sheet:(names[0]||'')
   setSheet(selected)
   if(!selected){setRows([]);setTotal(0);return}
   const from=page*PAGE_SIZE
   const {data,error:err,count}=await supabase.from('transport_excel_imports').select('id,sheet_name,row_number,row_data,source_file,imported_at',{count:'exact'}).eq('sheet_name',selected).order('row_number').range(from,from+PAGE_SIZE-1)
   if(err)throw err
   setRows((data||[]) as ImportedRow[]);setTotal(count||0)
  }catch(e){setError(e instanceof Error?e.message:'Мэдээлэл татахад алдаа гарлаа.')}
  finally{setBusy(false)}
 }
 useEffect(()=>{load()},[sheet,page])
 const visible=useMemo(()=>{const q=query.trim().toLocaleLowerCase();return q?rows.filter(r=>(r.row_number+' '+Object.values(r.row_data||{}).map(cell).join(' ')).toLocaleLowerCase().includes(q)):rows},[rows,query])
 const columns=useMemo(()=>{const keys:string[]=[];rows.forEach(r=>Object.keys(r.row_data||{}).forEach(k=>{if(!keys.includes(k))keys.push(k)}));return keys},[rows])
 return <section className="panel" style={{padding:18}}>
  <div className="head"><div><h2 style={{display:'flex',alignItems:'center',gap:8}}><Database size={19}/> Импортолсон Excel мэдээлэл</h2><p>Хуудас тус бүрийн эх мөр, баганын мэдээллийг харах</p></div><button onClick={load} disabled={busy}><RefreshCw size={15}/> Шинэчлэх</button></div>
  {error&&<p className="error">{error}</p>}
  <div style={{display:'flex',gap:10,flexWrap:'wrap',alignItems:'center',margin:'14px 0'}}>
   <div role="tablist" aria-label="Excel хуудаснууд" style={{display:'flex',gap:7,overflowX:'auto',padding:'3px 1px 10px',width:'100%'}}>
    {sheets.map(s=><button key={s} role="tab" aria-selected={sheet===s} onClick={()=>{setPage(0);setQuery('');setSheet(s)}} style={{flex:'0 0 auto',padding:'9px 14px',borderRadius:9,border:sheet===s?'1px solid #1d4ed8':'1px solid #dbe2ea',background:sheet===s?'#1d4ed8':'#fff',color:sheet===s?'#fff':'#334155',fontWeight:sheet===s?700:500,whiteSpace:'nowrap',cursor:'pointer'}}>{s}</button>)}
   </div>
   <div className="search" style={{flex:1,minWidth:200}}><Search size={16}/><input placeholder="Энэ хуудсаас хайх..." value={query} onChange={e=>setQuery(e.target.value)}/></div>
   <span style={{fontSize:12,color:'#64748b'}}>Нийт {total.toLocaleString('mn-MN')} мөр</span>
  </div>
  <div className="table-scroll"><table><thead><tr><th>ЭХ МӨР</th>{columns.map(k=><th key={k}>{k}</th>)}</tr></thead><tbody>{visible.map(r=><tr key={r.id}><td>{r.row_number}</td>{columns.map(k=><td key={k}>{cell(r.row_data?.[k])}</td>)}</tr>)}</tbody></table>{!busy&&!visible.length&&<p className="empty">{query?'Хайлтад тохирох мөр олдсонгүй.':'Энэ хуудсанд мэдээлэл алга.'}</p>}</div>
  <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:10,marginTop:14}}><small style={{color:'#64748b'}}>Хуудас {page+1} / {Math.max(1,Math.ceil(total/PAGE_SIZE))} · {PAGE_SIZE} мөрөөр харуулна</small><div style={{display:'flex',gap:8}}><button disabled={busy||page===0} onClick={()=>setPage(p=>Math.max(0,p-1))}><ChevronLeft size={16}/> Өмнөх</button><button disabled={busy||(page+1)*PAGE_SIZE>=total} onClick={()=>setPage(p=>p+1)}>Дараах <ChevronRight size={16}/></button></div></div>
  {busy&&<small style={{color:'#64748b'}}>Мэдээлэл татаж байна...</small>}
 </section>
}
