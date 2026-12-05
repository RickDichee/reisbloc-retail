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

const DEFAULT_COMBOS_CATALOG: Array<{
  id: string
  sku: string
  name: string
  price: number
  category: string
  description: string
  image: string
}> = [
  {
    id: 'cc-combo-1',
    sku: 'COMBO-1',
    name: '1. COMBO PIZZA',
    price: 85,
    category: 'Combos',
    description: 'Mozzarella y Pepperoni. Incluye Refresco Zero de 355ml.',
    image: '/images/combos-cafe/combo-1-pizza.jpeg',
  },
  {
    id: 'cc-combo-2',
    sku: 'COMBO-2',
    name: '2. COMBO BAGUETTE',
    price: 85,
    category: 'Combos',
    description: 'Jamón de Pavo y Cheddar. Acompañado con Lechuga, Zanahoria, Jitomate y Pepino. Incluye Refresco Zero de 355ml.',
    image: '/images/combos-cafe/combo-2-baguette.jpeg',
  },
  {
    id: 'cc-combo-3',
    sku: 'COMBO-3',
    name: '3. COMBO CROISSANT',
    price: 85,
    category: 'Combos',
    description: 'Jamón de Pavo y Cheddar. Acompañado con Lechuga, Zanahoria, Jitomate y Pepino. Incluye Refresco Zero de 355ml.',
    image: '/images/combos-cafe/combo-3-croissant.jpeg',
  },
  {
    id: 'cc-combo-4',
    sku: 'COMBO-4',
    name: '4. COMBO MOLLETES',
    price: 85,
    category: 'Combos',
    description: 'Base de Frijol con Chorizo. Acompañado con Pico de Gallo y Queso. Incluye Refresco Zero de 355ml.',
    image: '/images/combos-cafe/combo-4-molletes.jpeg',
  },
  {
    id: 'cc-combo-5',
    sku: 'COMBO-5',
    name: '5. COMBO SOPA',
    price: 55,
    category: 'Combos',
    description: 'Camarón o Pollo. Incluye Refresco Zero de 355ml y Galleta Salada.',
    image: '/images/combos-cafe/combo-5-sopa.jpeg',
  },
  {
    id: 'cc-combo-7',
    sku: 'COMBO-7',
    name: '7. COMBO CAFÉ',
    price: 45,
    category: 'Combos',
    description: 'Café Americano de Grano. Incluye Pan Dulce.',
    image: '/images/combos-cafe/combo-7-cafe.jpeg',
  },
  // Extras Bebidas
  { id: 'cc-ext-te', sku: 'EXT-TE', name: 'Té', price: 20, category: 'Bebidas', description: 'Bebida caliente', image: '/images/combos-cafe/logo.jpeg' },
  { id: 'cc-ext-nescafe', sku: 'EXT-NESCAFE', name: 'Nescafé', price: 25, category: 'Bebidas', description: 'Café soluble caliente', image: '/images/combos-cafe/logo.jpeg' },
  { id: 'cc-ext-moka', sku: 'EXT-MOKA', name: 'Moka Capuchino', price: 30, category: 'Bebidas', description: 'Capuchino moka caliente', image: '/images/combos-cafe/logo.jpeg' },
  { id: 'cc-ext-americano', sku: 'EXT-AMER', name: 'Café Americano', price: 35, category: 'Bebidas', description: 'Americano de grano', image: '/images/combos-cafe/combo-7-cafe.jpeg' },
  { id: 'cc-ext-olla', sku: 'EXT-OLLA', name: 'Café de Olla', price: 35, category: 'Bebidas', description: 'Tradicional café de olla', image: '/images/combos-cafe/logo.jpeg' },
  { id: 'cc-ext-jugo', sku: 'EXT-JUGO', name: 'Jugo de Naranja Natural', price: 45, category: 'Bebidas', description: 'Recién exprimido', image: '/images/combos-cafe/logo.jpeg' },
  { id: 'cc-ext-refresco', sku: 'EXT-REFRESCO', name: 'Refresco', price: 28, category: 'Bebidas', description: '355ml frío', image: '/images/combos-cafe/logo.jpeg' },
  { id: 'cc-ext-agua', sku: 'EXT-AGUA', name: 'Agua Natural', price: 20, category: 'Bebidas', description: 'Botella de agua natural', image: '/images/combos-cafe/logo.jpeg' },
  // Extras Panadería y Antojos
  { id: 'cc-ext-galleta', sku: 'EXT-GALLETA', name: 'Galleta Choco Chips', price: 15, category: 'Panadería y Antojos', description: 'Recién horneada', image: '/images/combos-cafe/logo.jpeg' },
  { id: 'cc-ext-pan', sku: 'EXT-PAN', name: 'Pan Dulce', price: 25, category: 'Panadería y Antojos', description: 'Pieza de pan dulce del día', image: '/images/combos-cafe/combo-7-cafe.jpeg' },
  { id: 'cc-ext-croissant', sku: 'EXT-CROISSANT', name: 'Croissant Individual', price: 35, category: 'Panadería y Antojos', description: 'Croissant de jamón y queso', image: '/images/combos-cafe/combo-3-croissant.jpeg' },
  { id: 'cc-ext-maruchan', sku: 'EXT-MARUCHAN', name: 'Maruchan', price: 35, category: 'Panadería y Antojos', description: 'Camarón o Pollo', image: '/images/combos-cafe/combo-5-sopa.jpeg' },
]

const WHATSAPP_NUMBER = '5214451951630'

export default function CombosCafeBrandPage() {
  const [products, setProducts] = useState<typeof DEFAULT_COMBOS_CATALOG>(DEFAULT_COMBOS_CATALOG)
  const [activeCategory, setActiveCategory] = useState<string>('Todos')
  const [cart, setCart] = useState<CartLine[]>([])
  const [customerName, setCustomerName] = useState('')
  const [customerPhone, setCustomerPhone] = useState('')
  const [deliveryMode, setDeliveryMode] = useState<'tianguis_local' | 'tianguis_pasillo' | 'dark_kitchen'>('tianguis_local')
  const [deliveryLocation, setDeliveryLocation] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [orderSuccess, setOrderSuccess] = useState<string | null>(null)

  useEffect(() => {
    supabaseService
      .getPublicProducts(COMBOS_CAFE_ORG_ID)
      .then((remote: Product[]) => {
        if (remote && remote.length > 0) {
          setProducts(
            remote.map(p => ({
              id: p.id,
              sku: p.sku || '',
              name: p.name,
              price: Number(p.price || 0),
              category: p.category || 'Combos',
              description: typeof p.description === 'string' ? p.description : '',
              image: p.imageUrl || p.image || '/images/combos-cafe/logo.jpeg',
            }))
          )
        }
      })
      .catch(() => {
        // Fallback silencioso al catálogo base de Combos+Café
      })
  }, [])

  const categories = useMemo(
    () => ['Todos', ...Array.from(new Set(products.map(p => p.category)))],
    [products]
  )

  const visibleProducts = useMemo(() => {
    if (activeCategory === 'Todos') return products
    return products.filter(p => p.category === activeCategory)
  }, [products, activeCategory])

  const cartTotal = useMemo(
    () => cart.reduce((sum, item) => sum + item.price * item.quantity, 0),
    [cart]
  )

  const addToCart = (item: (typeof DEFAULT_COMBOS_CATALOG)[number]) => {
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
      // Fallback directo a WhatsApp si la red falla
      window.open(buildWhatsAppLink(), '_blank', 'noopener,noreferrer')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="min-h-screen bg-[#FAF3E8] text-[#1E140E] font-sans">
      {/* Hero Header */}
      <header className="bg-[#4A2511] text-white border-b-4 border-[#C87D1E]">
        <div className="max-w-6xl mx-auto px-4 py-6 sm:py-8 flex flex-col md:flex-row items-center gap-6">
          <img
            src="/images/combos-cafe/logo.jpeg"
            alt="Combos + Café"
            className="w-24 h-24 sm:w-28 sm:h-28 rounded-full object-cover border-4 border-[#C87D1E] shadow-xl bg-white shrink-0"
          />
          <div className="flex-1 text-center md:text-left">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#C87D1E]/25 border border-[#C87D1E]/50 text-amber-200 text-[11px] font-black uppercase tracking-widest mb-2">
              <Sparkles size={12} /> Dark Kitchen & Plaza Texticuitzeo
            </span>
            <h1 className="text-3xl sm:text-4xl font-black tracking-tight">Combos + Café</h1>
            <p className="text-amber-100/90 text-sm sm:text-base mt-1 font-medium">
              ☕ Buen Café + Combos accesibles. Disfruta Pizzas, Baguettes y antojos recién hechos.
            </p>
            <div className="mt-3 flex flex-wrap items-center justify-center md:justify-start gap-3 text-xs text-amber-100/90">
              <span className="inline-flex items-center gap-1.5 bg-black/25 px-3 py-1.5 rounded-lg">
                <MapPin size={14} className="text-[#C87D1E]" />
                Plaza Texticuitzeo (Frente al Pasillo 7) · Local #26
              </span>
              <span className="inline-flex items-center gap-1.5 bg-black/25 px-3 py-1.5 rounded-lg">
                <Clock size={14} className="text-[#C87D1E]" />
                Lun 7pm – Mar 2pm · Sáb 7am – 1pm
              </span>
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2 shrink-0">
            <a
              href={`https://wa.me/${WHATSAPP_NUMBER}`}
              target="_blank"
              rel="noopener noreferrer"
              className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl font-black text-xs flex items-center gap-2 shadow-lg"
            >
              <MessageCircle size={16} />
              +52 1 445 195 1630
            </a>
            <Link
              to="/login?brand=comboscafe"
              className="px-3.5 py-2.5 bg-black/30 hover:bg-black/50 border border-[#C87D1E]/50 text-amber-200 rounded-xl font-black text-xs flex items-center gap-1.5 transition-colors"
              title="Acceso al Punto de Venta y Cocina (KDS)"
            >
              <LogIn size={15} />
              Acceso POS
            </Link>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 py-8 grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Menú */}
        <div className="lg:col-span-2 space-y-6">
          {/* Filtro categorías */}
          <div className="flex flex-wrap gap-2">
            {categories.map(cat => (
              <button
                key={cat}
                type="button"
                onClick={() => setActiveCategory(cat)}
                className={`px-4 py-2 rounded-full text-xs font-black transition-all border ${
                  activeCategory === cat
                    ? 'bg-[#4A2511] text-white border-[#4A2511] shadow-sm'
                    : 'bg-white text-[#4A2511] border-[#EADBC8] hover:border-[#C87D1E]'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          {/* Grid de Productos */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {visibleProducts.map(item => (
              <div
                key={item.id}
                className="bg-white rounded-2xl border border-[#EADBC8] overflow-hidden shadow-xs hover:shadow-md transition-shadow flex flex-col"
              >
                <div className="h-48 bg-[#FAF3E8] overflow-hidden relative">
                  <img
                    loading="lazy"
                    decoding="async"
                    src={item.image}
                    alt={item.name}
                    className="w-full h-full object-cover"
                  />
                  <span className="absolute top-3 right-3 px-2.5 py-1 rounded-full bg-[#4A2511] text-amber-300 font-black text-xs shadow">
                    ${item.price.toFixed(0)} MXN
                  </span>
                </div>
                <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                  <div>
                    <span className="text-[10px] font-black uppercase tracking-wider text-[#C87D1E]">
                      {item.category}
                    </span>
                    <h3 className="font-black text-base text-[#1E140E] mt-0.5">{item.name}</h3>
                    <p className="text-xs text-[#6B4F3B] mt-1 leading-relaxed">{item.description}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => addToCart(item)}
                    className="w-full py-2.5 bg-[#C87D1E] hover:bg-[#A86513] text-white font-black text-xs rounded-xl flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Plus size={15} /> Agregar al pedido
                  </button>
                </div>
              </div>
            ))}
          </div>

          {/* Banner Extras Oficial */}
          <div className="bg-white rounded-2xl border border-[#EADBC8] p-4 shadow-xs">
            <p className="text-xs font-black uppercase tracking-wider text-[#4A2511] mb-2 flex items-center gap-1.5">
              <Utensils size={14} className="text-[#C87D1E]" /> Carta de Extras y Adicionales
            </p>
            <img
              loading="lazy"
              src="/images/combos-cafe/extras-menu.jpeg"
              alt="Extras y Adicionales Combos + Café"
              className="w-full rounded-xl border border-[#EADBC8]"
            />
          </div>
        </div>

        {/* Carrito / Pedido Directo a Cocina */}
        <aside className="lg:sticky lg:top-6 h-fit bg-white rounded-2xl border-2 border-[#4A2511]/15 shadow-lg p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-[#EADBC8] pb-3">
            <h2 className="font-black text-lg text-[#4A2511] flex items-center gap-2">
              <ShoppingBag size={20} className="text-[#C87D1E]" /> Tu Pedido
            </h2>
            <span className="px-2.5 py-0.5 rounded-full bg-[#FAF3E8] text-[#4A2511] text-xs font-black">
              {cart.reduce((s, c) => s + c.quantity, 0)} items
            </span>
          </div>

          {orderSuccess && (
            <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-bold flex items-start gap-2">
              <CheckCircle2 size={18} className="text-emerald-600 shrink-0 mt-0.5" />
              <div>
                <p>¡Pedido #{orderSuccess} enviado a cocina!</p>
                <p className="font-medium text-emerald-700 mt-0.5">
                  Lo estamos preparando recién hecho.
                </p>
              </div>
            </div>
          )}

          {cart.length === 0 ? (
            <div className="py-8 text-center text-xs text-[#6B4F3B]">
              <Coffee size={32} className="mx-auto text-[#EADBC8] mb-2" />
              Selecciona tus combos o bebidas para armar tu pedido.
            </div>
          ) : (
            <div className="space-y-2.5 max-h-64 overflow-y-auto pr-1">
              {cart.map(c => (
                <div
                  key={c.id}
                  className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-[#FAF3E8]/70 border border-[#EADBC8]"
                >
                  <div className="min-w-0 flex-1">
                    <p className="font-bold text-xs text-[#1E140E] truncate">{c.name}</p>
                    <p className="text-[11px] font-black text-[#C87D1E]">
                      ${(c.price * c.quantity).toFixed(2)}
                    </p>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => updateQty(c.id, -1)}
                      className="p-1 bg-white rounded-lg border border-[#EADBC8] hover:bg-slate-100"
                    >
                      <Minus size={12} />
                    </button>
                    <span className="w-6 text-center text-xs font-black">{c.quantity}</span>
                    <button
                      type="button"
                      onClick={() => updateQty(c.id, 1)}
                      className="p-1 bg-white rounded-lg border border-[#EADBC8] hover:bg-slate-100"
                    >
                      <Plus size={12} />
                    </button>
                    <button
                      type="button"
                      onClick={() => updateQty(c.id, -c.quantity)}
                      className="p-1 text-rose-500 hover:bg-rose-50 rounded-lg ml-1"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Datos del cliente y modalidad */}
          <div className="space-y-2.5 pt-2 border-t border-[#EADBC8]">
            <input
              type="text"
              value={customerName}
              onChange={e => setCustomerName(e.target.value)}
              placeholder="Tu nombre *"
              className="w-full px-3 py-2 rounded-xl border border-[#EADBC8] text-xs font-bold outline-none focus:border-[#4A2511]"
            />
            <input
              type="tel"
              value={customerPhone}
              onChange={e => setCustomerPhone(e.target.value)}
              placeholder="Tu WhatsApp (opcional)"
              className="w-full px-3 py-2 rounded-xl border border-[#EADBC8] text-xs outline-none focus:border-[#4A2511]"
            />
            <select
              value={deliveryMode}
              onChange={e => setDeliveryMode(e.target.value as any)}
              className="w-full px-3 py-2 rounded-xl border border-[#EADBC8] text-xs font-bold bg-white outline-none focus:border-[#4A2511]"
            >
              <option value="tianguis_local">🏪 Recoger en Local #26 (Frente Pasillo 7)</option>
              <option value="tianguis_pasillo">🚶 Llevar a mi Local / Pasillo en Texticuitzeo</option>
              <option value="dark_kitchen">🛵 Envío Dark Kitchen</option>
            </select>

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
                className="w-full px-3 py-2 rounded-xl border border-[#EADBC8] text-xs outline-none focus:border-[#4A2511]"
              />
            )}
          </div>

          <div className="flex items-center justify-between pt-2 border-t border-[#EADBC8]">
            <span className="text-xs font-black uppercase text-[#6B4F3B]">Total</span>
            <span className="text-xl font-black text-[#4A2511]">${cartTotal.toFixed(2)} MXN</span>
          </div>

          <div className="space-y-2">
            <button
              type="button"
              disabled={cart.length === 0 || submitting}
              onClick={() => handleSubmitOrder(false)}
              className="w-full py-3 bg-[#4A2511] hover:bg-[#361A0B] text-white font-black text-xs rounded-xl flex items-center justify-center gap-2 disabled:opacity-40 cursor-pointer"
            >
              <Send size={14} /> Enviar Pedido a Cocina
            </button>
            <button
              type="button"
              disabled={cart.length === 0 || submitting}
              onClick={() => handleSubmitOrder(true)}
              className="w-full py-3 bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs rounded-xl flex items-center justify-center gap-2 disabled:opacity-40 cursor-pointer"
            >
              <MessageCircle size={15} /> Pedir por WhatsApp
            </button>
          </div>
        </aside>
      </main>
    </div>
  )
}
