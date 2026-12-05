import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Coffee,
  MapPin,
  Clock,
  ShoppingBag,
  Plus,
  Minus,
  Trash2,
  Send,
  MessageCircle,
  CheckCircle2,
  Sparkles,
  Utensils,
  LogIn,
  ChevronRight,
  Flame,
  QrCode,
  Download,
  Copy,
  X,
} from 'lucide-react'
import supabaseService from '@/services/supabaseService'
import { COMBOS_CAFE_ORG_ID } from '@/config/tenantFeatures'
import { Product } from '@/types/index'

interface CartLine {
  id: string
  name: string
  price: number
  image: string
  quantity: number
  note?: string
}

interface MenuItem {
  id: string
  sku: string
  name: string
  price: number
  category: string
  description: string
  image: string
  hasPhoto?: boolean
}

const DEFAULT_COMBOS_CATALOG: MenuItem[] = [
  {
    id: 'cc-combo-1',
    sku: 'COMBO-1',
    name: '1. COMBO PIZZA',
    price: 85,
    category: 'Combos',
    description: 'Pizza personal de Mozzarella y Pepperoni recién horneada. Incluye Refresco Zero 355ml.',
    image: '/images/combos-cafe/combo-1-pizza.jpeg',
    hasPhoto: true,
  },
  {
    id: 'cc-combo-2',
    sku: 'COMBO-2',
    name: '2. COMBO BAGUETTE',
    price: 85,
    category: 'Combos',
    description: 'Jamón de Pavo y Cheddar con lechuga, zanahoria, jitomate y pepino. Incluye Refresco Zero 355ml.',
    image: '/images/combos-cafe/combo-2-baguette.jpeg',
    hasPhoto: true,
  },
  {
    id: 'cc-combo-3',
    sku: 'COMBO-3',
    name: '3. COMBO CROISSANT',
    price: 85,
    category: 'Combos',
    description: 'Croissant calientito de Jamón de Pavo y Cheddar con vegetales frescos. Incluye Refresco Zero 355ml.',
    image: '/images/combos-cafe/combo-3-croissant.jpeg',
    hasPhoto: true,
  },
  {
    id: 'cc-combo-4',
    sku: 'COMBO-4',
    name: '4. COMBO MOLLETES',
    price: 85,
    category: 'Combos',
    description: 'Base de frijol con chorizo, pico de gallo fresco y queso gratinado. Incluye Refresco Zero 355ml.',
    image: '/images/combos-cafe/combo-4-molletes.jpeg',
    hasPhoto: true,
  },
  {
    id: 'cc-combo-5',
    sku: 'COMBO-5',
    name: '5. COMBO SOPA',
    price: 55,
    category: 'Combos',
    description: 'Sopa instantánea de Camarón o Pollo. Incluye Refresco Zero 355ml y Galleta Salada.',
    image: '/images/combos-cafe/combo-5-sopa.jpeg',
    hasPhoto: true,
  },
  {
    id: 'cc-combo-7',
    sku: 'COMBO-7',
    name: '7. COMBO CAFÉ',
    price: 45,
    category: 'Combos',
    description: 'Café Americano de grano recién hecho. Incluye pieza de Pan Dulce del día.',
    image: '/images/combos-cafe/combo-7-cafe.jpeg',
    hasPhoto: true,
  },
  // Extras Bebidas
  { id: 'cc-ext-te', sku: 'EXT-TE', name: 'Té', price: 20, category: 'Bebidas', description: 'Infusión caliente', image: '/images/combos-cafe/logo.jpeg', hasPhoto: false },
  { id: 'cc-ext-nescafe', sku: 'EXT-NESCAFE', name: 'Nescafé', price: 25, category: 'Bebidas', description: 'Café soluble caliente', image: '/images/combos-cafe/logo.jpeg', hasPhoto: false },
  { id: 'cc-ext-moka', sku: 'EXT-MOKA', name: 'Moka Capuchino', price: 30, category: 'Bebidas', description: 'Capuchino moka cremoso', image: '/images/combos-cafe/logo.jpeg', hasPhoto: false },
  { id: 'cc-ext-americano', sku: 'EXT-AMER', name: 'Café Americano', price: 35, category: 'Bebidas', description: 'Americano de grano recién molido', image: '/images/combos-cafe/combo-7-cafe.jpeg', hasPhoto: false },
  { id: 'cc-ext-olla', sku: 'EXT-OLLA', name: 'Café de Olla', price: 35, category: 'Bebidas', description: 'Tradicional con canela y piloncillo', image: '/images/combos-cafe/logo.jpeg', hasPhoto: false },
  { id: 'cc-ext-jugo', sku: 'EXT-JUGO', name: 'Jugo de Naranja Natural', price: 45, category: 'Bebidas', description: '100% natural recién exprimido', image: '/images/combos-cafe/logo.jpeg', hasPhoto: false },
  { id: 'cc-ext-refresco', sku: 'EXT-REFRESCO', name: 'Refresco', price: 28, category: 'Bebidas', description: '355ml bien frío', image: '/images/combos-cafe/logo.jpeg', hasPhoto: false },
  { id: 'cc-ext-agua', sku: 'EXT-AGUA', name: 'Agua Natural', price: 20, category: 'Bebidas', description: 'Botella de agua natural', image: '/images/combos-cafe/logo.jpeg', hasPhoto: false },
  // Extras Panadería y Antojos
  { id: 'cc-ext-galleta', sku: 'EXT-GALLETA', name: 'Galleta Choco Chips', price: 15, category: 'Panadería y Antojos', description: 'Crujiente con chispas de chocolate', image: '/images/combos-cafe/logo.jpeg', hasPhoto: false },
  { id: 'cc-ext-pan', sku: 'EXT-PAN', name: 'Pan Dulce', price: 25, category: 'Panadería y Antojos', description: 'Pieza de pan dulce fresco del día', image: '/images/combos-cafe/combo-7-cafe.jpeg', hasPhoto: false },
  { id: 'cc-ext-croissant', sku: 'EXT-CROISSANT', name: 'Croissant Individual', price: 35, category: 'Panadería y Antojos', description: 'De jamón y queso recién horneado', image: '/images/combos-cafe/combo-3-croissant.jpeg', hasPhoto: false },
  { id: 'cc-ext-maruchan', sku: 'EXT-MARUCHAN', name: 'Maruchan', price: 35, category: 'Panadería y Antojos', description: 'Camarón o Pollo', image: '/images/combos-cafe/combo-5-sopa.jpeg', hasPhoto: false },
]

const WHATSAPP_NUMBER = '5214451951630'

export default function CombosCafeBrandPage() {
  const [products, setProducts] = useState<MenuItem[]>(DEFAULT_COMBOS_CATALOG)
  const [activeCategory, setActiveCategory] = useState<string>('Todos')
  const [cart, setCart] = useState<CartLine[]>([])
  const [customerName, setCustomerName] = useState('')
  const [customerPhone, setCustomerPhone] = useState('')
  const [deliveryMode, setDeliveryMode] = useState<'tianguis_local' | 'tianguis_pasillo' | 'dark_kitchen'>('tianguis_local')
  const [deliveryLocation, setDeliveryLocation] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [orderSuccess, setOrderSuccess] = useState<string | null>(null)
  const [showQrModal, setShowQrModal] = useState(false)
  const [copiedLink, setCopiedLink] = useState(false)

  useEffect(() => {
    supabaseService
      .getPublicProducts(COMBOS_CAFE_ORG_ID)
      .then((remote: Product[]) => {
        if (remote && remote.length > 0) {
          setProducts(
            remote.map(p => {
              const img = p.imageUrl || p.image || '/images/combos-cafe/logo.jpeg'
              const isCombo = (p.category || '').toLowerCase().includes('combo')
              return {
                id: p.id,
                sku: p.sku || '',
                name: p.name,
                price: Number(p.price || 0),
                category: p.category || 'Combos',
                description: typeof p.description === 'string' ? p.description : '',
                image: img,
                hasPhoto: isCombo && !img.endsWith('logo.jpeg'),
              }
            })
          )
        }
      })
      .catch(() => {
        // Fallback silencioso al catálogo base
      })
  }, [])

  const categories = useMemo(
    () => ['Todos', ...Array.from(new Set(products.map(p => p.category)))],
    [products]
  )

  const comboProducts = useMemo(
    () => products.filter(p => p.category.toLowerCase().includes('combo')),
    [products]
  )

  const extraBeverages = useMemo(
    () => products.filter(p => p.category.toLowerCase().includes('bebida')),
    [products]
  )

  const extraBakery = useMemo(
    () => products.filter(p => !p.category.toLowerCase().includes('combo') && !p.category.toLowerCase().includes('bebida')),
    [products]
  )

  const cartMap = useMemo(() => {
    const map = new Map<string, number>()
    cart.forEach(c => map.set(c.id, c.quantity))
    return map
  }, [cart])

  const cartCount = useMemo(() => cart.reduce((s, c) => s + c.quantity, 0), [cart])
  const cartTotal = useMemo(() => cart.reduce((sum, item) => sum + item.price * item.quantity, 0), [cart])

  const addToCart = (item: MenuItem) => {
    setCart(prev => {
      const existing = prev.find(c => c.id === item.id)
      if (existing) {
        return prev.map(c => (c.id === item.id ? { ...c, quantity: c.quantity + 1 } : c))
      }
      return [...prev, { id: item.id, name: item.name, price: item.price, image: item.image, quantity: 1 }]
    })
  }

  const updateQty = (id: string, delta: number) => {
    setCart(prev =>
      prev
        .map(c => (c.id === id ? { ...c, quantity: c.quantity + delta } : c))
        .filter(c => c.quantity > 0)
    )
  }

  const buildWhatsAppLink = (folio?: string) => {
    const lines = cart.map(c => `• ${c.quantity}x ${c.name} ($${(c.price * c.quantity).toFixed(2)})`).join('\n')
    const modeLabel =
      deliveryMode === 'tianguis_local'
        ? 'Recoger en Local #26 (Frente a Pasillo 7)'
        : deliveryMode === 'tianguis_pasillo'
        ? `Entrega en Plaza Texticuitzeo: ${deliveryLocation || 'Por confirmar pasillo/local'}`
        : `Dark Kitchen / Envío: ${deliveryLocation || 'Por confirmar'}`

    const msg = [
      `☕ *Nuevo Pedido Combos + Café*${folio ? ` (#${folio})` : ''}`,
      customerName ? `👤 Cliente: ${customerName}` : '',
      customerPhone ? `📱 Tel: ${customerPhone}` : '',
      `📍 Modalidad: ${modeLabel}`,
      '',
      '*Detalle:*',
      lines,
      '',
      `💰 *Total: $${cartTotal.toFixed(2)} MXN*`,
    ]
      .filter(Boolean)
      .join('\n')

    return `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(msg)}`
  }

  const handleSubmitOrder = async (sendViaWhatsApp: boolean) => {
    if (cart.length === 0) return
    if (!customerName.trim()) {
      alert('Por favor ingresa tu nombre para identificar tu pedido.')
      return
    }
    if (deliveryMode !== 'tianguis_local' && !deliveryLocation.trim()) {
      alert('Indica tu pasillo/local en Texticuitzeo o dirección de entrega.')
      return
    }

    setSubmitting(true)
    try {
      const modeLabel =
        deliveryMode === 'tianguis_local'
          ? 'Recoge en Local #26 (Texticuitzeo)'
          : deliveryMode === 'tianguis_pasillo'
          ? `Pasillo/Local Texticuitzeo: ${deliveryLocation.trim()}`
          : `Dark Kitchen Envío: ${deliveryLocation.trim()}`

      const orderId = await supabaseService.createEcommerceOrder({
        organization_id: COMBOS_CAFE_ORG_ID,
        customer_name: customerName.trim(),
        customer_phone: customerPhone.trim() || 'Sin teléfono',
        delivery_address: modeLabel,
        items: cart.map(c => ({
          id: c.id,
          name: c.name,
          quantity: c.quantity,
          price: c.price,
        })),
        total: cartTotal,
        status: 'pending',
        channel: sendViaWhatsApp ? 'whatsapp_web' : 'web_store',
        created_at: new Date().toISOString(),
      })

      const shortFolio = String(orderId || '').slice(0, 6).toUpperCase()
      setOrderSuccess(shortFolio || 'OK')

      if (sendViaWhatsApp) {
        window.open(buildWhatsAppLink(shortFolio), '_blank', 'noopener,noreferrer')
      }
      setCart([])
    } catch {
      window.open(buildWhatsAppLink(), '_blank', 'noopener,noreferrer')
    } finally {
      setSubmitting(false)
    }
  }

  const showCombos = activeCategory === 'Todos' || activeCategory.toLowerCase().includes('combo')
  const showBeverages = activeCategory === 'Todos' || activeCategory.toLowerCase().includes('bebida')
  const showBakery = activeCategory === 'Todos' || activeCategory.toLowerCase().includes('panader')

  return (
    <div className="min-h-screen bg-[#FBF5EC] text-[#1E140E] font-sans pb-24 lg:pb-12">
      {/* Sticky Top Navbar */}
      <nav className="sticky top-0 z-40 bg-[#261208]/95 backdrop-blur-md border-b border-[#C87D1E]/25 text-white">
        <div className="max-w-6xl mx-auto px-4 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src="/images/combos-cafe/logo.jpeg"
              alt="Combos + Café"
              className="w-10 h-10 rounded-full object-cover border-2 border-[#C87D1E] bg-white shrink-0"
            />
            <div className="min-w-0">
              <p className="font-black text-base tracking-tight leading-none truncate">Combos + Café</p>
              <p className="text-[11px] text-amber-200/80 font-medium truncate mt-0.5">
                Texticuitzeo · Local #26
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowQrModal(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-amber-200 text-xs font-bold transition-colors cursor-pointer"
              title="Ver QR y compartir menú"
            >
              <QrCode size={14} />
              <span className="hidden sm:inline">QR Menú</span>
            </button>
            <a
              href={`https://wa.me/${WHATSAPP_NUMBER}`}
              target="_blank"
              rel="noopener noreferrer"
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600/90 hover:bg-emerald-500 text-white text-xs font-bold transition-colors"
            >
              <MessageCircle size={14} />
              WhatsApp
            </a>
            <Link
              to="/login?brand=comboscafe"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#C87D1E] hover:bg-[#B26D16] text-white text-xs font-black shadow-sm transition-colors"
            >
              <LogIn size={14} />
              <span>Acceso POS</span>
            </Link>
          </div>
        </div>
      </nav>

      {/* Hero Editorial */}
      <header className="relative overflow-hidden bg-gradient-to-br from-[#2B1409] via-[#4A2511] to-[#1C0C05] text-white">
        <div className="pointer-events-none absolute -top-24 -right-24 w-96 h-96 rounded-full bg-[#C87D1E]/20 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 -left-24 w-80 h-80 rounded-full bg-[#C8323E]/15 blur-3xl" />

        <div className="relative max-w-6xl mx-auto px-4 py-10 sm:py-14 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-7 space-y-4 text-center lg:text-left">
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white/10 border border-[#C87D1E]/40 text-amber-200 text-xs font-bold tracking-wide">
              <Sparkles size={13} className="text-[#C87D1E]" />
              Dark Kitchen & Plaza Texticuitzeo
            </div>

            <h1 className="text-4xl sm:text-5xl font-black tracking-tight leading-[1.05]">
              Buen Café +{' '}
              <span className="text-transparent bg-clip-text bg-gradient-to-r from-amber-300 to-[#E89B3C]">
                Combos recién hechos
              </span>
            </h1>

            <p className="text-amber-100/85 text-sm sm:text-base max-w-xl mx-auto lg:mx-0 leading-relaxed">
              Pizzas personales, baguettes, croissants, molletes y café americano de grano listos para disfrutar en tu pasillo, recoger en Local #26 o pedir directo a cocina.
            </p>

            <div className="flex flex-wrap items-center justify-center lg:justify-start gap-2.5 pt-1 text-xs">
              <span className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-black/30 border border-white/10 text-amber-100">
                <MapPin size={14} className="text-[#E89B3C] shrink-0" />
                Frente al Pasillo 7 · Local #26
              </span>
              <span className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-black/30 border border-white/10 text-amber-100">
                <Clock size={14} className="text-[#E89B3C] shrink-0" />
                Lun 7pm–Mar 2pm · Sáb 7am–1pm
              </span>
            </div>

            <div className="flex flex-wrap items-center justify-center lg:justify-start gap-3 pt-2">
              <a
                href="#menu-combos"
                className="px-5 py-3 rounded-xl bg-[#C87D1E] hover:bg-[#B26D16] text-white font-black text-xs sm:text-sm inline-flex items-center gap-2 shadow-lg shadow-black/25 transition-all"
              >
                Ver Menú y Pedir <ChevronRight size={16} />
              </a>
              <a
                href={`https://wa.me/${WHATSAPP_NUMBER}`}
                target="_blank"
                rel="noopener noreferrer"
                className="px-5 py-3 rounded-xl bg-white/10 hover:bg-white/15 border border-white/20 text-white font-bold text-xs sm:text-sm inline-flex items-center gap-2 transition-all"
              >
                <MessageCircle size={16} className="text-emerald-400" />
                +52 1 445 195 1630
              </a>
            </div>
          </div>

          {/* Collage visual de Combos (Desktop) */}
          <div className="hidden lg:grid lg:col-span-5 grid-cols-2 gap-3">
            <div className="space-y-3">
              <img
                src="/images/combos-cafe/combo-1-pizza.jpeg"
                alt="Combo Pizza"
                className="w-full h-44 object-cover rounded-2xl border-2 border-white/15 shadow-2xl"
              />
              <img
                src="/images/combos-cafe/combo-7-cafe.jpeg"
                alt="Combo Café"
                className="w-full h-36 object-cover rounded-2xl border-2 border-white/15 shadow-2xl"
              />
            </div>
            <div className="space-y-3 pt-6">
              <img
                src="/images/combos-cafe/combo-2-baguette.jpeg"
                alt="Combo Baguette"
                className="w-full h-36 object-cover rounded-2xl border-2 border-white/15 shadow-2xl"
              />
              <img
                src="/images/combos-cafe/combo-4-molletes.jpeg"
                alt="Combo Molletes"
                className="w-full h-44 object-cover rounded-2xl border-2 border-white/15 shadow-2xl"
              />
            </div>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main id="menu-combos" className="max-w-6xl mx-auto px-4 py-8 grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Columna Menú */}
        <div className="lg:col-span-8 space-y-8">
          {/* Tabs de Categoría */}
          <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
            {categories.map(cat => (
              <button
                key={cat}
                type="button"
                onClick={() => setActiveCategory(cat)}
                className={`px-4 py-2 rounded-full text-xs font-black whitespace-nowrap transition-all border cursor-pointer ${
                  activeCategory === cat
                    ? 'bg-[#4A2511] text-white border-[#4A2511] shadow-md'
                    : 'bg-white text-[#4A2511] border-[#E7D6C1] hover:border-[#C87D1E]'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          {/* Sección 1: Combos Principales con Fotos */}
          {showCombos && comboProducts.length > 0 && (
            <section className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-xl sm:text-2xl font-black text-[#2B1409] flex items-center gap-2">
                    <Flame size={20} className="text-[#C8323E]" /> Nuestros Combos
                  </h2>
                  <p className="text-xs text-[#6B4F3B]">Todos preparados al momento</p>
                </div>
                <span className="text-xs font-bold text-[#C87D1E] bg-amber-100/70 px-3 py-1 rounded-full">
                  Desde $45 MXN
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                {comboProducts.map(item => {
                  const qtyInCart = cartMap.get(item.id) || 0
                  return (
                    <div
                      key={item.id}
                      className="group bg-white rounded-3xl ring-1 ring-[#4A2511]/10 overflow-hidden shadow-sm hover:shadow-xl transition-all duration-300 flex flex-col"
                    >
                      <div className="relative aspect-[4/3] bg-[#2B1409] overflow-hidden">
                        <img
                          loading="lazy"
                          decoding="async"
                          src={item.image}
                          alt={item.name}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-black/50 via-transparent to-transparent" />
                        <span className="absolute bottom-3 left-3 px-3 py-1 rounded-full bg-white/95 text-[#2B1409] font-black text-sm shadow-md">
                          ${item.price.toFixed(0)} <span className="text-[10px] font-bold text-[#6B4F3B]">MXN</span>
                        </span>
                      </div>

                      <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                        <div>
                          <h3 className="font-black text-base text-[#1E140E] tracking-tight">{item.name}</h3>
                          <p className="text-xs text-[#6B4F3B] mt-1 leading-relaxed">{item.description}</p>
                        </div>

                        {qtyInCart > 0 ? (
                          <div className="flex items-center justify-between bg-[#FAF3E8] border border-[#C87D1E]/40 rounded-xl p-1">
                            <button
                              type="button"
                              onClick={() => updateQty(item.id, -1)}
                              className="w-9 h-9 rounded-lg bg-white hover:bg-amber-50 text-[#4A2511] flex items-center justify-center shadow-2xs cursor-pointer"
                            >
                              <Minus size={15} />
                            </button>
                            <span className="font-black text-sm text-[#4A2511]">{qtyInCart} en tu pedido</span>
                            <button
                              type="button"
                              onClick={() => addToCart(item)}
                              className="w-9 h-9 rounded-lg bg-[#4A2511] hover:bg-[#361A0B] text-white flex items-center justify-center shadow-2xs cursor-pointer"
                            >
                              <Plus size={15} />
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => addToCart(item)}
                            className="w-full py-2.5 bg-[#4A2511] hover:bg-[#C87D1E] text-white font-black text-xs rounded-xl flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                          >
                            <Plus size={15} /> Agregar al pedido
                          </button>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
            </section>
          )}

          {/* Sección 2: Extras y Adicionales (Diseño de carta limpia, sin logos repetidos) */}
          {(showBeverages || showBakery) && (
            <section className="bg-white rounded-3xl ring-1 ring-[#4A2511]/10 p-5 sm:p-6 shadow-sm space-y-6">
              <div className="flex items-center justify-between border-b border-[#EFE3D2] pb-3">
                <div>
                  <h2 className="text-lg sm:text-xl font-black text-[#2B1409] flex items-center gap-2">
                    <Utensils size={18} className="text-[#C87D1E]" /> Extras y Adicionales
                  </h2>
                  <p className="text-xs text-[#6B4F3B]">Complementa tu combo con tu bebida o pan favorito</p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {showBeverages && extraBeverages.length > 0 && (
                  <div className="space-y-2.5">
                    <h3 className="text-xs font-black uppercase tracking-widest text-[#C87D1E] flex items-center gap-1.5">
                      <Coffee size={13} /> Bebidas
                    </h3>
                    <div className="divide-y divide-[#F3E9DC]">
                      {extraBeverages.map(item => {
                        const qty = cartMap.get(item.id) || 0
                        return (
                          <div key={item.id} className="py-2.5 flex items-center justify-between gap-3">
                            <div className="min-w-0">
                              <p className="font-bold text-sm text-[#1E140E] truncate">{item.name}</p>
                              <p className="text-[11px] text-[#6B4F3B] truncate">{item.description}</p>
                            </div>
                            <div className="flex items-center gap-2.5 shrink-0">
                              <span className="font-black text-sm text-[#4A2511]">${item.price}</span>
                              {qty > 0 ? (
                                <div className="flex items-center gap-1 bg-[#FAF3E8] rounded-lg p-0.5 border border-[#C87D1E]/40">
                                  <button type="button" onClick={() => updateQty(item.id, -1)} className="p-1 text-[#4A2511] cursor-pointer">
                                    <Minus size={12} />
                                  </button>
                                  <span className="w-5 text-center text-xs font-black">{qty}</span>
                                  <button type="button" onClick={() => addToCart(item)} className="p-1 text-[#4A2511] cursor-pointer">
                                    <Plus size={12} />
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => addToCart(item)}
                                  className="w-8 h-8 rounded-lg bg-[#FAF3E8] hover:bg-[#4A2511] text-[#4A2511] hover:text-white border border-[#E7D6C1] flex items-center justify-center transition-colors cursor-pointer"
                                  title={`Agregar ${item.name}`}
                                >
                                  <Plus size={15} />
                                </button>
                              )}
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  </div>
                )}

                {showBakery && extraBakery.length > 0 && (
                  <div className="space-y-2.5">
                    <h3 className="text-xs font-black uppercase tracking-widest text-[#C87D1E]">
                      🥐 Panadería y Antojos
                    </h3>
                    <div className="divide-y divide-[#F3E9DC]">
                      {extraBakery.map(item => {
                        const qty = cartMap.get(item.id) || 0
                        return (
                          <div key={item.id} className="py-2.5 flex items-center justify-between gap-3">
                            <div className="min-w-0">
                              <p className="font-bold text-sm text-[#1E140E] truncate">{item.name}</p>
                              <p className="text-[11px] text-[#6B4F3B] truncate">{item.description}</p>
                            </div>
                            <div className="flex items-center gap-2.5 shrink-0">
                              <span className="font-black text-sm text-[#4A2511]">${item.price}</span>
                              {qty > 0 ? (
                                <div className="flex items-center gap-1 bg-[#FAF3E8] rounded-lg p-0.5 border border-[#C87D1E]/40">
                                  <button type="button" onClick={() => updateQty(item.id, -1)} className="p-1 text-[#4A2511] cursor-pointer">
                                    <Minus size={12} />
                                  </button>
                                  <span className="w-5 text-center text-xs font-black">{qty}</span>
                                  <button type="button" onClick={() => addToCart(item)} className="p-1 text-[#4A2511] cursor-pointer">
                                    <Plus size={12} />
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => addToCart(item)}
                                  className="w-8 h-8 rounded-lg bg-[#FAF3E8] hover:bg-[#4A2511] text-[#4A2511] hover:text-white border border-[#E7D6C1] flex items-center justify-center transition-colors cursor-pointer"
                                  title={`Agregar ${item.name}`}
                                >
                                  <Plus size={15} />
                                </button>
                              )}
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  </div>
                )}
              </div>
            </section>
          )}
        </div>

        {/* Columna Carrito */}
        <aside id="tu-pedido" className="lg:col-span-4 lg:sticky lg:top-20 h-fit bg-white rounded-3xl ring-1 ring-[#4A2511]/12 shadow-xl overflow-hidden">
          <div className="bg-[#2B1409] text-white px-5 py-4 flex items-center justify-between">
            <h2 className="font-black text-base flex items-center gap-2">
              <ShoppingBag size={18} className="text-[#E89B3C]" /> Tu Pedido
            </h2>
            <span className="px-2.5 py-0.5 rounded-full bg-white/15 text-amber-200 text-xs font-black">
              {cartCount} {cartCount === 1 ? 'artículo' : 'artículos'}
            </span>
          </div>

          <div className="p-5 space-y-4">
            {orderSuccess && (
              <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-bold flex items-start gap-2">
                <CheckCircle2 size={18} className="text-emerald-600 shrink-0 mt-0.5" />
                <div>
                  <p>¡Pedido #{orderSuccess} recibido en cocina!</p>
                  <p className="font-medium text-emerald-700 mt-0.5">
                    Lo estamos preparando recién hecho.
                  </p>
                </div>
              </div>
            )}

            {cart.length === 0 ? (
              <div className="py-8 text-center">
                <div className="w-12 h-12 rounded-2xl bg-[#FAF3E8] text-[#C87D1E] flex items-center justify-center mx-auto mb-3">
                  <Coffee size={24} />
                </div>
                <p className="text-sm font-bold text-[#2B1409]">Tu pedido está vacío</p>
                <p className="text-xs text-[#6B4F3B] mt-1">
                  Elige tus combos o bebidas del menú para ordenar.
                </p>
              </div>
            ) : (
              <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                {cart.map(c => (
                  <div
                    key={c.id}
                    className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-[#FAF3E8]/80 border border-[#EFE3D2]"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="font-bold text-xs text-[#1E140E] truncate">{c.name}</p>
                      <p className="text-xs font-black text-[#C87D1E]">
                        ${(c.price * c.quantity).toFixed(2)}
                      </p>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => updateQty(c.id, -1)}
                        className="p-1 bg-white rounded-lg border border-[#E7D6C1] hover:bg-slate-50 cursor-pointer"
                      >
                        <Minus size={12} />
                      </button>
                      <span className="w-6 text-center text-xs font-black">{c.quantity}</span>
                      <button
                        type="button"
                        onClick={() => updateQty(c.id, 1)}
                        className="p-1 bg-white rounded-lg border border-[#E7D6C1] hover:bg-slate-50 cursor-pointer"
                      >
                        <Plus size={12} />
                      </button>
                      <button
                        type="button"
                        onClick={() => updateQty(c.id, -c.quantity)}
                        className="p-1 text-rose-500 hover:bg-rose-50 rounded-lg ml-0.5 cursor-pointer"
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Datos de entrega */}
            <div className="space-y-2.5 pt-3 border-t border-[#EFE3D2]">
              <input
                type="text"
                value={customerName}
                onChange={e => setCustomerName(e.target.value)}
                placeholder="Tu nombre *"
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#E7D6C1] bg-[#FBF5EC]/40 text-xs font-bold outline-none focus:border-[#4A2511] focus:bg-white"
              />
              <input
                type="tel"
                value={customerPhone}
                onChange={e => setCustomerPhone(e.target.value)}
                placeholder="Tu WhatsApp (opcional)"
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#E7D6C1] bg-[#FBF5EC]/40 text-xs outline-none focus:border-[#4A2511] focus:bg-white"
              />

              <div className="grid grid-cols-3 gap-1.5 pt-1">
                {[
                  { id: 'tianguis_local', label: '🏪 Local #26' },
                  { id: 'tianguis_pasillo', label: '🚶 Pasillo' },
                  { id: 'dark_kitchen', label: '🛵 Envío' },
                ].map(opt => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setDeliveryMode(opt.id as any)}
                    className={`py-2 px-1 rounded-xl text-[11px] font-black border transition-all cursor-pointer ${
                      deliveryMode === opt.id
                        ? 'bg-[#4A2511] text-white border-[#4A2511]'
                        : 'bg-[#FAF3E8] text-[#4A2511] border-[#E7D6C1] hover:border-[#C87D1E]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              {deliveryMode !== 'tianguis_local' && (
                <input
                  type="text"
                  value={deliveryLocation}
                  onChange={e => setDeliveryLocation(e.target.value)}
                  placeholder={
                    deliveryMode === 'tianguis_pasillo'
                      ? 'Ej. Pasillo 3, Local 230'
                      : 'Dirección / referencia de entrega'
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#E7D6C1] text-xs outline-none focus:border-[#4A2511]"
                />
              )}
            </div>

            <div className="flex items-center justify-between pt-3 border-t border-[#EFE3D2]">
              <span className="text-xs font-black uppercase tracking-wider text-[#6B4F3B]">Total</span>
              <span className="text-2xl font-black text-[#2B1409]">${cartTotal.toFixed(2)}</span>
            </div>

            <div className="space-y-2">
              <button
                type="button"
                disabled={cart.length === 0 || submitting}
                onClick={() => handleSubmitOrder(false)}
                className="w-full py-3 bg-[#4A2511] hover:bg-[#361A0B] text-white font-black text-xs rounded-xl flex items-center justify-center gap-2 disabled:opacity-40 shadow-sm cursor-pointer"
              >
                <Send size={14} /> Enviar Pedido a Cocina
              </button>
              <button
                type="button"
                disabled={cart.length === 0 || submitting}
                onClick={() => handleSubmitOrder(true)}
                className="w-full py-3 bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs rounded-xl flex items-center justify-center gap-2 disabled:opacity-40 shadow-sm cursor-pointer"
              >
                <MessageCircle size={15} /> Pedir por WhatsApp
              </button>
            </div>
          </div>
        </aside>
      </main>

      {/* Barra flotante móvil cuando hay items en carrito */}
      {cartCount > 0 && (
        <div className="fixed bottom-4 inset-x-4 z-40 lg:hidden">
          <a
            href="#tu-pedido"
            className="w-full py-3.5 px-5 rounded-2xl bg-[#2B1409] text-white shadow-2xl border border-[#C87D1E]/50 flex items-center justify-between"
          >
            <span className="flex items-center gap-2 text-xs font-black">
              <ShoppingBag size={16} className="text-[#E89B3C]" />
              Ver tu pedido ({cartCount})
            </span>
            <span className="text-sm font-black text-amber-300">${cartTotal.toFixed(2)} MXN</span>
          </a>
        </div>
      )}

      {/* Modal QR para compartir e imprimir */}
      {showQrModal && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-sm w-full overflow-hidden shadow-2xl border border-[#E7D6C1]">
            <div className="bg-[#2B1409] text-white px-5 py-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <QrCode size={18} className="text-[#E89B3C]" />
                <h3 className="font-black text-sm">QR Menú · Combos + Café</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowQrModal(false)}
                className="p-1 text-amber-200 hover:text-white cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>
            <div className="p-6 text-center space-y-4">
              <div className="bg-[#FAF3E8] p-4 rounded-2xl border border-[#E7D6C1] inline-block">
                <img
                  src="/images/combos-cafe/qr-comboscafe.png"
                  alt="QR Menú Combos + Café"
                  className="w-52 h-52 mx-auto rounded-xl"
                />
              </div>
              <div>
                <p className="font-black text-sm text-[#2B1409]">Escanea para ver el menú y pedir</p>
                <p className="text-xs text-[#6B4F3B] mt-0.5 font-mono">https://comboscafe.reisbloc.com</p>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <a
                  href="/images/combos-cafe/qr-comboscafe.png"
                  download="QR-Combos-Cafe.png"
                  className="py-2.5 px-3 bg-[#4A2511] hover:bg-[#361A0B] text-white rounded-xl text-xs font-black flex items-center justify-center gap-1.5"
                >
                  <Download size={14} /> Descargar QR
                </a>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText('https://comboscafe.reisbloc.com')
                    setCopiedLink(true)
                    setTimeout(() => setCopiedLink(false), 2000)
                  }}
                  className="py-2.5 px-3 bg-[#FAF3E8] hover:bg-amber-100 text-[#4A2511] border border-[#E7D6C1] rounded-xl text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Copy size={14} /> {copiedLink ? '¡Copiado!' : 'Copiar Link'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
