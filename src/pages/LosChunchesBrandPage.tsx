import { useState, useEffect, useMemo, useCallback } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ShoppingCart, Search, MessageCircle, Plus, Minus, Package, Trash2, X, MapPin, ArrowUpRight } from 'lucide-react'
import supabaseService from '@/services/supabaseService'
import { useAppStore } from '@/store/appStore'
import { Product } from '@/types'

interface CartItem {
  product: Product
  quantity: number
}

const LOS_CHUNCHES_ORG_ID = 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d'
const WHATSAPP_NUMBER = '524431244490'
const CART_STORAGE_KEY = 'loschunches_cart_v1'
const TIKTOK_URL = 'https://www.tiktok.com/@los.chunches.de.c'

const STORE_ADDRESS = 'Lago de Chapala 131, Col. Ventura Puente, 58020 Morelia, Mich.'
const STORE_MAPS_URL = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(STORE_ADDRESS)}`
const STORE_HOURS = [
  { days: 'Lunes a sábado', hours: '9:00 a 19:00' },
  { days: 'Domingo', hours: '8:00 a 14:00' }
]

const whatsappLink = (message: string) => `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(message)}`

const priceFormat = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' })
const formatPrice = (value: number) => priceFormat.format(value)

// Solo se muestra una foto si el producto tiene una propia. Nunca se sustituye por fotos ajenas.
function getRealPhoto(product: Product): string | null {
  const url = product.imageUrl
  if (!url) return null
  if (url.includes('los_chunches.jpeg') || url.toLowerCase().includes('logo')) return null
  return url
}

// Máximo que se puede pedir de un producto (según inventario, si lo controla)
function getMaxQuantity(product: Product): number {
  if (product.hasInventory && typeof product.currentStock === 'number') {
    return Math.max(0, product.currentStock)
  }
  return Number.POSITIVE_INFINITY
}

// El catálogo trae categorías con mayúsculas inconsistentes ("COCINA", "cocina"): se agrupan sin distinguirlas
const categoryKey = (value?: string) => (value || '').trim().toLowerCase()
const categoryLabel = (value: string) => {
  const t = value.trim().toLowerCase()
  return t.charAt(0).toUpperCase() + t.slice(1)
}

// Nombres en MAYÚSCULAS del catálogo se muestran en formato de título legible
const displayName = (name: string) => {
  const n = name.trim()
  if (n !== n.toUpperCase()) return n
  return n.toLowerCase().replace(/(^|\s)\S/g, (c) => c.toUpperCase())
}

function loadStoredCart(): CartItem[] {
  try {
    const raw = localStorage.getItem(CART_STORAGE_KEY)
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

export default function LosChunchesBrandPage() {
  const { currentUser } = useAppStore()
  const navigate = useNavigate()

  useEffect(() => {
    if (currentUser) {
      const adminRoles = ['admin', 'owner', 'superadmin', 'manager']
      const target = adminRoles.includes(currentUser.role) ? '/admin' : '/pos'
      navigate(target, { replace: true })
    }
  }, [currentUser, navigate])

  const [products, setProducts] = useState<Product[]>([])
  const [loading, setLoading] = useState(true)
  const [loadFailed, setLoadFailed] = useState(false)
  const [searchTerm, setSearchTerm] = useState('')
  const [selectedCategory, setSelectedCategory] = useState<string>('Todos')
  const [cart, setCart] = useState<CartItem[]>(loadStoredCart)
  const [showCartModal, setShowCartModal] = useState(false)
  const [toast, setToast] = useState<string | null>(null)

  useEffect(() => {
    async function loadProducts() {
      try {
        setLoading(true)
        const fetched = await supabaseService.getPublicProducts(LOS_CHUNCHES_ORG_ID)
        setProducts(fetched || [])
        setLoadFailed(!fetched || fetched.length === 0)
      } catch (err) {
        console.warn('No se pudo cargar el catálogo de Los Chunches:', err)
        setProducts([])
        setLoadFailed(true)
      } finally {
        setLoading(false)
      }
    }
    loadProducts()
  }, [])

  // Reconciliar la bolsa guardada con el catálogo vigente (precio, stock, productos retirados)
  useEffect(() => {
    if (loading || products.length === 0) return
    setCart((prev) =>
      prev
        .map((item) => {
          const fresh = products.find((p) => p.id === item.product.id)
          if (!fresh) return null
          const quantity = Math.min(item.quantity, getMaxQuantity(fresh))
          return quantity > 0 ? { product: fresh, quantity } : null
        })
        .filter(Boolean) as CartItem[]
    )
  }, [loading, products])

  useEffect(() => {
    try {
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart))
    } catch {
      /* almacenamiento no disponible */
    }
  }, [cart])

  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(null), 2400)
    return () => clearTimeout(timer)
  }, [toast])

  const closeCart = useCallback(() => setShowCartModal(false), [])
  useEffect(() => {
    if (!showCartModal) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && closeCart()
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [showCartModal, closeCart])

  // Categorías reales según el catálogo cargado
  const categories = useMemo(() => {
    const unique = Array.from(new Set(products.map((p) => categoryKey(p.category)).filter(Boolean)))
    return ['Todos', ...unique.sort((a, b) => a.localeCompare(b, 'es'))]
  }, [products])

  const filteredProducts = products.filter((p) => {
    const term = searchTerm.toLowerCase()
    const matchesSearch =
      p.name.toLowerCase().includes(term) || (p.description && p.description.toLowerCase().includes(term))
    const matchesCat = selectedCategory === 'Todos' || categoryKey(p.category) === selectedCategory
    return matchesSearch && matchesCat
  })

  const addToCart = (product: Product) => {
    const max = getMaxQuantity(product)
    const existing = cart.find((item) => item.product.id === product.id)
    const current = existing ? existing.quantity : 0
    if (current >= max) {
      setToast(`Solo hay ${max} pieza${max === 1 ? '' : 's'} de ${displayName(product.name)}`)
      return
    }
    setCart(
      existing
        ? cart.map((item) => (item.product.id === product.id ? { ...item, quantity: item.quantity + 1 } : item))
        : [...cart, { product, quantity: 1 }]
    )
    setToast(`Agregado a tu bolsa: ${displayName(product.name)}`)
  }

  const updateQuantity = (productId: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((item) => {
          if (item.product.id !== productId) return item
          const newQty = Math.min(item.quantity + delta, getMaxQuantity(item.product))
          return newQty > 0 ? { ...item, quantity: newQty } : null
        })
        .filter(Boolean) as CartItem[]
    )
  }

  const cartTotal = cart.reduce((sum, item) => sum + item.product.price * item.quantity, 0)
  const cartItemsCount = cart.reduce((sum, item) => sum + item.quantity, 0)

  const handleSendWhatsAppOrder = () => {
    if (cart.length === 0) return
    const lines = cart.map(
      (item) => `• ${item.quantity}x ${displayName(item.product.name)} (${formatPrice(item.product.price * item.quantity)})`
    )
    const message = `¡Hola Los Chunches de Cons! Me interesa el siguiente pedido:\n\n${lines.join(
      '\n'
    )}\n\n*Total aproximado: ${formatPrice(cartTotal)} MXN*\n¿Está disponible? ¿Aceptan envío a mi domicilio? ¡Gracias!`
    window.open(whatsappLink(message), '_blank', 'noopener')
  }

  const generalWhatsApp = whatsappLink('¡Hola Los Chunches de Cons! Quiero saber qué mercancía tienen disponible.')

  return (
    <div className="min-h-screen bg-[#FAF6F3] text-[#2B2126] font-['Outfit',sans-serif] selection:bg-[#B4506C] selection:text-white pb-28 sm:pb-16">
      {/* CINTA SUPERIOR DISCRETA */}
      <div className="bg-[#2B2126] text-[#FAF6F3] text-[11px] sm:text-xs font-medium tracking-[0.16em] uppercase text-center py-2 px-4">
        Target · CVS · JCPenney · Saldos originales en Morelia
      </div>

      {/* HEADER EDITORIAL */}
      <header className="sticky top-0 z-40 bg-[#FAF6F3]/95 backdrop-blur-md border-b border-[#E8DCE0]">
        <div className="max-w-7xl mx-auto px-4 sm:px-8 h-16 sm:h-20 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-full overflow-hidden border border-[#E8DCE0] bg-white flex-shrink-0">
              <img src="/images/los_chunches.jpeg" alt="Logotipo Los Chunches de Cons" className="w-full h-full object-cover" />
            </div>
            <h1 className="text-base sm:text-xl font-semibold tracking-tight text-[#2B2126] leading-tight">
              Los Chunches{' '}
              <span className="text-[#A64862] font-normal">de Cons</span>
            </h1>
          </div>

          <button
            onClick={() => setShowCartModal(true)}
            className="relative min-h-11 px-4 bg-white hover:bg-[#F4E4E8]/60 border border-[#E8DCE0] text-[#2B2126] rounded-full font-medium text-sm transition-colors flex items-center gap-2 flex-shrink-0"
            aria-label={`Abrir mi bolsa, ${cartItemsCount} artículos`}
          >
            <ShoppingCart size={17} className="text-[#A64862]" />
            <span>Mi Bolsa</span>
            {cartItemsCount > 0 && (
              <span className="bg-[#B4506C] text-white text-xs min-w-5 h-5 px-1.5 rounded-full flex items-center justify-center font-semibold tabular-nums">
                {cartItemsCount}
              </span>
            )}
          </button>
        </div>
      </header>

      {/* HERO DE CAMPAÑA */}
      <section className="max-w-7xl mx-auto px-4 sm:px-8 pt-8 pb-6 sm:pt-12 sm:pb-8">
        <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-6 border-b border-[#E6DAD3] pb-8 sm:pb-10">
          <div className="max-w-2xl">
            <h2 className="text-[28px] sm:text-5xl font-semibold tracking-[-0.02em] text-[#2B2126] leading-[1.08] text-balance">
              Mercancía americana seleccionada, hasta{' '}
              <span className="text-[#A64862]">60% menos</span> frente a precio de lista.
            </h2>
            <p className="mt-3 text-sm sm:text-base text-[#6B5A60] leading-relaxed max-w-xl">
              Blancos, hogar, belleza, decoración, herramientas y muebles de tiendas en Estados Unidos. Arma tu bolsa y confirma disponibilidad directo por WhatsApp.
            </p>
          </div>
          <div className="flex items-center gap-3 flex-shrink-0">
            <a
              href={TIKTOK_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-11 items-center gap-1.5 px-4 rounded-full border border-[#E8DCE0] bg-white hover:bg-[#F4E4E8]/50 text-sm font-medium text-[#2B2126] transition-colors"
            >
              Ver lotes en TikTok
              <ArrowUpRight size={15} className="text-[#A64862]" aria-hidden="true" />
            </a>
          </div>
        </div>
      </section>

      {/* CATÁLOGO Y FILTROS */}
      <section className="max-w-7xl mx-auto px-4 sm:px-8">
        <div className="flex items-end justify-between gap-3 mb-4">
          <h2 className="text-lg sm:text-xl font-semibold tracking-tight text-[#2B2126]">Catálogo</h2>
          {!loading && !loadFailed && (
            <p className="text-xs sm:text-sm font-medium text-[#6B5A60] tabular-nums">
              {filteredProducts.length} {filteredProducts.length === 1 ? 'artículo' : 'artículos'}
            </p>
          )}
        </div>
        <div className="mb-6 space-y-3 sm:space-y-0 sm:flex sm:items-center sm:gap-4 sm:justify-between">
          <div className="relative w-full sm:w-80 flex-shrink-0">
            <Search size={17} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#6B5A60]" aria-hidden="true" />
            <input
              type="search"
              aria-label="Buscar artículos"
              placeholder="Buscar artículo o marca..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full min-h-11 pl-10 pr-4 bg-white border border-[#E8DCE0] rounded-full text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-[#B4506C]/25 focus:border-[#B4506C] text-[#2B2126] placeholder-[#6B5A60] transition-colors"
            />
          </div>

          <div className="flex items-center gap-2 overflow-x-auto w-full sm:w-auto sm:flex-wrap sm:justify-end sm:overflow-visible pb-1 sm:pb-0 scrollbar-none" role="group" aria-label="Categorías">
            {categories.map((cat) => (
              <button
                key={cat}
                onClick={() => setSelectedCategory(cat)}
                aria-pressed={selectedCategory === cat}
                className={`min-h-11 px-4 rounded-full text-sm font-medium transition-colors whitespace-nowrap ${
                  selectedCategory === cat
                    ? 'bg-[#B4506C] text-white'
                    : 'bg-white text-[#6B5A60] hover:text-[#2B2126] border border-[#E8DCE0]'
                }`}
              >
                {cat === 'Todos' ? cat : categoryLabel(cat)}
              </button>
            ))}
          </div>
        </div>

        {loading ? (
          <div className="text-center py-20" role="status">
            <div className="w-9 h-9 border-2 border-[#B4506C] border-t-transparent rounded-full animate-spin mx-auto mb-3" />
            <p className="text-sm font-medium text-[#6B5A60]">Cargando catálogo...</p>
          </div>
        ) : loadFailed ? (
          <div className="text-center py-14 bg-white rounded-2xl border border-[#E8DCE0] p-8 max-w-xl mx-auto">
            <Package size={40} className="text-[#6B5A60] mx-auto mb-3" aria-hidden="true" />
            <h3 className="text-lg font-semibold text-[#2B2126]">Estamos actualizando el catálogo</h3>
            <p className="text-sm text-[#6B5A60] mt-1">
              Escríbenos por WhatsApp y te mostramos lo que acaba de llegar.
            </p>
            <a
              href={generalWhatsApp}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-5 inline-flex min-h-11 items-center gap-2 px-6 bg-[#2F7D5B] hover:bg-[#26684B] text-white font-medium rounded-full text-sm transition-colors"
            >
              <MessageCircle size={17} /> Escribir por WhatsApp
            </a>
          </div>
        ) : filteredProducts.length === 0 ? (
          <div className="text-center py-14 bg-white rounded-2xl border border-[#E8DCE0] p-8">
            <Package size={40} className="text-[#6B5A60] mx-auto mb-3" aria-hidden="true" />
            <h3 className="text-base font-semibold text-[#2B2126]">No encontramos coincidencias</h3>
            <p className="text-sm text-[#6B5A60] mt-1">Intenta con otro término o selecciona &quot;Todos&quot;.</p>
          </div>
        ) : (
          <ul className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-x-4 gap-y-8 sm:gap-x-6 sm:gap-y-10">
            {filteredProducts.map((p) => {
              const photo = getRealPhoto(p)
              const max = getMaxQuantity(p)
              const soldOut = max <= 0
              const inCart = cart.find((item) => item.product.id === p.id)?.quantity ?? 0
              return (
                <li key={p.id} className="group flex flex-col">
                  <div className="relative aspect-square rounded-2xl bg-[#F1EAE4] overflow-hidden p-3">
                    {photo ? (
                      <img
                        src={photo}
                        alt={displayName(p.name)}
                        loading="lazy"
                        className="w-full h-full object-contain transition-transform duration-500 ease-out group-hover:scale-[1.03]"
                      />
                    ) : (
                      <div className="w-full h-full flex flex-col items-center justify-center gap-2.5">
                        <img
                          src="/images/los_chunches.jpeg"
                          alt=""
                          aria-hidden="true"
                          loading="lazy"
                          decoding="async"
                          className="w-24 h-24 sm:w-28 sm:h-28 rounded-full object-cover ring-1 ring-[#2B2126]/10"
                        />
                        <span className="text-xs font-medium text-[#6B5A60]">Foto próximamente</span>
                      </div>
                    )}
                    {!soldOut && typeof p.currentStock === 'number' && p.hasInventory && p.currentStock <= 5 && (
                      <div className="absolute top-2.5 left-2.5 bg-white/95 text-[#2B2126] px-2.5 py-1 rounded-full text-[11px] font-semibold border border-[#2B2126]/10">
                        {p.currentStock === 1 ? 'Queda 1' : `Quedan ${p.currentStock}`}
                      </div>
                    )}
                  </div>

                  <div className="pt-3 flex-1 flex flex-col justify-between gap-3">
                    <div>
                      {p.category && (
                        <p className="text-[10px] sm:text-[11px] font-medium text-[#6B5A60] uppercase tracking-[0.14em]">
                          {categoryLabel(p.category)}
                        </p>
                      )}
                      <h3 className="mt-1 font-medium text-sm sm:text-[15px] text-[#2B2126] line-clamp-2 text-balance leading-snug">
                        {displayName(p.name)}
                      </h3>
                    </div>

                    <div className="space-y-3">
                      <p className="text-base sm:text-lg font-semibold text-[#2B2126] tabular-nums">
                        {formatPrice(Number(p.price))}
                      </p>
                      <button
                        onClick={() => addToCart(p)}
                        disabled={soldOut}
                        className={`w-full min-h-11 rounded-full text-sm font-medium flex items-center justify-center gap-1.5 transition-colors active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B4506C]/50 focus-visible:ring-offset-2 focus-visible:ring-offset-[#FAF6F3] ${
                          soldOut
                            ? 'bg-[#F1EAE4] text-[#6B5A60] cursor-not-allowed'
                            : inCart > 0
                              ? 'bg-[#B4506C] hover:bg-[#A64862] text-white border border-[#B4506C]'
                              : 'border border-[#2B2126]/25 text-[#2B2126] hover:bg-[#2B2126] hover:border-[#2B2126] hover:text-[#FAF6F3]'
                        }`}
                      >
                        <Plus size={15} aria-hidden="true" />
                        {soldOut ? 'Agotado' : inCart > 0 ? `En bolsa (${inCart})` : 'Agregar'}
                      </button>
                    </div>
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </section>

      {/* AVISO DE AGREGADO */}
      <div aria-live="polite" className="fixed left-0 right-0 bottom-24 z-50 flex justify-center px-4 pointer-events-none">
        {toast && (
          <div className="bg-[#2B2126] text-[#FAF6F3] text-sm font-medium px-4 py-2.5 rounded-full max-w-sm text-center shadow-sm">
            {toast}
          </div>
        )}
      </div>

      {/* BARRA INFERIOR MÓVIL: bolsa o WhatsApp */}
      <div className="fixed bottom-0 inset-x-0 z-40 p-3 bg-[#FAF6F3]/95 backdrop-blur-md border-t border-[#E8DCE0] sm:hidden">
        {cartItemsCount > 0 ? (
          <button
            onClick={() => setShowCartModal(true)}
            className="w-full min-h-12 bg-[#B4506C] hover:bg-[#A64862] text-white font-medium rounded-full flex items-center justify-between px-5 text-sm transition-colors"
          >
            <span className="flex items-center gap-2"><ShoppingCart size={17} /> Ver mi bolsa ({cartItemsCount})</span>
            <span className="tabular-nums font-semibold">{formatPrice(cartTotal)}</span>
          </button>
        ) : (
          <a
            href={generalWhatsApp}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full min-h-12 bg-[#2F7D5B] hover:bg-[#26684B] text-white font-medium rounded-full flex items-center justify-center gap-2 text-sm transition-colors"
          >
            <MessageCircle size={17} /> Escríbenos por WhatsApp
          </a>
        )}
      </div>

      {/* BOLSA */}
      {showCartModal && (
        <div
          className="fixed inset-0 z-50 bg-[#2B2126]/40 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={closeCart}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="bolsa-titulo"
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-t-2xl sm:rounded-2xl max-w-md w-full p-5 sm:p-6 border border-[#E8DCE0] max-h-[88vh] flex flex-col"
          >
            <div className="flex items-center justify-between pb-4 border-b border-[#E8DCE0]">
              <div className="flex items-center gap-2">
                <ShoppingCart className="text-[#A64862]" size={19} aria-hidden="true" />
                <h2 id="bolsa-titulo" className="text-lg font-semibold text-[#2B2126]">Mi Bolsa de Pedido</h2>
              </div>
              <button
                onClick={closeCart}
                autoFocus
                className="min-h-11 min-w-11 flex items-center justify-center text-[#6B5A60] hover:text-[#2B2126] rounded-full"
                aria-label="Cerrar bolsa"
              >
                <X size={20} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto py-4 space-y-3">
              {cart.length === 0 ? (
                <div className="text-center py-10">
                  <ShoppingCart size={34} className="text-[#6B5A60]/50 mx-auto mb-2" aria-hidden="true" />
                  <p className="text-sm font-medium text-[#6B5A60]">Tu bolsa está vacía</p>
                </div>
              ) : (
                cart.map((item) => (
                  <div key={item.product.id} className="flex items-center justify-between gap-3 p-3 bg-[#FAF6F3] rounded-xl border border-[#E8DCE0]">
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-[#2B2126] line-clamp-2">{displayName(item.product.name)}</p>
                      <p className="text-sm text-[#A64862] font-semibold tabular-nums mt-0.5">{formatPrice(item.product.price * item.quantity)}</p>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => updateQuantity(item.product.id, -1)}
                        className="w-11 h-11 rounded-lg bg-white text-[#2B2126] hover:bg-[#F4E4E8]/60 border border-[#E8DCE0] flex items-center justify-center"
                        aria-label={`Quitar una pieza de ${displayName(item.product.name)}`}
                      >
                        <Minus size={15} />
                      </button>
                      <span className="text-sm font-semibold text-[#2B2126] w-7 text-center tabular-nums">{item.quantity}</span>
                      <button
                        onClick={() => updateQuantity(item.product.id, 1)}
                        disabled={item.quantity >= getMaxQuantity(item.product)}
                        className="w-11 h-11 rounded-lg bg-white text-[#2B2126] hover:bg-[#F4E4E8]/60 disabled:opacity-40 border border-[#E8DCE0] flex items-center justify-center"
                        aria-label={`Agregar una pieza de ${displayName(item.product.name)}`}
                      >
                        <Plus size={15} />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>

            {cart.length > 0 && (
              <div className="pt-4 border-t border-[#E8DCE0] space-y-3">
                <div className="flex items-center justify-between font-semibold text-[#2B2126]">
                  <span className="text-base">Total aproximado</span>
                  <span className="text-2xl text-[#A64862] tabular-nums">{formatPrice(cartTotal)}</span>
                </div>
                <button
                  onClick={handleSendWhatsAppOrder}
                  className="w-full min-h-12 bg-[#2F7D5B] hover:bg-[#26684B] text-white font-medium rounded-full flex items-center justify-center gap-2 text-base transition-colors"
                >
                  <MessageCircle size={19} />
                  Solicitar pedido por WhatsApp
                </button>
                <button
                  onClick={() => setCart([])}
                  className="w-full min-h-11 text-[#6B5A60] hover:text-[#2B2126] text-sm font-medium flex items-center justify-center gap-1.5"
                >
                  <Trash2 size={15} /> Vaciar bolsa
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* FOOTER */}
      <footer className="mt-16 border-t border-[#E9DDD6] bg-[#F4EEE9] py-10 px-4">
        <div className="max-w-7xl mx-auto flex flex-col md:flex-row md:items-start md:justify-between gap-8 text-center md:text-left">
          <div className="space-y-3">
            <p className="font-semibold text-[#2B2126] text-base">
              Los Chunches <span className="text-[#A64862]">de Cons</span>
            </p>
            <address className="not-italic text-sm text-[#6B5A60] space-y-1">
              <p>
                <a
                  href={STORE_MAPS_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-11 items-center gap-1.5 font-medium text-[#2B2126] underline underline-offset-4 decoration-[#E8DCE0] hover:decoration-[#B4506C]"
                >
                  <MapPin size={16} className="text-[#A64862] flex-shrink-0" aria-hidden="true" />
                  {STORE_ADDRESS}
                </a>
              </p>
              {STORE_HOURS.map((h) => (
                <p key={h.days}>
                  <span className="font-medium text-[#2B2126]">{h.days}:</span> {h.hours}
                </p>
              ))}
            </address>
          </div>

          <div className="flex flex-col items-center md:items-end gap-3">
            <a
              href={generalWhatsApp}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-11 items-center gap-2 px-5 bg-[#2F7D5B] hover:bg-[#26684B] text-white font-medium rounded-full text-sm transition-colors"
            >
              <MessageCircle size={17} /> Tel / WhatsApp: (443) 124-4490
            </a>
            <p className="text-xs text-[#6B5A60]">
              © {new Date().getFullYear()} Los Chunches de Cons · Powered by Reisbloc ·{' '}
              <Link to="/login?brand=loschunches" className="inline-flex min-h-11 items-center underline underline-offset-2 hover:text-[#2B2126]">
                Acceso colaboradores
              </Link>
            </p>
          </div>
        </div>
      </footer>
    </div>
  )
}
