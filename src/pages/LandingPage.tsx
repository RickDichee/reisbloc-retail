import { useState, useEffect, useCallback, useRef } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import {
  ArrowUpRight,
  ArrowRight,
  Play,
  X,
  Menu,
  Check,
  Plus,
  Minus
} from 'lucide-react'
import { useAppStore } from '@/store/appStore'
import TesseractStage from '@/components/landing/TesseractStage'

type ActiveWorld = 'retail' | 'agents' | 'education' | 'kintsugi'

const ENGLISH_PROMPTS = [
  {
    context: 'EN EL TRANSPORTE O EN CASA',
    student: '"I have 15 minutes on the bus before class. Can we practice the job interview dialogue?"',
    coach:
      '"¡Claro! Aprovechemos el trayecto. I’ll be the interviewer: Tell me about a project you enjoyed working on."',
  },
  {
    context: 'EN EL COLEGIO O ESTUDIANDO SOLO',
    student: '"Yesterday I goed to the library to finish my workbook."',
    coach:
      '"¡Muy buena idea! Solo cambia ‘goed’ por ‘went’: ‘Yesterday I went to the library.’ Say the whole phrase out loud."',
  },
]

export default function LandingPage() {
  const navigate = useNavigate()
  const { currentUser } = useAppStore()

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [expandedWorld, setExpandedWorld] = useState<ActiveWorld>('retail')
  const [ticketBase, setTicketBase] = useState(1250)
  const [agentMode, setAgentMode] = useState<'reisbloc' | 'generic'>('reisbloc')
  const [promptIdx, setPromptIdx] = useState(0)
  const [kintsugiMode, setKintsugiMode] = useState<'repair' | 'throwaway'>('repair')
  const [narrativeProgress, setNarrativeProgress] = useState(0)
  const narrativeRef = useRef<HTMLElement | null>(null)

  const [showContactModal, setShowContactModal] = useState(false)
  const [showVideoModal, setShowVideoModal] = useState(false)
  const [videoError, setVideoError] = useState(false)
  const [contactSubmitted, setContactSubmitted] = useState(false)
  const [submittedWaUrl, setSubmittedWaUrl] = useState('')
  const [phoneError, setPhoneError] = useState('')
  const [formData, setFormData] = useState({
    businessName: '',
    contactName: '',
    phone: '',
    needs: 'Comercio / POS a la Medida',
    notes: '',
  })

  useEffect(() => {
    if (currentUser) {
      navigate('/admin')
    }
  }, [currentUser, navigate])

  useEffect(() => {
    const updateScroll = () => {
      const el = narrativeRef.current
      if (!el) return
      const rect = el.getBoundingClientRect()
      const vh = window.innerHeight || 800
      const total = Math.max(1, rect.height - vh * 0.45)
      const scrolled = Math.min(total, Math.max(0, vh * 0.65 - rect.top))
      setNarrativeProgress(Math.round((scrolled / total) * 100))
    }
    updateScroll()
    window.addEventListener('scroll', updateScroll, { passive: true })
    return () => window.removeEventListener('scroll', updateScroll)
  }, [])

  const closeModals = useCallback(() => {
    setShowContactModal(false)
    setShowVideoModal(false)
  }, [])

  useEffect(() => {
    if (!showContactModal && !showVideoModal) return
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeModals()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [showContactModal, showVideoModal, closeModals])

  const waLink = (text: string) =>
    `https://wa.me/5214451457252?text=${encodeURIComponent(text)}`

  const openQuoteModal = (defaultNeed?: string) => {
    setMobileMenuOpen(false)
    setContactSubmitted(false)
    setPhoneError('')
    if (defaultNeed) {
      setFormData(prev => ({ ...prev, needs: defaultNeed }))
    }
    setShowContactModal(true)
  }

  const openVideoModal = () => {
    setMobileMenuOpen(false)
    setVideoError(false)
    setShowVideoModal(true)
  }

  const handleContactSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    const digitsOnly = formData.phone.replace(/\D/g, '')
    if (digitsOnly.length < 10) {
      setPhoneError('Ingresa un número de WhatsApp válido de al menos 10 dígitos.')
      return
    }
    setPhoneError('')

    const text =
      `Hola equipo Reisbloc, me interesa platicar sobre un proyecto:\n\n` +
      `• Proyecto / Negocio: ${formData.businessName}\n` +
      `• Contacto: ${formData.contactName}\n` +
      `• WhatsApp: ${formData.phone}\n` +
      `• Área: ${formData.needs}\n` +
      (formData.notes ? `• Detalles: ${formData.notes}\n` : '') +
      `\nQuedo atento para revisar cómo podemos trabajarlo.`

    const url = waLink(text)
    setSubmittedWaUrl(url)
    setContactSubmitted(true)
    window.open(url, '_blank', 'noopener,noreferrer')
  }

  const clipFee = Math.round(ticketBase * 0.0308 * 100) / 100
  const clipTotal = ticketBase + clipFee

  return (
    <div className="min-h-screen bg-[#FFF7E2] text-[#1C2B39] font-['Bricolage_Grotesque','Outfit',sans-serif] selection:bg-[#E67E51] selection:text-white">
      <style>{`
        @keyframes reisblocMarquee {
          0% { transform: translateX(0%); }
          100% { transform: translateX(-50%); }
        }
        .reisbloc-marquee-track {
          display: flex;
          width: max-content;
          animation: reisblocMarquee 28s linear infinite;
        }
        .reisbloc-marquee-track:hover {
          animation-play-state: paused;
        }
        @media (prefers-reduced-motion: reduce) {
          .reisbloc-marquee-track {
            animation: none;
          }
        }
      `}</style>

      {/* =================================================================== */}
      {/* ARCHITECTURAL TOP BAR (Generous ~125% desktop presence, <= 5 links) */}
      {/* =================================================================== */}
      <header className="sticky top-0 z-40 bg-[#FFF7E2] border-b-2 border-[#1C2B39]">
        <div className="max-w-[1260px] mx-auto flex items-stretch justify-between h-20 sm:h-24 border-x-0 xl:border-x-2 border-[#1C2B39]">
          <Link
            to="/"
            className="flex items-center gap-3.5 px-5 sm:px-7 border-r-2 border-[#1C2B39] hover:bg-[#1C2B39] hover:text-[#FFF7E2] transition-colors group"
          >
            <img
              src="/icon.svg"
              alt="Reisbloc"
              className="w-10 h-10 sm:w-11 sm:h-11 object-cover border-2 border-[#1C2B39] group-hover:border-[#FFF7E2]"
            />
            <span className="font-extrabold text-2xl sm:text-[1.75rem] tracking-[-0.04em] uppercase">
              REISBLOC
            </span>
          </Link>

          <nav
            aria-label="Navegación principal"
            className="hidden md:flex items-stretch text-sm lg:text-base font-bold uppercase tracking-wider"
          >
            <a
              href="#filosofia"
              className="flex items-center px-5 lg:px-7 border-l-2 border-[#1C2B39] hover:bg-[#F5EBD0] transition-colors"
            >
              Filosofía
            </a>
            <a
              href="#proyectos"
              className="flex items-center px-5 lg:px-7 border-l-2 border-[#1C2B39] hover:bg-[#F5EBD0] transition-colors"
            >
              4 Frentes
            </a>
            <a
              href="#casos-reales"
              className="flex items-center px-5 lg:px-7 border-l-2 border-[#1C2B39] hover:bg-[#F5EBD0] transition-colors"
            >
              En Operación
            </a>
            <button
              type="button"
              onClick={openVideoModal}
              className="flex items-center gap-2 px-5 lg:px-7 border-l-2 border-[#1C2B39] hover:bg-[#0E9AA7] hover:text-white transition-colors uppercase font-bold"
            >
              <Play size={16} className="fill-current" />
              <span>Demo POS</span>
            </button>
            <Link
              to="/login"
              className="flex items-center gap-2 px-6 lg:px-8 border-l-2 border-[#1C2B39] bg-[#1C2B39] text-[#FFF7E2] hover:bg-[#E67E51] hover:text-white transition-colors"
            >
              <span>Acceso POS</span>
              <ArrowUpRight size={18} />
            </Link>
          </nav>

          <button
            type="button"
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            aria-label={mobileMenuOpen ? 'Cerrar menú' : 'Abrir menú'}
            aria-expanded={mobileMenuOpen}
            className="md:hidden min-w-[68px] flex items-center justify-center border-l-2 border-[#1C2B39] bg-[#FFF7E2] active:bg-[#1C2B39] active:text-[#FFF7E2] transition-colors"
          >
            {mobileMenuOpen ? <X size={26} /> : <Menu size={26} />}
          </button>
        </div>

        {mobileMenuOpen && (
          <div className="md:hidden border-t-2 border-[#1C2B39] bg-[#FFF7E2] divide-y-2 divide-[#1C2B39] uppercase font-bold text-base">
            <a
              href="#filosofia"
              onClick={() => setMobileMenuOpen(false)}
              className="block px-5 py-4 hover:bg-[#F5EBD0]"
            >
              Filosofía Flatland × Kintsugi
            </a>
            <a
              href="#proyectos"
              onClick={() => setMobileMenuOpen(false)}
              className="block px-5 py-4 hover:bg-[#F5EBD0]"
            >
              Los 4 Frentes Reisbloc
            </a>
            <a
              href="#casos-reales"
              onClick={() => setMobileMenuOpen(false)}
              className="block px-5 py-4 hover:bg-[#F5EBD0]"
            >
              Proyectos en Operación
            </a>
            <button
              type="button"
              onClick={openVideoModal}
              className="w-full text-left px-5 py-4 hover:bg-[#F5EBD0] flex items-center gap-2 uppercase font-bold"
            >
              <Play size={16} className="fill-current text-[#E67E51]" />
              <span>Ver Demo POS</span>
            </button>
            <div className="grid grid-cols-2 divide-x-2 divide-[#1C2B39]">
              <button
                type="button"
                onClick={() => openQuoteModal()}
                className="py-4 px-4 bg-[#E67E51] text-white font-extrabold uppercase text-center"
              >
                Platicar
              </button>
              <Link
                to="/login"
                onClick={() => setMobileMenuOpen(false)}
                className="py-4 px-4 bg-[#1C2B39] text-[#FFF7E2] font-extrabold uppercase text-center"
              >
                Acceso POS
              </Link>
            </div>
          </div>
        )}
      </header>

      <main>
        {/* ================================================================= */}
        {/* ACT I: BRUTALIST TYPOGRAPHIC POSTER + 4D INTERACTIVE TESSERACT    */}
        {/* ================================================================= */}
        <section className="max-w-[1260px] mx-auto border-b-2 border-x-0 xl:border-x-2 border-[#1C2B39] grid grid-cols-1 lg:grid-cols-12">
          <div className="lg:col-span-7 p-7 sm:p-11 lg:p-14 border-b-2 lg:border-b-0 lg:border-r-2 border-[#1C2B39] flex flex-col justify-between gap-10">
            <div className="space-y-7">
              <h1 className="text-[clamp(3.1rem,7.2vw,6.4rem)] font-extrabold uppercase leading-[0.91] tracking-[-0.04em] text-[#1C2B39]">
                NO HACEMOS SOFTWARE DE MOLDE.
              </h1>

              <p className="text-xl sm:text-2xl text-[#273B4E] font-medium leading-[1.42] max-w-[46ch]">
                Nos integramos a la medida humana de tu comercio, de tus canales de ventas con agentes inteligentes, de estudiantes que aprenden donde estén y de un taller donde el hardware vuelve a servir mejor.
              </p>
            </div>

            <div className="space-y-7">
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-4">
                <button
                  type="button"
                  onClick={() => openQuoteModal()}
                  className="px-8 py-5 bg-[#E67E51] text-white border-2 border-[#1C2B39] font-extrabold uppercase tracking-wide text-base sm:text-lg shadow-[5px_5px_0px_#1C2B39] hover:translate-x-[2px] hover:translate-y-[2px] hover:shadow-[3px_3px_0px_#1C2B39] active:translate-x-[5px] active:translate-y-[5px] active:shadow-none transition-all inline-flex items-center justify-center gap-2.5"
                >
                  <span>Platicar tu proyecto</span>
                  <ArrowUpRight size={22} />
                </button>

                <a
                  href="#proyectos"
                  className="px-8 py-5 bg-[#FFF7E2] text-[#1C2B39] border-2 border-[#1C2B39] font-extrabold uppercase tracking-wide text-base sm:text-lg shadow-[5px_5px_0px_#1C2B39] hover:bg-[#0E9AA7] hover:text-white hover:translate-x-[2px] hover:translate-y-[2px] hover:shadow-[3px_3px_0px_#1C2B39] active:translate-x-[5px] active:translate-y-[5px] active:shadow-none transition-all inline-flex items-center justify-center gap-2.5"
                >
                  <span>Explorar los 4 frentes</span>
                  <ArrowRight size={20} />
                </a>
              </div>

              <div className="pt-6 border-t-2 border-[#1C2B39] grid grid-cols-2 sm:grid-cols-4 gap-4 font-['JetBrains_Mono',monospace] text-xs sm:text-sm font-bold uppercase">
                <div>
                  <span className="block text-[#0E9AA7]">COMERCIO</span>
                  <span>POS · DATOS BLINDADOS</span>
                </div>
                <div>
                  <span className="block text-[#E67E51]">AGENTES IA</span>
                  <span>VENTAS · MEMORIA</span>
                </div>
                <div>
                  <span className="block text-[#0E9AA7]">EDUCACIÓN</span>
                  <span>MOODLE · IA MÓVIL</span>
                </div>
                <div>
                  <span className="block text-[#E67E51]">KINTSUGI</span>
                  <span>TALLER &amp; HARDWARE</span>
                </div>
              </div>
            </div>
          </div>

          {/* Right Column: Live Interactive 4D Hypercube Stage */}
          <div className="lg:col-span-5">
            <TesseractStage />
          </div>
        </section>

        {/* ================================================================= */}
        {/* KINETIC MANIFESTO TICKER                                          */}
        {/* ================================================================= */}
        <div
          aria-hidden="true"
          className="overflow-hidden bg-[#1C2B39] text-[#FFF7E2] border-b-2 border-[#1C2B39] py-4"
        >
          <div className="reisbloc-marquee-track font-['JetBrains_Mono',monospace] text-sm sm:text-base font-bold uppercase tracking-widest">
            {[0, 1].map(loop => (
              <div key={loop} className="flex items-center gap-8 pr-8">
                <span>CIBERSEGURIDAD Y CUIDADO ESTRICTO DE TUS DATOS</span>
                <span className="inline-block w-3 h-3 bg-[#E67E51]" />
                <span>AGENTES CON PERSISTENCIA N8N + SUPABASE + META API</span>
                <span className="inline-block w-3 h-3 bg-[#0E9AA7]" />
                <span>FLATLAND: DISTINTAS PERSPECTIVAS CREAN UN ECOSISTEMA MÁS VASTO</span>
                <span className="inline-block w-3 h-3 bg-[#E67E51]" />
                <span>EDITORIAL ASERTIVA + MOODLE + ESTUDIO ASISTIDO DONDE ESTÉS</span>
                <span className="inline-block w-3 h-3 bg-[#0E9AA7]" />
              </div>
            ))}
          </div>
        </div>

        {/* ================================================================= */}
        {/* ACT II: SCROLL-DRIVEN NARRATIVE (FLATLAND × KINTSUGI × COMUNIDAD) */}
        {/* ================================================================= */}
        <section
          id="filosofia"
          ref={narrativeRef}
          className="scroll-mt-24 max-w-[1260px] mx-auto border-b-2 border-x-0 xl:border-x-2 border-[#1C2B39] grid grid-cols-1 lg:grid-cols-12"
        >
          {/* Sticky Left Monumental Poster */}
          <div className="lg:col-span-5 p-7 sm:p-11 lg:p-14 border-b-2 lg:border-b-0 lg:border-r-2 border-[#1C2B39] lg:sticky lg:top-24 lg:self-start space-y-6 bg-[#FFF7E2]">
            <h2 className="text-[clamp(2.5rem,5.1vw,4.6rem)] font-extrabold uppercase leading-[0.93] tracking-[-0.035em] text-[#1C2B39]">
              PERSPECTIVAS QUE EXPANDEN EL PLANO.
            </h2>
            <p className="text-lg sm:text-xl text-[#334657] leading-relaxed">
              Reisbloc significa construir por bloques en comunidad. Cada persona mira desde un ángulo distinto, y juntar esas miradas genera un ecosistema mucho más vasto.
            </p>

            {/* Live Scroll Narrative Meter */}
            <div className="pt-4 space-y-2.5">
              <div className="flex justify-between font-['JetBrains_Mono',monospace] text-xs sm:text-sm font-bold uppercase">
                <span>LECTURA DE MANIFIESTO</span>
                <span className="tabular-nums">{narrativeProgress}%</span>
              </div>
              <div className="w-full h-4 border-2 border-[#1C2B39] bg-[#F5EBD0]">
                <div
                  className="h-full bg-[#0E9AA7] transition-all duration-150"
                  style={{ width: `${narrativeProgress}%` }}
                />
              </div>
            </div>
          </div>

          {/* Right Scrolling Chapters */}
          <div className="lg:col-span-7 divide-y-2 divide-[#1C2B39]">
            <article className="p-7 sm:p-11 lg:p-14 space-y-4 hover:bg-[#F5EBD0] transition-colors">
              <h3 className="text-2xl sm:text-3xl lg:text-4xl font-extrabold uppercase tracking-[-0.02em] text-[#1C2B39]">
                Flatland y el valor de mirar distinto
              </h3>
              <p className="text-lg sm:text-xl text-[#273B4E] leading-relaxed max-w-[56ch]">
                En <em>Flatland</em>, quien vive en un plano no alcanza a ver el volumen de un cubo; pero que no lo vea no significa que no exista. Además, cada quien observa la realidad desde una perspectiva diferente: cuando sumamos esas perspectivas en lugar de imponer una sola visión, descubrimos soluciones que solos nunca habríamos visto.
              </p>
            </article>

            <article className="p-7 sm:p-11 lg:p-14 space-y-4 hover:bg-[#F5EBD0] transition-colors">
              <h3 className="text-2xl sm:text-3xl lg:text-4xl font-extrabold uppercase tracking-[-0.02em] text-[#1C2B39]">
                Reparar con oro (Espíritu Kintsugi)
              </h3>
              <p className="text-lg sm:text-xl text-[#273B4E] leading-relaxed max-w-[56ch]">
                En Japón reparan lo que se rompe con oro para que quede todavía mejor. En nuestro taller aplicamos esa misma filosofía: nada se desperdicia. Rescatar, reparar y devolverle utilidad a las cosas da una satisfacción y un valor real que comprar algo desechable jamás iguala.
              </p>
            </article>

            <article className="p-7 sm:p-11 lg:p-14 space-y-4 hover:bg-[#F5EBD0] transition-colors">
              <h3 className="text-2xl sm:text-3xl lg:text-4xl font-extrabold uppercase tracking-[-0.02em] text-[#1C2B39]">
                Cuidado de tus datos y honestidad de calle
              </h3>
              <p className="text-lg sm:text-xl text-[#273B4E] leading-relaxed max-w-[56ch]">
                Nos adaptamos a tu presupuesto real —cuidando tus recursos y blindando la seguridad y privacidad de los datos de tu negocio—. Y si un reto escapa a lo que dominamos hoy, no inventamos: investigamos o sumamos al especialista correcto.
              </p>
            </article>
          </div>
        </section>

        {/* ================================================================= */}
        {/* ACT III: MONUMENTAL INTERACTIVE INDEX OF THE 4 WORLDS (NO CARDS!) */}
        {/* ================================================================= */}
        <section id="proyectos" className="scroll-mt-24 max-w-[1260px] mx-auto border-b-2 border-x-0 xl:border-x-2 border-[#1C2B39]">
          <div className="p-7 sm:p-11 lg:px-14 lg:py-12 border-b-2 border-[#1C2B39] bg-[#1C2B39] text-[#FFF7E2] flex flex-col md:flex-row md:items-end justify-between gap-4">
            <h2 className="text-[clamp(2.4rem,5.2vw,4.7rem)] font-extrabold uppercase leading-[0.93] tracking-[-0.035em]">
              CUATRO FRENTES. UN MISMO OFICIO.
            </h2>
            <p className="font-['JetBrains_Mono',monospace] text-xs sm:text-sm uppercase tracking-wider text-[#5EEAD4]">
              [TOCA CADA BLOQUE PARA PROBARLO EN VIVO]
            </p>
          </div>

          {/* SLAB 1: COMERCIO & POS (CON CIBERSEGURIDAD, SIN MENCIONAR TEMAS TRIBUTARIOS) */}
          <div className="border-b-2 border-[#1C2B39]">
            <button
              type="button"
              onClick={() => setExpandedWorld('retail')}
              aria-expanded={expandedWorld === 'retail'}
              className={`w-full text-left px-7 sm:px-11 lg:px-14 py-8 sm:py-10 flex flex-wrap items-center justify-between gap-4 transition-colors ${
                expandedWorld === 'retail'
                  ? 'bg-[#0E9AA7] text-white'
                  : 'bg-[#FFF7E2] text-[#1C2B39] hover:bg-[#1C2B39] hover:text-[#FFF7E2]'
              }`}
            >
              <div className="space-y-1.5">
                <span className="block font-['JetBrains_Mono',monospace] text-xs sm:text-sm font-bold uppercase tracking-widest opacity-90">
                  EN PRODUCCIÓN // RETAIL · MAYOREO · COCINA KDS · CIBERSEGURIDAD
                </span>
                <span className="block text-3xl sm:text-5xl lg:text-6xl font-extrabold uppercase tracking-[-0.035em] leading-none">
                  COMERCIO A TU MEDIDA
                </span>
              </div>
              <span className="w-14 h-14 border-2 border-current flex items-center justify-center flex-shrink-0">
                {expandedWorld === 'retail' ? <Minus size={26} /> : <Plus size={26} />}
              </span>
            </button>

            {expandedWorld === 'retail' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 border-t-2 border-[#1C2B39] bg-[#FFFDF7]">
                <div className="lg:col-span-6 p-7 sm:p-11 lg:p-14 border-b-2 lg:border-b-0 lg:border-r-2 border-[#1C2B39] space-y-6">
                  <p className="text-xl text-[#1C2B39] font-medium leading-relaxed">
                    Punto de venta que sigue cobrando aunque falle el internet, inventario multi-sucursal en vivo, catálogos mayoristas por paquete y monitor de cocina KDS. Todo con aislamiento estricto y ciberseguridad para proteger tus costos, ventas y datos privados.
                  </p>
                  <div className="flex flex-wrap gap-3.5">
                    <button
                      type="button"
                      onClick={openVideoModal}
                      className="px-6 py-3.5 bg-[#1C2B39] text-[#FFF7E2] border-2 border-[#1C2B39] font-bold uppercase text-sm tracking-wider shadow-[4px_4px_0px_#0E9AA7] hover:translate-x-[2px] hover:translate-y-[2px] hover:shadow-none transition-all inline-flex items-center gap-2"
                    >
                      <Play size={15} className="fill-current text-[#E67E51]" />
                      <span>Ver demo con Clip Total 3</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openQuoteModal('Comercio / POS a la Medida')}
                      className="px-6 py-3.5 bg-[#FFF7E2] text-[#1C2B39] border-2 border-[#1C2B39] font-bold uppercase text-sm tracking-wider shadow-[4px_4px_0px_#1C2B39] hover:bg-[#E67E51] hover:text-white transition-all inline-flex items-center gap-2"
                    >
                      <span>Cotizar mi comercio</span>
                      <ArrowUpRight size={17} />
                    </button>
                  </div>
                </div>

                {/* Interactive MXN Clip Calculator */}
                <div className="lg:col-span-6 p-7 sm:p-11 lg:p-14 bg-[#F5EBD0] space-y-5">
                  <div className="flex items-center justify-between font-['JetBrains_Mono',monospace] text-xs sm:text-sm font-bold uppercase">
                    <span>SIMULADOR: COBRO TERMINAL SIN DIGITAR</span>
                    <span className="bg-[#1C2B39] text-[#5EEAD4] px-2.5 py-1">DATOS CIFRADOS</span>
                  </div>

                  <div className="space-y-2.5">
                    <label
                      htmlFor="ticket-slider"
                      className="flex justify-between text-base font-bold uppercase"
                    >
                      <span>Monto de venta en mostrador</span>
                      <span className="font-['JetBrains_Mono',monospace] tabular-nums">
                        ${ticketBase.toLocaleString('es-MX')}.00 MXN
                      </span>
                    </label>
                    <input
                      id="ticket-slider"
                      type="range"
                      min={250}
                      max={5000}
                      step={50}
                      value={ticketBase}
                      onChange={e => setTicketBase(Number(e.target.value))}
                      className="w-full accent-[#1C2B39] cursor-pointer h-2"
                    />
                  </div>

                  <div className="border-2 border-[#1C2B39] bg-[#FFF7E2] p-5 font-['JetBrains_Mono',monospace] text-sm sm:text-base space-y-2.5">
                    <div className="flex justify-between">
                      <span>SUBTOTAL MOSTRADOR:</span>
                      <span className="tabular-nums">${ticketBase.toFixed(2)}</span>
                    </div>
                    <div className="flex justify-between text-[#C2552B]">
                      <span>COMISIÓN TERMINAL INTEGRADA:</span>
                      <span className="tabular-nums">+${clipFee.toFixed(2)}</span>
                    </div>
                    <div className="pt-3 border-t-2 border-[#1C2B39] flex justify-between font-bold text-lg text-[#1C2B39]">
                      <span>ENVIADO A TERMINAL:</span>
                      <span className="tabular-nums">${clipTotal.toFixed(2)} MXN</span>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* SLAB 2: AGENTES DE IA, STRAIGHT LINE SALES & PERSISTENCIA (N8N + SUPABASE + META) */}
          <div className="border-b-2 border-[#1C2B39]">
            <button
              type="button"
              onClick={() => setExpandedWorld('agents')}
              aria-expanded={expandedWorld === 'agents'}
              className={`w-full text-left px-7 sm:px-11 lg:px-14 py-8 sm:py-10 flex flex-wrap items-center justify-between gap-4 transition-colors ${
                expandedWorld === 'agents'
                  ? 'bg-[#1C2B39] text-[#FFF7E2]'
                  : 'bg-[#FFF7E2] text-[#1C2B39] hover:bg-[#1C2B39] hover:text-[#FFF7E2]'
              }`}
            >
              <div className="space-y-1.5">
                <span className="block font-['JetBrains_Mono',monospace] text-xs sm:text-sm font-bold uppercase tracking-widest opacity-90">
                  EN OPERACIÓN // META WHATSAPP API · N8N · SUPABASE · STRAIGHT LINE
                </span>
                <span className="block text-3xl sm:text-5xl lg:text-6xl font-extrabold uppercase tracking-[-0.035em] leading-none">
                  AGENTES DE VENTAS &amp; MEMORIA
                </span>
              </div>
              <span className="w-14 h-14 border-2 border-current flex items-center justify-center flex-shrink-0">
                {expandedWorld === 'agents' ? <Minus size={26} /> : <Plus size={26} />}
              </span>
            </button>

            {expandedWorld === 'agents' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 border-t-2 border-[#1C2B39] bg-[#FFFDF7]">
                <div className="lg:col-span-6 p-7 sm:p-11 lg:p-14 border-b-2 lg:border-b-0 lg:border-r-2 border-[#1C2B39] space-y-6">
                  <p className="text-xl text-[#1C2B39] font-medium leading-relaxed">
                    Agentes que contestan, hacen <em>discovery</em>, segmentan prospectos y dan seguimiento con <em>soft skills</em> y técnicas de venta basadas en el <strong>Straight Line System</strong>. Conectados con <strong>n8n</strong> y <strong>Supabase Edge Functions</strong> sobre WhatsApp (API oficial de Meta) o cualquier mensajería para recordar el historial completo: tu cliente jamás vuelve a contar su historia desde cero.
                  </p>
                  <button
                    type="button"
                    onClick={() => openQuoteModal('Agentes de Ventas / WhatsApp Meta API + Memoria')}
                    className="px-6 py-3.5 bg-[#E67E51] text-white border-2 border-[#1C2B39] font-bold uppercase text-sm tracking-wider shadow-[4px_4px_0px_#1C2B39] hover:translate-x-[2px] hover:translate-y-[2px] hover:shadow-none transition-all inline-flex items-center gap-2"
                  >
                    <span>Implementar agente en mi mensajería</span>
                    <ArrowUpRight size={17} />
                  </button>
                </div>

                {/* Interactive Persistent Agent vs Generic Bot */}
                <div className="lg:col-span-6 p-7 sm:p-11 lg:p-14 bg-[#F5EBD0] space-y-4">
                  <div className="grid grid-cols-2 border-2 border-[#1C2B39] font-['JetBrains_Mono',monospace] text-xs sm:text-sm font-bold uppercase">
                    <button
                      type="button"
                      onClick={() => setAgentMode('generic')}
                      className={`py-3 px-3 ${
                        agentMode === 'generic'
                          ? 'bg-[#1C2B39] text-[#FFF7E2]'
                          : 'bg-[#FFF7E2] text-[#1C2B39]'
                      }`}
                    >
                      BOT SIN MEMORIA
                    </button>
                    <button
                      type="button"
                      onClick={() => setAgentMode('reisbloc')}
                      className={`py-3 px-3 border-l-2 border-[#1C2B39] ${
                        agentMode === 'reisbloc'
                          ? 'bg-[#0E9AA7] text-white'
                          : 'bg-[#FFF7E2] text-[#1C2B39]'
                      }`}
                    >
                      AGENTE REISBLOC
                    </button>
                  </div>

                  <div className="border-2 border-[#1C2B39] bg-[#FFF7E2] divide-y-2 divide-[#1C2B39]">
                    <div className="p-4 space-y-1">
                      <span className="block font-['JetBrains_Mono',monospace] text-xs font-bold uppercase text-[#4A5B6B]">
                        CLIENTE REGRESA 4 DÍAS DESPUÉS POR WHATSAPP:
                      </span>
                      <p className="text-base sm:text-lg font-bold text-[#1C2B39]">
                        &ldquo;Hola, ya platiqué con mi socio sobre lo que vimos la semana pasada.&rdquo;
                      </p>
                    </div>
                    <div className="p-4 space-y-1.5 bg-white">
                      {agentMode === 'reisbloc' ? (
                        <>
                          <span className="block font-['JetBrains_Mono',monospace] text-xs font-bold uppercase text-[#0E9AA7]">
                            MEMORIA SUPABASE + N8N + DISCOVERY STRAIGHT LINE:
                          </span>
                          <p className="text-base sm:text-lg font-medium text-[#1C2B39]">
                            &ldquo;¡Qué gusto leerte, Carlos! Teníamos anotadas tus 2 sucursales y la urgencia de controlar traspasos. ¿Qué fue lo que más le hizo sentido a tu socio para arrancar esta semana?&rdquo;
                          </p>
                        </>
                      ) : (
                        <>
                          <span className="block font-['JetBrains_Mono',monospace] text-xs font-bold uppercase text-[#C8323E]">
                            RESPUESTA ROBÓTICA QUE ENFRÍA LA VENTA:
                          </span>
                          <p className="text-base sm:text-lg font-medium text-[#1C2B39]">
                            &ldquo;Hola. Presiona 1 para ventas, 2 para soporte, y vuelve a escribir tu nombre, giro y qué necesitas.&rdquo;
                          </p>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* SLAB 3: EDUCACIÓN, MOODLE & IA COMPAÑERA EN CUALQUIER LUGAR */}
          <div className="border-b-2 border-[#1C2B39]">
            <button
              type="button"
              onClick={() => setExpandedWorld('education')}
              aria-expanded={expandedWorld === 'education'}
              className={`w-full text-left px-7 sm:px-11 lg:px-14 py-8 sm:py-10 flex flex-wrap items-center justify-between gap-4 transition-colors ${
                expandedWorld === 'education'
                  ? 'bg-[#0E9AA7] text-white'
                  : 'bg-[#FFF7E2] text-[#1C2B39] hover:bg-[#1C2B39] hover:text-[#FFF7E2]'
              }`}
            >
              <div className="space-y-1.5">
                <span className="block font-['JetBrains_Mono',monospace] text-xs sm:text-sm font-bold uppercase tracking-widest opacity-90">
                  EDITORIAL ASERTIVA // ESCUELA · TRANSPORTE · CASA · MOODLE
                </span>
                <span className="block text-3xl sm:text-5xl lg:text-6xl font-extrabold uppercase tracking-[-0.035em] leading-none">
                  EDUCACIÓN &amp; ESTUDIO ASISTIDO
                </span>
              </div>
              <span className="w-14 h-14 border-2 border-current flex items-center justify-center flex-shrink-0">
                {expandedWorld === 'education' ? <Minus size={26} /> : <Plus size={26} />}
              </span>
            </button>

            {expandedWorld === 'education' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 border-t-2 border-[#1C2B39] bg-[#FFFDF7]">
                <div className="lg:col-span-6 p-7 sm:p-11 lg:p-14 border-b-2 lg:border-b-0 lg:border-r-2 border-[#1C2B39] space-y-6">
                  <p className="text-xl text-[#1C2B39] font-medium leading-relaxed">
                    Digitalizamos libros de inglés de preparatoria fieles al impreso e integrados con <strong>Moodle</strong>, sumando un agente de estudio asistido que acompaña al alumno <strong>donde sea</strong>: en el salón del colegio, en el transporte o practicando en casa.
                  </p>
                  <div className="flex flex-wrap gap-3.5">
                    <a
                      href="https://asertivaeducation.com"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-6 py-3.5 bg-[#1C2B39] text-[#FFF7E2] border-2 border-[#1C2B39] font-bold uppercase text-sm tracking-wider shadow-[4px_4px_0px_#0E9AA7] hover:translate-x-[2px] hover:translate-y-[2px] hover:shadow-none transition-all inline-flex items-center gap-2"
                    >
                      <span>Ver Editorial Asertiva</span>
                      <ArrowUpRight size={17} />
                    </a>
                    <button
                      type="button"
                      onClick={() => openQuoteModal('Educación / Digitalización / Moodle')}
                      className="px-6 py-3.5 bg-[#FFF7E2] text-[#1C2B39] border-2 border-[#1C2B39] font-bold uppercase text-sm tracking-wider shadow-[4px_4px_0px_#1C2B39] hover:bg-[#E67E51] hover:text-white transition-all inline-flex items-center gap-2"
                    >
                      <span>Platicar proyecto educativo</span>
                      <ArrowUpRight size={17} />
                    </button>
                  </div>
                </div>

                {/* Interactive English Practice Companion Demo */}
                <div className="lg:col-span-6 p-7 sm:p-11 lg:p-14 bg-[#F5EBD0] space-y-4">
                  <div className="flex items-center justify-between gap-2 font-['JetBrains_Mono',monospace] text-xs sm:text-sm font-bold uppercase">
                    <span>{ENGLISH_PROMPTS[promptIdx].context}</span>
                    <button
                      type="button"
                      onClick={() => setPromptIdx((promptIdx + 1) % ENGLISH_PROMPTS.length)}
                      className="px-3 py-1.5 bg-[#1C2B39] text-[#FFF7E2] hover:bg-[#E67E51] transition-colors"
                    >
                      CAMBIAR ESCENA ↻
                    </button>
                  </div>

                  <div className="border-2 border-[#1C2B39] bg-[#FFF7E2] divide-y-2 divide-[#1C2B39]">
                    <div className="p-4 sm:p-5 space-y-1">
                      <span className="block font-['JetBrains_Mono',monospace] text-xs font-bold uppercase text-[#4A5B6B]">
                        ESTUDIANTE:
                      </span>
                      <p className="text-base sm:text-lg font-bold text-[#1C2B39]">
                        {ENGLISH_PROMPTS[promptIdx].student}
                      </p>
                    </div>
                    <div className="p-4 sm:p-5 space-y-1 bg-white">
                      <span className="block font-['JetBrains_Mono',monospace] text-xs font-bold uppercase text-[#0E9AA7]">
                        AGENTE DE ESTUDIO ASISTIDO (MOODLE + IA):
                      </span>
                      <p className="text-base sm:text-lg font-medium text-[#1C2B39]">
                        {ENGLISH_PROMPTS[promptIdx].coach}
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* SLAB 4: TALLER & RECICLAJE ELECTRÓNICO (KINTSUGI) */}
          <div>
            <button
              type="button"
              onClick={() => setExpandedWorld('kintsugi')}
              aria-expanded={expandedWorld === 'kintsugi'}
              className={`w-full text-left px-7 sm:px-11 lg:px-14 py-8 sm:py-10 flex flex-wrap items-center justify-between gap-4 transition-colors ${
                expandedWorld === 'kintsugi'
                  ? 'bg-[#E67E51] text-white'
                  : 'bg-[#FFF7E2] text-[#1C2B39] hover:bg-[#1C2B39] hover:text-[#FFF7E2]'
              }`}
            >
              <div className="space-y-1.5">
                <span className="block font-['JetBrains_Mono',monospace] text-xs sm:text-sm font-bold uppercase tracking-widest opacity-90">
                  EN DESARROLLO // REPARACIÓN · SEGUNDA VIDA · CERO DESPERDICIO
                </span>
                <span className="block text-3xl sm:text-5xl lg:text-6xl font-extrabold uppercase tracking-[-0.035em] leading-none">
                  TALLER &amp; RECICLAJE KINTSUGI
                </span>
              </div>
              <span className="w-14 h-14 border-2 border-current flex items-center justify-center flex-shrink-0">
                {expandedWorld === 'kintsugi' ? <Minus size={26} /> : <Plus size={26} />}
              </span>
            </button>

            {expandedWorld === 'kintsugi' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 border-t-2 border-[#1C2B39] bg-[#FFFDF7]">
                <div className="lg:col-span-6 p-7 sm:p-11 lg:p-14 border-b-2 lg:border-b-0 lg:border-r-2 border-[#1C2B39] space-y-6">
                  <p className="text-xl text-[#1C2B39] font-medium leading-relaxed">
                    Estamos desarrollando nuestro centro de reciclaje y aprovechamiento electrónico. En lugar de tirar al primer fallo, diagnosticamos, rescatamos componentes y devolvemos equipos listos para trabajar mejor.
                  </p>
                  <button
                    type="button"
                    onClick={() => openQuoteModal('Taller / Reciclaje Electrónico / Hardware')}
                    className="px-6 py-3.5 bg-[#1C2B39] text-[#FFF7E2] border-2 border-[#1C2B39] font-bold uppercase text-sm tracking-wider shadow-[4px_4px_0px_#E67E51] hover:translate-x-[2px] hover:translate-y-[2px] hover:shadow-none transition-all inline-flex items-center gap-2"
                  >
                    <span>Sumar o colaborar en el proyecto</span>
                    <ArrowUpRight size={17} />
                  </button>
                </div>

                {/* Interactive Kintsugi vs Throwaway Toggle */}
                <div className="lg:col-span-6 p-7 sm:p-11 lg:p-14 bg-[#F5EBD0] space-y-4">
                  <div className="grid grid-cols-2 border-2 border-[#1C2B39] font-['JetBrains_Mono',monospace] text-xs sm:text-sm font-bold uppercase">
                    <button
                      type="button"
                      onClick={() => setKintsugiMode('throwaway')}
                      className={`py-3 px-3 ${
                        kintsugiMode === 'throwaway'
                          ? 'bg-[#1C2B39] text-[#FFF7E2]'
                          : 'bg-[#FFF7E2] text-[#1C2B39]'
                      }`}
                    >
                      MODELO DESECHABLE
                    </button>
                    <button
                      type="button"
                      onClick={() => setKintsugiMode('repair')}
                      className={`py-3 px-3 border-l-2 border-[#1C2B39] ${
                        kintsugiMode === 'repair'
                          ? 'bg-[#E67E51] text-white'
                          : 'bg-[#FFF7E2] text-[#1C2B39]'
                      }`}
                    >
                      OFICIO KINTSUGI
                    </button>
                  </div>

                  <div className="border-2 border-[#1C2B39] bg-[#FFF7E2] p-5 space-y-2">
                    {kintsugiMode === 'repair' ? (
                      <>
                        <p className="font-extrabold uppercase text-lg text-[#1C2B39]">
                          Diagnóstico + Rescate + Segunda Vida
                        </p>
                        <p className="text-base text-[#273B4E] leading-relaxed">
                          Se aprovecha cada pieza útil, se optimiza el equipo para mostrador o aula y se frena la basura electrónica. Lo que tú contribuiste a reparar vale mil veces más.
                        </p>
                      </>
                    ) : (
                      <>
                        <p className="font-extrabold uppercase text-lg text-[#C8323E]">
                          Tirar sin revisar = Fuga de recursos
                        </p>
                        <p className="text-base text-[#273B4E] leading-relaxed">
                          Equipos con gran parte de su vida útil terminan desechados por falta de oficio técnico, obligando a gastar de nuevo sin necesidad.
                        </p>
                      </>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        </section>

        {/* ================================================================= */}
        {/* ACT IV: WORKSHOP LEDGER — REAL DEPLOYMENTS IN OPERATION           */}
        {/* ================================================================= */}
        <section id="casos-reales" className="scroll-mt-24 max-w-[1260px] mx-auto border-b-2 border-x-0 xl:border-x-2 border-[#1C2B39]">
          <div className="p-7 sm:p-11 lg:px-14 lg:py-12 border-b-2 border-[#1C2B39] flex flex-col md:flex-row md:items-end justify-between gap-4">
            <h2 className="text-[clamp(2.3rem,4.9vw,4.4rem)] font-extrabold uppercase leading-[0.93] tracking-[-0.035em]">
              MANIFIESTO DE PROYECTOS REALES
            </h2>
            <p className="text-base sm:text-lg font-medium text-[#334657] max-w-md">
              Proyectos vivos que puedes abrir y comprobar ahora mismo.
            </p>
          </div>

          <div className="divide-y-2 divide-[#1C2B39]">
            {/* Row 1: Moda Miel MX */}
            <Link
              to="/modamiel"
              className="grid grid-cols-1 md:grid-cols-12 items-center px-7 sm:px-11 lg:px-14 py-7 sm:py-9 gap-4 bg-[#FFF7E2] hover:bg-[#D4386C] hover:text-white transition-colors group"
            >
              <div className="md:col-span-4">
                <span className="text-2xl sm:text-3xl font-extrabold uppercase tracking-tight block">
                  Moda Miel MX
                </span>
                <span className="font-['JetBrains_Mono',monospace] text-xs sm:text-sm uppercase opacity-80">
                  PASILLO 3 LOCAL 230 · MAYOREO
                </span>
              </div>
              <p className="md:col-span-5 text-base sm:text-lg opacity-90">
                Venta por paquete con descuento exacto de piezas, catálogo público en vivo y pedidos directos a WhatsApp y caja.
              </p>
              <div className="md:col-span-3 flex md:justify-end items-center gap-2 font-['JetBrains_Mono',monospace] text-xs sm:text-sm font-bold uppercase">
                <span className="px-4 py-2 border-2 border-current group-hover:bg-white group-hover:text-[#D4386C] transition-colors">
                  ABRIR /MODAMIEL ↗
                </span>
              </div>
            </Link>

            {/* Row 2: Editorial Asertiva (asertivaeducation.com) */}
            <a
              href="https://asertivaeducation.com"
              target="_blank"
              rel="noopener noreferrer"
              className="grid grid-cols-1 md:grid-cols-12 items-center px-7 sm:px-11 lg:px-14 py-7 sm:py-9 gap-4 bg-[#FFF7E2] hover:bg-[#0E9AA7] hover:text-white transition-colors group"
            >
              <div className="md:col-span-4">
                <span className="text-2xl sm:text-3xl font-extrabold uppercase tracking-tight block">
                  Editorial Asertiva
                </span>
                <span className="font-['JetBrains_Mono',monospace] text-xs sm:text-sm uppercase opacity-80">
                  EDUCACIÓN · LIBROS DIGITALES · MOODLE + IA
                </span>
              </div>
              <p className="md:col-span-5 text-base sm:text-lg opacity-90">
                Libros de inglés de preparatoria digitalizados fielmente para responder en línea, con estudio asistido por IA en el colegio, el transporte o en casa.
              </p>
              <div className="md:col-span-3 flex md:justify-end items-center gap-2 font-['JetBrains_Mono',monospace] text-xs sm:text-sm font-bold uppercase">
                <span className="px-4 py-2 border-2 border-current group-hover:bg-white group-hover:text-[#0E9AA7] transition-colors">
                  ASERTIVAEDUCATION.COM ↗
                </span>
              </div>
            </a>

            {/* Row 3: Combos + Café */}
            <Link
              to="/comboscafe"
              className="grid grid-cols-1 md:grid-cols-12 items-center px-7 sm:px-11 lg:px-14 py-7 sm:py-9 gap-4 bg-[#FFF7E2] hover:bg-[#4A2511] hover:text-[#FFF7E2] transition-colors group"
            >
              <div className="md:col-span-4">
                <span className="text-2xl sm:text-3xl font-extrabold uppercase tracking-tight block">
                  Combos + Café
                </span>
                <span className="font-['JetBrains_Mono',monospace] text-xs sm:text-sm uppercase opacity-80">
                  F&amp;B · DARK KITCHEN · MONITOR KDS
                </span>
              </div>
              <p className="md:col-span-5 text-base sm:text-lg opacity-90">
                Menú digital con auto-pedido, agente inteligente de órdenes y pantalla de cocina en tiempo real.
              </p>
              <div className="md:col-span-3 flex md:justify-end items-center gap-2 font-['JetBrains_Mono',monospace] text-xs sm:text-sm font-bold uppercase">
                <span className="px-4 py-2 border-2 border-current group-hover:bg-[#FFF7E2] group-hover:text-[#4A2511] transition-colors">
                  VER /COMBOSCAFE ↗
                </span>
              </div>
            </Link>

            {/* Row 4: Los Chunches de Cons + Juguetes San Judas */}
            <div className="grid grid-cols-1 md:grid-cols-12 items-center px-7 sm:px-11 lg:px-14 py-7 sm:py-9 gap-4 bg-[#F5EBD0]">
              <div className="md:col-span-4">
                <span className="text-xl sm:text-2xl font-extrabold uppercase tracking-tight block">
                  Los Chunches de Cons · San Judas Tadeo
                </span>
                <span className="font-['JetBrains_Mono',monospace] text-xs sm:text-sm uppercase text-[#4A5B6B]">
                  DOMINIOS AISLADOS &amp; DATOS PROTEGIDOS
                </span>
              </div>
              <p className="md:col-span-5 text-base sm:text-lg text-[#273B4E]">
                Ferretería con terminal bancaria integrada y costos privados resguardados, y juguetería minorista operando bajo arquitectura multi-tenant aislada.
              </p>
              <div className="md:col-span-3 flex md:justify-end">
                <button
                  type="button"
                  onClick={() => openQuoteModal()}
                  className="px-5 py-2.5 bg-[#1C2B39] text-[#FFF7E2] border-2 border-[#1C2B39] font-['JetBrains_Mono',monospace] text-xs sm:text-sm font-bold uppercase hover:bg-[#0E9AA7] transition-colors"
                >
                  SUMAR TU PROYECTO ↗
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* ================================================================= */}
        {/* ACT V: MONUMENTAL BRUTALIST POSTER CLOSE                          */}
        {/* ================================================================= */}
        <section className="max-w-[1260px] mx-auto bg-[#E67E51] text-[#1C2B39] border-b-2 border-x-0 xl:border-x-2 border-[#1C2B39] p-7 sm:p-12 lg:p-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-end">
            <div className="lg:col-span-8 space-y-5">
              <h2 className="text-[clamp(2.8rem,6.6vw,5.8rem)] font-extrabold uppercase leading-[0.91] tracking-[-0.04em] text-[#1C2B39]">
                ¿ARMAMOS EL SIGUIENTE BLOQUE?
              </h2>
              <p className="text-xl sm:text-2xl font-semibold text-[#1C2B39]/90 max-w-[48ch]">
                Sin paquetes forzados ni letra chiquita. Nos cuentas qué quieres vender, automatizar, enseñar o rescatar y te respondemos directo por WhatsApp.
              </p>
            </div>

            <div className="lg:col-span-4 flex flex-col gap-3.5">
              <button
                type="button"
                onClick={() => openQuoteModal()}
                className="w-full px-7 py-5 bg-[#FFF7E2] text-[#1C2B39] border-2 border-[#1C2B39] font-extrabold uppercase text-base sm:text-lg shadow-[6px_6px_0px_#1C2B39] hover:translate-x-[3px] hover:translate-y-[3px] hover:shadow-[3px_3px_0px_#1C2B39] active:translate-x-[6px] active:translate-y-[6px] active:shadow-none transition-all flex items-center justify-between"
              >
                <span>Escribir propuesta</span>
                <ArrowUpRight size={24} />
              </button>

              <a
                href={waLink('Hola equipo Reisbloc, quiero platicar sobre un proyecto')}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full px-7 py-5 bg-[#1C2B39] text-[#FFF7E2] border-2 border-[#1C2B39] font-extrabold uppercase text-base sm:text-lg hover:bg-[#0E9AA7] hover:text-white transition-colors flex items-center justify-between"
              >
                <span>WhatsApp directo</span>
                <ArrowUpRight size={24} />
              </a>
            </div>
          </div>
        </section>
      </main>

      {/* =================================================================== */}
      {/* FOOTER                                                              */}
      {/* =================================================================== */}
      <footer className="bg-[#1C2B39] text-[#FFF7E2]">
        <div className="max-w-[1260px] mx-auto px-7 sm:px-11 lg:px-14 py-10 flex flex-col md:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <img src="/icon.svg" alt="" aria-hidden="true" className="w-8 h-8 border border-white/30" />
            <span className="font-extrabold text-xl uppercase tracking-tight">REISBLOC</span>
          </div>

          <p className="font-['JetBrains_Mono',monospace] text-xs sm:text-sm text-[#FFF7E2]/80 text-center">
            &copy; 2026 REISBLOC // COMERCIO · AGENTES IA · EDUCACIÓN · OFICIO KINTSUGI
          </p>

          <div className="flex items-center gap-6 font-['JetBrains_Mono',monospace] text-xs sm:text-sm font-bold uppercase">
            <Link to="/login" className="text-[#5EEAD4] hover:underline">
              Acceso POS
            </Link>
            <Link to="/terms" className="hover:text-[#E67E51] transition-colors">
              Términos
            </Link>
            <Link to="/privacy" className="hover:text-[#E67E51] transition-colors">
              Privacidad
            </Link>
          </div>
        </div>
      </footer>

      {/* =================================================================== */}
      {/* BRUTALIST QUOTE MODAL (0px corners, 8px ink shadow, full ARIA)      */}
      {/* =================================================================== */}
      {showContactModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="quote-modal-title"
          onClick={closeModals}
          className="fixed inset-0 bg-[#1C2B39]/80 z-50 flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
        >
          <div
            onClick={e => e.stopPropagation()}
            className="bg-[#FFF7E2] border-2 border-[#1C2B39] shadow-[8px_8px_0px_#1C2B39] max-w-xl w-full p-6 sm:p-9 space-y-5 text-[#1C2B39] relative max-h-[92vh] overflow-y-auto my-auto"
          >
            <button
              type="button"
              onClick={closeModals}
              aria-label="Cerrar ventana"
              className="absolute top-3 right-3 min-w-[44px] min-h-[44px] inline-flex items-center justify-center border-2 border-[#1C2B39] bg-[#FFF7E2] hover:bg-[#1C2B39] hover:text-[#FFF7E2] transition-colors"
            >
              <X size={22} />
            </button>

            {!contactSubmitted ? (
              <div>
                <div className="space-y-1.5 pr-12">
                  <h3
                    id="quote-modal-title"
                    className="text-2xl sm:text-3xl font-extrabold uppercase tracking-tight"
                  >
                    Platicar tu proyecto
                  </h3>
                  <p className="text-base text-[#334657]">
                    Respuesta humana por WhatsApp en menos de 2 horas, sin compromiso.
                  </p>
                </div>

                <form onSubmit={handleContactSubmit} className="space-y-4 pt-5">
                  <div>
                    <label
                      htmlFor="quote-business"
                      className="block font-['JetBrains_Mono',monospace] text-xs font-bold uppercase mb-1.5"
                    >
                      Negocio, colegio o proyecto *
                    </label>
                    <input
                      id="quote-business"
                      required
                      type="text"
                      placeholder="Ej: Boutique Central, Colegio o Canal de Ventas"
                      value={formData.businessName}
                      onChange={e => setFormData({ ...formData, businessName: e.target.value })}
                      className="w-full bg-white border-2 border-[#1C2B39] px-4 py-3 text-base text-[#1C2B39] focus:outline-none focus:bg-[#FFFDF7]"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label
                        htmlFor="quote-name"
                        className="block font-['JetBrains_Mono',monospace] text-xs font-bold uppercase mb-1.5"
                      >
                        Tu nombre *
                      </label>
                      <input
                        id="quote-name"
                        required
                        type="text"
                        placeholder="Tu nombre"
                        value={formData.contactName}
                        onChange={e => setFormData({ ...formData, contactName: e.target.value })}
                        className="w-full bg-white border-2 border-[#1C2B39] px-4 py-3 text-base text-[#1C2B39] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="quote-phone"
                        className="block font-['JetBrains_Mono',monospace] text-xs font-bold uppercase mb-1.5"
                      >
                        WhatsApp (10 dígitos) *
                      </label>
                      <input
                        id="quote-phone"
                        required
                        type="tel"
                        inputMode="tel"
                        placeholder="445 000 0000"
                        value={formData.phone}
                        onChange={e => {
                          setFormData({ ...formData, phone: e.target.value })
                          if (phoneError) setPhoneError('')
                        }}
                        className="w-full bg-white border-2 border-[#1C2B39] px-4 py-3 text-base text-[#1C2B39] focus:outline-none"
                      />
                      {phoneError && (
                        <p className="text-xs text-[#C8323E] font-bold mt-1">{phoneError}</p>
                      )}
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="quote-needs"
                      className="block font-['JetBrains_Mono',monospace] text-xs font-bold uppercase mb-1.5"
                    >
                      Frente o necesidad
                    </label>
                    <select
                      id="quote-needs"
                      value={formData.needs}
                      onChange={e => setFormData({ ...formData, needs: e.target.value })}
                      className="w-full bg-white border-2 border-[#1C2B39] px-4 py-3 text-base text-[#1C2B39] focus:outline-none"
                    >
                      <option value="Comercio / POS a la Medida">Comercio / POS a la Medida</option>
                      <option value="Agentes de Ventas / WhatsApp Meta API + Memoria">Agentes de Ventas / WhatsApp Meta API + Memoria</option>
                      <option value="Mayoreo / Tienda en Línea + WhatsApp">Mayoreo / Tienda en Línea + WhatsApp</option>
                      <option value="F&B / Dark Kitchen + Cocina KDS">F&amp;B / Dark Kitchen + Cocina KDS</option>
                      <option value="Educación / Digitalización / Moodle">Educación / Digitalización / Moodle + IA</option>
                      <option value="Taller / Reciclaje Electrónico / Hardware">Taller / Reciclaje Electrónico / Hardware</option>
                      <option value="Proyecto Especial a la Medida">Otro proyecto a la medida</option>
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="quote-notes"
                      className="block font-['JetBrains_Mono',monospace] text-xs font-bold uppercase mb-1.5"
                    >
                      Detalles adicionales (opcional)
                    </label>
                    <textarea
                      id="quote-notes"
                      rows={2}
                      placeholder="Qué quieres resolver, presupuesto o dudas..."
                      value={formData.notes}
                      onChange={e => setFormData({ ...formData, notes: e.target.value })}
                      className="w-full bg-white border-2 border-[#1C2B39] px-4 py-3 text-base text-[#1C2B39] focus:outline-none"
                    />
                  </div>

                  <button
                    type="submit"
                    className="w-full py-4 bg-[#E67E51] text-white border-2 border-[#1C2B39] font-extrabold uppercase tracking-wide text-base shadow-[4px_4px_0px_#1C2B39] hover:translate-x-[2px] hover:translate-y-[2px] hover:shadow-[2px_2px_0px_#1C2B39] transition-all flex items-center justify-center gap-2"
                  >
                    <span>Enviar por WhatsApp</span>
                    <ArrowUpRight size={20} />
                  </button>
                </form>
              </div>
            ) : (
              <div className="py-6 space-y-4">
                <div className="w-12 h-12 border-2 border-[#1C2B39] bg-[#0E9AA7] text-white flex items-center justify-center">
                  <Check size={26} />
                </div>
                <h4 className="text-2xl font-extrabold uppercase">¡Mensaje listo!</h4>
                <p className="text-base text-[#334657] leading-relaxed">
                  Si tu navegador bloqueó la ventana emergente, abre el chat directo con este botón:
                </p>
                <div className="flex flex-col sm:flex-row gap-3 pt-2">
                  <a
                    href={submittedWaUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-6 py-3.5 bg-[#0E9AA7] text-white border-2 border-[#1C2B39] font-extrabold uppercase text-sm inline-flex items-center justify-center gap-2 shadow-[3px_3px_0px_#1C2B39]"
                  >
                    <span>Abrir WhatsApp ahora</span>
                    <ArrowUpRight size={17} />
                  </a>
                  <button
                    type="button"
                    onClick={closeModals}
                    className="px-5 py-3.5 bg-[#F5EBD0] border-2 border-[#1C2B39] text-[#1C2B39] text-sm font-extrabold uppercase"
                  >
                    Cerrar
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* BRUTALIST VIDEO DEMO MODAL                                          */}
      {/* =================================================================== */}
      {showVideoModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="video-modal-title"
          onClick={closeModals}
          className="fixed inset-0 bg-[#1C2B39]/85 z-50 flex items-center justify-center p-4"
        >
          <div
            onClick={e => e.stopPropagation()}
            className="bg-[#FFF7E2] border-2 border-[#1C2B39] shadow-[8px_8px_0px_#E67E51] max-w-3xl w-full p-5 sm:p-7 text-[#1C2B39] relative"
          >
            <button
              type="button"
              onClick={closeModals}
              aria-label="Cerrar video"
              className="absolute top-3 right-3 min-w-[44px] min-h-[44px] inline-flex items-center justify-center border-2 border-[#1C2B39] bg-[#FFF7E2] hover:bg-[#1C2B39] hover:text-[#FFF7E2] z-10"
            >
              <X size={22} />
            </button>

            <div className="mb-4 pr-12">
              <h4 id="video-modal-title" className="text-xl sm:text-2xl font-extrabold uppercase">
                Demo en vivo: Reisbloc POS + Clip Total 3
              </h4>
              <p className="font-['JetBrains_Mono',monospace] text-xs sm:text-sm text-[#4A5B6B]">
                COBRO AUTOMÁTICO SIN DIGITACIÓN MANUAL
              </p>
            </div>

            <div className="relative bg-[#1C2B39] aspect-video border-2 border-[#1C2B39] flex items-center justify-center">
              {!videoError ? (
                <video
                  controls
                  autoPlay
                  onError={() => setVideoError(true)}
                  className="w-full h-full object-cover"
                >
                  <source src="/demo_video.mp4" type="video/mp4" />
                  Tu navegador no soporta reproducción de video HTML5.
                </video>
              ) : (
                <div className="p-6 text-center text-[#FFF7E2] space-y-3">
                  <p className="text-base font-bold uppercase">
                    El archivo de video no está disponible en este entorno.
                  </p>
                  <button
                    type="button"
                    onClick={() => openQuoteModal('Comercio / POS a la Medida')}
                    className="px-5 py-3 bg-[#E67E51] text-white border-2 border-[#FFF7E2] text-sm font-extrabold uppercase"
                  >
                    Solicitar demo en vivo por WhatsApp
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
