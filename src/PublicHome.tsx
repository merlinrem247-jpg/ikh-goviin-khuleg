import { ArrowDown, ArrowUpRight, Facebook, Mail, MapPin, Phone, ShieldCheck, Truck } from 'lucide-react'
import './public-home.css'

type PublicHomeProps = {
  onLogin: () => void
}

const services = [
  {
    icon: Truck,
    title: 'Нүүрс тээвэр',
    description: 'Уул уурхайн бүтээгдэхүүн, нүүрс тээврийн үйл ажиллагаа.',
  },
  {
    icon: ArrowUpRight,
    title: 'Хил дамнасан тээвэр',
    description: 'Монгол Улсаас БНХАУ-ын чиглэлд хилийн боомтоор дамжих тээвэр.',
  },
  {
    icon: ShieldCheck,
    title: 'Тээврийн зохион байгуулалт',
    description: 'Тээврийн хэрэгсэл, жолооч болон өдөр тутмын ажиллагааны зохион байгуулалт.',
  },
]

export default function PublicHome({ onLogin }: PublicHomeProps) {
  return (
    <main className="public-site">
      <header className="public-header">
        <a className="public-brand" href="#home" aria-label="Их говийн хүлэгүүд ХХК нүүр хуудас">
          <img src="/brand-logo.webp" alt="Их говийн хүлэгүүд ХХК лого" />
          <span>
            <strong>Их говийн хүлэгүүд ХХК</strong>
            <small>АЧАА, НҮҮРС ТЭЭВЭР</small>
          </span>
        </a>
        <nav className="public-nav" aria-label="Үндсэн цэс">
          <a href="#about">Бидний тухай</a>
          <a href="#services">Үйл ажиллагаа</a>
          <a href="#contact">Холбоо барих</a>
        </nav>
        <button className="public-login" type="button" onClick={onLogin}>
          <ShieldCheck size={16} /> Системд нэвтрэх
        </button>
      </header>

      <section className="public-hero" id="home">
        <div className="public-hero-copy">
          <span className="public-eyebrow"><i /> МОНГОЛ · БНХАУ · АЧАА ТЭЭВЭР</span>
          <h1>Монгол–Хятадын хил дамнасан <em>нүүрс, ачаа тээвэр</em></h1>
          <p>Уул уурхайн бүтээгдэхүүн, нүүрс тээврийн үйл ажиллагааг хариуцлагатай, зохион байгуулалттайгаар гүйцэтгэнэ.</p>
          <div className="public-hero-actions">
            <a className="public-primary-link" href="tel:+97690740000"><Phone size={17} /> 9074 0000</a>
            <a className="public-secondary-link" href="#about">Дэлгэрэнгүй <ArrowDown size={16} /></a>
          </div>
        </div>
        <div className="public-hero-art" aria-hidden="true">
          <div className="public-art-sun" />
          <div className="public-art-route"><span /><span /><span /></div>
          <div className="public-art-mountain mountain-back" />
          <div className="public-art-mountain mountain-front" />
          <div className="public-art-road" />
          <div className="public-art-truck">
            <div className="truck-trailer" />
            <div className="truck-cabin" />
            <i className="truck-wheel wheel-one" />
            <i className="truck-wheel wheel-two" />
            <i className="truck-wheel wheel-three" />
          </div>
          <div className="public-art-caption"><span>ХИЛ ДАМНАСАН ТЭЭВЭР</span><b>НАЙДВАРТАЙ ТҮНШ</b></div>
        </div>
        <div className="public-hero-bottom"><span>Тээврийн үйл ажиллагаа</span><span>Монгол Улс <b>→</b> БНХАУ</span></div>
      </section>

      <section className="public-intro" id="about">
        <div>
          <span className="public-section-kicker">КОМПАНИЙН ТАНИЛЦУУЛГА</span>
          <h2>Бидний үйл ажиллагаа</h2>
        </div>
        <p>Их говийн хүлэгүүд ХХК нь ачаа, нүүрс тээврийн чиглэлээр үйл ажиллагаа явуулдаг. Монгол Улсаас БНХАУ-ын чиглэлд хилийн боомтоор дамжих тээврийн ажлыг зохион байгуулан ажилладаг.</p>
      </section>

      <section className="public-services" id="services">
        <div className="public-section-heading">
          <div><span className="public-section-kicker">ҮЙЛ АЖИЛЛАГААНЫ ЧИГЛЭЛ</span><h2>Бидний үйлчилгээ</h2></div>
          <span className="public-heading-note">Бодит үйл ажиллагаанд тулгуурлав</span>
        </div>
        <div className="public-service-grid">
          {services.map(({ icon: Icon, title, description }, index) => (
            <article className={`public-service-card service-card-${index + 1}`} key={title}>
              <div className="public-service-topline">
                <span className="public-service-number">0{index + 1} / 03</span>
                <span className="public-service-mark">ИХ ГОВИЙН ХҮЛЭГҮҮД</span>
              </div>
              <div className="public-service-visual">
                <img
                  src={index === 0
                    ? "https://cdn.pixabay.com/photo/2020/01/19/08/11/coal-4777050_1280.jpg"
                    : index === 1
                      ? "https://oss.imsilkroad.com/ice/xhsdata/2025/07/11/368415706280243201.jpg"
                      : "https://images.unsplash.com/photo-1766785368863-f2188a8c8b32?auto=format&fit=crop&fm=jpg&q=80&w=1000"}
                  alt={index === 0 ? "Монголын нүүрсний уурхайн хүнд даацын машинууд" : index === 1 ? "Монгол–Хятадын хилийн боомтоор нэвтрэх ачааны машинууд" : "Олон улсын замд явж буй ачааны автомашинууд"}
                  loading="lazy"
                />
                <span className="public-service-photo-shade" />
                <Icon className="public-service-icon" size={20} strokeWidth={1.8} />
                <span className="public-service-visual-label">{index === 0 ? 'COAL' : index === 1 ? 'BORDER' : 'FLEET'}</span>
              </div>
              <div className="public-service-content">
                <h3>{title}</h3>
                <p>{description}</p>
                <a href="#contact" aria-label={`${title} талаар холбогдох`}>Дэлгэрэнгүй <ArrowUpRight size={16} /></a>
              </div>
            </article>
          ))}
        </div>
      </section>

      <section className="public-contact" id="contact">
        <div className="public-contact-copy">
          <span className="public-section-kicker">ХОЛБОО БАРИХ</span>
          <h2>Бидэнтэй холбогдоорой</h2>
          <p>Тээврийн үйлчилгээ болон хамтын ажиллагааны талаар мэдээлэл авах бол бидэнтэй холбогдоно уу.</p>
          <div className="public-contact-actions">
            <a href="tel:+97690740000"><Phone size={17} /><span><small>УТАС</small><b>+976 9074 0000</b></span></a>
            <a href="mailto:igkh.llc@gmail.com"><Mail size={17} /><span><small>И-МЭЙЛ</small><b>igkh.llc@gmail.com</b></span></a>
            <a href="https://www.facebook.com/p/Их-говийн-хүлэгүүд-ХХК-61594652430277/" target="_blank" rel="noreferrer"><Facebook size={17} /><span><small>FACEBOOK</small><b>Их говийн хүлэгүүд ХХК</b></span><ArrowUpRight className="public-contact-arrow" size={15} /></a>
          </div>
        </div>
        <div className="public-address-card">
          <span className="public-address-icon"><MapPin size={22} /></span>
          <span className="public-section-kicker">МАНАЙ БАЙРШИЛ</span>
          <h3>Улаанбаатар хот</h3>
          <p>Хан-Уул дүүрэг, 3-р хороо,<br />Хан Өргөө оффис, 601 тоот</p>
          <a href="https://www.google.com/maps/search/?api=1&query=Хан+Өргөө+оффис+Хан-Уул+дүүрэг+Улаанбаатар" target="_blank" rel="noreferrer">Газрын зураг харах <ArrowUpRight size={15} /></a>
        </div>
      </section>

      <footer className="public-footer">
        <a className="public-footer-brand" href="#home"><img src="/brand-logo.webp" alt="" /> Их говийн хүлэгүүд ХХК</a>
        <span>© {new Date().getFullYear()} Их говийн хүлэгүүд ХХК. Бүх эрх хуулиар хамгаалагдсан.</span>
        <button type="button" onClick={onLogin}>Дотоод систем <ArrowUpRight size={14} /></button>
      </footer>
    </main>
  )
}
