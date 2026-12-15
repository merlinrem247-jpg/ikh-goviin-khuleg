import { useMemo, useState } from 'react'
import { Activity, ArrowDownToLine, Bell, CalendarDays, ChevronDown, ChevronLeft, ChevronRight, ClipboardList, FileSpreadsheet, FileText, Gauge, LayoutDashboard, Menu, Plus, Search, Settings2, ShieldCheck, TrendingUp, Truck, X } from 'lucide-react'

type Report = { id: string; title: string; category: string; date: string; owner: string; status: 'Бэлэн' | 'Шалгаж байна' | 'Ноорог'; size: string }
const initialReports: Report[] = [
  { id: 'IGK-2026-124', title: 'Өдөр тутмын үйлдвэрлэлийн тайлан', category: 'Үйлдвэрлэл', date: '2026-12-15', owner: 'Үйлдвэрлэлийн хэлтэс', status: 'Бэлэн', size: '1.2 MB' },
  { id: 'IGK-2026-123', title: 'Техник ашиглалтын тайлан', category: 'Техник', date: '2026-12-14', owner: 'Техникийн хэлтэс', status: 'Бэлэн', size: '864 KB' },
  { id: 'IGK-2026-122', title: 'Хүдрийн хөдөлгөөний тайлан', category: 'Үйлдвэрлэл', date: '2026-12-14', owner: 'Уурхайн хэсэг', status: 'Шалгаж байна', size: '—' },
  { id: 'IGK-2026-121', title: 'Аюулгүй ажиллагааны бүртгэл', category: 'ХАБЭА', date: '2026-12-13', owner: 'ХАБЭА хэлтэс', status: 'Бэлэн', size: '542 KB' },
  { id: 'IGK-2026-120', title: 'Ээлж хүлээлцсэн тайлан', category: 'Ээлж', date: '2026-12-13', owner: 'Ээлжийн ахлагч', status: 'Ноорог', size: '—' },
]
const nav = [{ label: 'Хянах самбар', icon: LayoutDashboard }, { label: 'Тайлангууд', icon: ClipboardList }, { label: 'Үйлдвэрлэл', icon: Activity }, { label: 'Техник', icon: Truck }, { label: 'Тохиргоо', icon: Settings2 }]
function App() {
  const [active, setActive] = useState('Хянах самбар')
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('Бүгд')
  const [reports, setReports] = useState(initialReports)
  const [showNew, setShowNew] = useState(false)
  const [newTitle, setNewTitle] = useState('')
  const [notice, setNotice] = useState('')
  const filtered = useMemo(() => reports.filter(r => (category === 'Бүгд' || r.category === category) && (r.title.toLowerCase().includes(query.toLowerCase()) || r.id.toLowerCase().includes(query.toLowerCase()))), [reports, category, query])
  const exportCsv = () => {
    const rows = [['Дугаар','Тайлангийн нэр','Ангилал','Огноо','Хариуцагч','Төлөв'], ...filtered.map(r => [r.id,r.title,r.category,r.date,r.owner,r.status])]
    const csv = '\uFEFF' + rows.map(row => row.map(v => '"' + String(v).replaceAll('"','""') + '"').join(',')).join('\n')
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }))
    const a = document.createElement('a'); a.href = url; a.download = 'ikh-goviin-khuleg-reports.csv'; a.click(); URL.revokeObjectURL(url)
    setNotice('Тайлангийн жагсаалтыг CSV файлаар татлаа.')
  }
  const addReport = () => {
    if (!newTitle.trim()) return
    setReports([{ id: 'IGK-2026-' + (125 + reports.length - initialReports.length), title: newTitle.trim(), category: 'Ерөнхий', date: new Date().toISOString().slice(0,10), owner: 'Миний бүртгэл', status: 'Ноорог', size: '—' }, ...reports])
    setNewTitle(''); setShowNew(false); setNotice('Шинэ тайлангийн бүртгэл үүслээ.')
  }
  const ready = reports.filter(r => r.status === 'Бэлэн').length
  return <div className="app-shell">
    <aside className="sidebar">
      <div className="brand"><div className="brand-mark">ИХ</div><div><strong>ИХ ГОВИЙН ХҮЛЭГ</strong><span>REPORTING WORKSPACE</span></div></div>
      <div className="workspace"><span className="workspace-dot" /> Уурхайн удирдлага <ChevronDown size={14}/></div>
      <div className="nav-caption">ҮНДСЭН ЦЭС</div>
      <nav>{nav.map(({label,icon:Icon}) => <button key={label} className={'nav-item ' + (active===label?'active':'')} onClick={() => setActive(label)}><Icon size={18}/><span>{label}</span>{label==='Тайлангууд' && <small>12</small>}</button>)}</nav>
      <div className="sidebar-bottom"><div className="help-card"><div className="help-icon"><ShieldCheck size={18}/></div><b>Мэдээлэл хамгаалагдсан</b><p>Тайлан, бүртгэлийн мэдээлэл нэг дор.</p></div><div className="user-row"><div className="avatar">УХ</div><div><b>Уурхайн хэрэглэгч</b><span>Администратор</span></div><ChevronDown size={15}/></div></div>
    </aside>
    <main className="main">
      <header className="topbar"><button className="mobile-menu"><Menu size={20}/></button><div className="crumb">Ажлын талбар <span>/</span> <b>{active}</b></div><div className="top-actions"><span className="today"><CalendarDays size={15}/> 2026 оны 12 сарын 15</span><button className="icon-btn" aria-label="Мэдэгдэл" onClick={() => setNotice('Одоогоор шинэ мэдэгдэл алга.')}><Bell size={18}/></button><div className="top-avatar">УХ</div></div></header>
      <div className="content">
        <div className="page-heading"><div><div className="eyebrow">МЭДЭЭЛЛИЙН НЭГДСЭН СИСТЕМ <span>•</span> 2026</div><h1>{active}</h1><p>Уурхайн өдөр тутмын мэдээлэл, тайланг нэг дороос удирдах.</p></div><button className="primary-btn" onClick={() => setShowNew(true)}><Plus size={17}/> Шинэ тайлан</button></div>
        <section className="stats-grid">
          <div className="stat-card"><div className="stat-top"><span>Нийт тайлан</span><div className="stat-icon violet"><FileText size={18}/></div></div><strong>1,284</strong><div className="stat-foot"><TrendingUp size={14}/> <b>+12.8%</b> <span>өмнөх сараас</span></div></div>
          <div className="stat-card"><div className="stat-top"><span>Бэлэн тайлан</span><div className="stat-icon green"><ShieldCheck size={18}/></div></div><strong>{ready + 126}</strong><div className="stat-foot positive"><span className="mini-dot"/> Баталгаажсан тайлан</div></div>
          <div className="stat-card"><div className="stat-top"><span>Шалгалтад байгаа</span><div className="stat-icon amber"><Activity size={18}/></div></div><strong>08</strong><div className="stat-foot"><span>Хянах шаардлагатай</span></div></div>
          <div className="stat-card"><div className="stat-top"><span>Техникийн бэлэн байдал</span><div className="stat-icon blue"><Gauge size={18}/></div></div><strong>92.4<span className="percent">%</span></strong><div className="progress"><i/></div><div className="stat-foot"><span>Зорилтот түвшин 90%</span></div></div>
        </section>
        <section className="overview-grid"><div className="panel production-panel"><div className="panel-heading"><div><h2>Үйлдвэрлэлийн тойм</h2><p>Сүүлийн 7 хоногийн гүйцэтгэл</p></div><button className="select-btn">Энэ долоо хоног <ChevronDown size={14}/></button></div><div className="production-summary"><div><span>Нийт олборлолт</span><strong>24,860 <small>тн</small></strong><em><TrendingUp size={13}/> 8.6%</em></div><div className="chart-legend"><span><i className="legend-a"/> Гүйцэтгэл</span><span><i className="legend-b"/> Төлөвлөгөө</span></div></div><div className="chart"><div className="y-labels"><span>5k</span><span>4k</span><span>3k</span><span>2k</span><span>1k</span><span>0</span></div><div className="chart-area"><div className="grid-lines"><i/><i/><i/><i/><i/><i/></div><div className="bars">{[{a:62,b:54},{a:76,b:67},{a:58,b:64},{a:88,b:75},{a:70,b:72},{a:95,b:82},{a:82,b:78}].map((v,i)=><div className="bar-group" key={i}><div className="bar-pair"><i style={{height:v.a+'%'}}/><i style={{height:v.b+'%'}}/></div><span>{['Дав','Мяг','Лха','Пүр','Баа','Бям','Ням'][i]}</span></div>)}</div></div></div></div><div className="panel quick-panel"><div className="panel-heading"><div><h2>Шуурхай үйлдэл</h2><p>Түгээмэл ашиглах хэсгүүд</p></div></div><button className="quick-action" onClick={() => setShowNew(true)}><div className="quick-icon purple"><Plus size={18}/></div><span><b>Тайлан үүсгэх</b><small>Шинэ тайлангийн бүртгэл</small></span><ChevronRight size={17}/></button><button className="quick-action" onClick={exportCsv}><div className="quick-icon mint"><FileSpreadsheet size={18}/></div><span><b>Excel-д татах</b><small>Жагсаалтыг CSV форматаар</small></span><ChevronRight size={17}/></button><button className="quick-action" onClick={() => window.print()}><div className="quick-icon peach"><FileText size={18}/></div><span><b>Хэвлэх / PDF</b><small>Хэвлэх цонх нээх</small></span><ChevronRight size={17}/></button></div></section>
        <section className="panel reports-panel"><div className="panel-heading reports-heading"><div><h2>Сүүлийн тайлангууд</h2><p>Бүртгэгдсэн тайлангийн жагсаалт</p></div><button className="text-btn" onClick={() => setActive('Тайлангууд')}>Бүгдийг харах <ChevronRight size={15}/></button></div><div className="toolbar"><div className="searchbox"><Search size={16}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Тайлан хайх..."/></div><div className="filters"><select value={category} onChange={e=>setCategory(e.target.value)}><option>Бүгд</option><option>Үйлдвэрлэл</option><option>Техник</option><option>ХАБЭА</option><option>Ээлж</option></select><button className="filter-btn" onClick={exportCsv}><ArrowDownToLine size={15}/> Татах</button></div></div><div className="table-wrap"><table><thead><tr><th>ТАЙЛАНГИЙН НЭР</th><th>АНГИЛАЛ</th><th>ОГНОО</th><th>ХАРИУЦАГЧ</th><th>ТӨЛӨВ</th><th></th></tr></thead><tbody>{filtered.map(r=><tr key={r.id}><td><div className="report-name"><div className="file-icon"><FileText size={17}/></div><div><b>{r.title}</b><small>{r.id}</small></div></div></td><td><span className="category-tag">{r.category}</span></td><td className="date-cell">{r.date}</td><td className="owner-cell">{r.owner}</td><td><span className={'status '+(r.status==='Бэлэн'?'done':r.status==='Ноорог'?'draft':'review')}><i/>{r.status}</span></td><td><button className="more-btn" aria-label="Тайлан татах" onClick={exportCsv}><ArrowDownToLine size={16}/></button></td></tr>)}</tbody></table>{filtered.length===0&&<div className="empty">Хайлтад тохирох тайлан олдсонгүй.</div>}</div><div className="table-footer"><span>Нийт <b>{filtered.length}</b> тайлан харуулж байна</span><div><button disabled><ChevronLeft size={15}/></button><button className="page-current">1</button><button><ChevronRight size={15}/></button></div></div></section>
        <footer>© 2026 ИХ ГОВИЙН ХҮЛЭГ <span>Нэгдсэн тайлангийн систем · Хувилбар 0.1.0</span></footer>
      </div>
    </main>
    {notice&&<div className="toast" role="status">{notice}<button onClick={()=>setNotice('')}><X size={15}/></button></div>}
    {showNew&&<div className="modal-backdrop" onClick={()=>setShowNew(false)}><div className="modal" onClick={e=>e.stopPropagation()}><div className="modal-head"><div><h2>Шинэ тайлан үүсгэх</h2><p>Эхлээд тайлангийн нэрийг оруулна уу.</p></div><button className="icon-btn" onClick={()=>setShowNew(false)}><X size={18}/></button></div><label>Тайлангийн нэр</label><input autoFocus value={newTitle} onChange={e=>setNewTitle(e.target.value)} onKeyDown={e=>e.key==='Enter'&&addReport()} placeholder="Жишээ: Өдрийн үйлдвэрлэлийн тайлан"/><div className="modal-actions"><button className="secondary-btn" onClick={()=>setShowNew(false)}>Болих</button><button className="primary-btn" onClick={addReport} disabled={!newTitle.trim()}>Үүсгэх <Plus size={16}/></button></div></div></div>}
  </div>
}
export default App