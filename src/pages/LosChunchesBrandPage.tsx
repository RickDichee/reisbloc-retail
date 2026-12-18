import { useState, useEffect, useMemo, useCallback } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ShoppingCart, Search, MessageCircle, Plus, Minus, Package, Trash2, X, MapPin } from 'lucide-react'
import supabaseService from '@/services/supabaseService'
import { useAppStore } from '@/store/appStore'
import { Product } from '@/types'

interface CartItem {
  product: Product
  quantity: number
}

const LOS_CHUNCHES_ORG_ID = 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d'
const WHATSAPP_NUMBER = '524431244490'
const TIKTOK_URL = 'https://www.tiktok.com/@los.chunches.de.c'
const DISPLAY_FONT = { fontFamily: "'Lilita One', 'Outfit', sans-serif" }
// Etiqueta de precio estilo liquidación: muesca a la izquierda
const PRICE_TAG_SHAPE = { clipPath: 'polygon(14px 0, 100% 0, 100% 100%, 14px 100%, 0 50%)' }

const STORE_ADDRESS = 'Lago de Chapala 131, Col. Ventura Puente, 58020 Morelia, Mich.'
const STORE_MAPS_URL = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(STORE_ADDRESS)}`
const STORE_HOURS = [
  { days: 'Lunes a sábado', hours: '9:00 a 19:00' },
  { days: 'Domingo', hours: '8:00 a 14:00' }
]
const CART_STORAGE_KEY = 'loschunches_cart_v1'

const whatsappLink = (message: string) => `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(message)}`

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

// Nombres en MAYÚSCULAS del catálogo se muestran en formato de título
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
      setToast(`Solo hay ${max} pieza${max === 1 ? '' : 's'} de ${product.name}`)
      return
    }
    setCart(
      existing
        ? cart.map((item) => (item.product.id === product.id ? { ...item, quantity: item.quantity + 1 } : item))
        : [...cart, { product, quantity: 1 }]
    )
    setToast(`Agregado a tu bolsa: ${product.name}`)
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
      (item) => `• ${item.quantity}x ${item.product.name} ($${(item.product.price * item.quantity).toFixed(2)})`
    )
    const message = `¡Hola Los Chunches de Cons! 🎀 Me interesa el siguiente pedido:\n\n${lines.join(
      '\n'
    )}\n\n*Total aproximado: $${cartTotal.toFixed(2)} MXN*\n¿Está disponible? ¿Aceptan envío a mi domicilio? ¡Gracias!`
    window.open(whatsappLink(message), '_blank', 'noopener')
  }

  const generalWhatsApp = whatsappLink('¡Hola Los Chunches de Cons! Quiero saber qué mercancía tienen disponible.')

  return (
    <div className="min-h-screen bg-[#FDF8FA] text-slate-800 font-['Outfit',sans-serif] selection:bg-[#C83E74] selection:text-white pb-28">
      {/* HEADER */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b-2 border-[#F3DFEA]">
        <div className="max-w-7xl mx-auto px-4 sm:px-8 h-16 sm:h-20 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-full overflow-hidden border-2 border-[#C83E74] bg-white flex-shrink-0">
              <img src="/images/los_chunches.jpeg" alt="Logotipo Los Chunches de Cons" className="w-full h-full object-cover" />
            </div>
            <h1 style={DISPLAY_FONT} className="text-xl sm:text-3xl tracking-wide text-[#C83E74] uppercase leading-none">
              Los Chunches{' '}
              <span className="text-slate-900 font-['Pacifico','Dancing_Script',cursive] capitalize text-xl sm:text-3xl font-bold">
                de Cons
              </span>
            </h1>
          </div>

          <button
            onClick={() => setShowCartModal(true)}
            className="relative min-h-11 px-4 bg-[#FDF8FA] hover:bg-[#F3DFEA]/60 border border-[#F3DFEA] text-slate-800 rounded-2xl font-bold text-sm transition-colors flex items-center gap-2 flex-shrink-0"
            aria-label={`Abrir mi bolsa, ${cartItemsCount} artículos`}
          >
            <ShoppingCart size={18} className="text-[#C83E74]" />
            <span>Mi Bolsa</span>
            {cartItemsCount > 0 && (
              <span className="bg-[#C83E74] text-white text-xs min-w-5 h-5 px-1 rounded-full flex items-center justify-center font-bold">
                {cartItemsCount}
              </span>
            )}
          </button>
        </div>
      </header>

      {/* CINTA DE IDENTIDAD (única mención de marcas) */}
      <div className="bg-[#C83E74] text-white text-xs sm:text-sm font-black tracking-[0.14em] uppercase text-center py-2.5 px-4">
        Mercancía americana e importada · Target · CVS · JCP · Saldos originales
      </div>

      {/* INTRO */}
      <section className="px-4 pt-8 pb-5 sm:pt-12 max-w-3xl mx-auto text-center">
        <h2 style={DISPLAY_FONT} className="text-3xl sm:text-5xl text-[#2B4882] leading-tight tracking-wide text-balance">
          Mercancía americana a precio de liquidación
        </h2>
        <p className="mt-3 text-base sm:text-lg text-slate-700 font-medium leading-relaxed">
          Blancos, hogar, belleza, decoración, herramientas y muebles de las mejores tiendas americanas con hasta{' '}
          <span className="font-black text-[#C83E74]">60% de descuento</span> frente a su precio de lista. Pedidos directo por WhatsApp.
        </p>
      </section>

      {/* CATÁLOGO */}
      <section className="max-w-7xl mx-auto px-4 sm:px-8">
        <div className="bg-white rounded-2xl p-4 border border-[#F3DFEA] mb-6 space-y-3 sm:space-y-0 sm:flex sm:items-center sm:gap-4 sm:justify-between">
          <div className="relative w-full sm:w-80 flex-shrink-0">
            <Search size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-500" aria-hidden="true" />
            <input
              type="search"
              aria-label="Buscar artículos"
              placeholder="Buscar artículo..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full min-h-11 pl-11 pr-4 bg-stone-50 border border-stone-300 rounded-xl text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-[#C83E74]/30 focus:border-[#C83E74] text-slate-800 placeholder-slate-500"
            />
          </div>

          <div className="flex items-center gap-2 overflow-x-auto w-full sm:w-auto pb-1 sm:pb-0 scrollbar-none" role="group" aria-label="Categorías">
            {categories.map((cat) => (
              <button
                key={cat}
                onClick={() => setSelectedCategory(cat)}
                aria-pressed={selectedCategory === cat}
                className={`min-h-11 px-4 rounded-xl text-sm font-bold transition-colors whitespace-nowrap ${
                  selectedCategory === cat
                    ? 'bg-[#C83E74] text-white'
                    : 'bg-stone-50 text-slate-700 hover:bg-stone-100 border border-stone-200'
                }`}
              >
                {cat === 'Todos' ? cat : categoryLabel(cat)}
              </button>
            ))}
          </div>
        </div>

        {loading ? (
          <div className="text-center py-20" role="status">
            <div className="w-10 h-10 border-4 border-[#C83E74] border-t-transparent rounded-full animate-spin mx-auto mb-3" />
            <p className="text-sm font-semibold text-slate-600">Cargando productos...</p>
          </div>
        ) : loadFailed ? (
          <div className="text-center py-14 bg-white rounded-2xl border border-[#F3DFEA] p-8 max-w-xl mx-auto">
            <Package size={44} className="text-slate-400 mx-auto mb-3" aria-hidden="true" />
            <h2 className="text-lg font-bold text-slate-900">Estamos actualizando el catálogo</h2>
            <p className="text-sm text-slate-600 mt-1">
              Escríbenos por WhatsApp y te decimos qué mercancía tenemos hoy.
            </p>
            <a
              href={generalWhatsApp}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-5 inline-flex min-h-11 items-center gap-2 px-6 bg-[#1FA855] hover:bg-[#188a45] text-white font-bold rounded-2xl text-sm"
            >
              <MessageCircle size={18} /> Escribir por WhatsApp
            </a>
          </div>
        ) : filteredProducts.length === 0 ? (
          <div className="text-center py-14 bg-white rounded-2xl border border-[#F3DFEA] p-8">
            <Package size={44} className="text-slate-400 mx-auto mb-3" aria-hidden="true" />
            <h2 className="text-base font-bold text-slate-800">No encontramos coincidencias</h2>
            <p className="text-sm text-slate-600 mt-1">Intenta con otro término o selecciona &quot;Todos&quot;.</p>
          </div>
        ) : (
          <ul className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-6">
            {filteredProducts.map((p) => {
              const photo = getRealPhoto(p)
              const max = getMaxQuantity(p)
              const soldOut = max <= 0
              const inCart = cart.find((item) => item.product.id === p.id)?.quantity ?? 0
              return (
                <li
                  key={p.id}
                  className="bg-white rounded-xl overflow-hidden border-2 border-[#EBC9D9] flex flex-col"
                >
                  <div className="relative aspect-square bg-stone-100 overflow-hidden">
                    {photo ? (
                      <img src={photo} alt={p.name} loading="lazy" className="w-full h-full object-cover" />
                    ) : (
                      <div className="w-full h-full flex flex-col items-center justify-center gap-2 text-slate-500 bg-[#F8EEF3]">
                        <Package size={32} aria-hidden="true" />
                        <span className="text-sm font-semibold">Foto próximamente</span>
                      </div>
                    )}
                    {!soldOut && typeof p.currentStock === 'number' && p.hasInventory && p.currentStock <= 5 && (
                      <div className="absolute bottom-2 left-2 bg-slate-900 text-white px-2.5 py-1 rounded-full text-xs font-bold">
                        Últimas {p.currentStock}
                      </div>
                    )}
                  </div>

                  <div className="p-3 sm:p-4 flex-1 flex flex-col justify-between gap-3">
                    <div>
                      {p.category && <p className="text-xs font-semibold text-slate-600 uppercase tracking-wide">{categoryLabel(p.category)}</p>}
                      <h3 className="font-bold text-sm sm:text-base text-slate-900 line-clamp-2 mt-0.5">{displayName(p.name)}</h3>
                    </div>

                    <div>
                      <p
                        style={{ ...DISPLAY_FONT, ...PRICE_TAG_SHAPE }}
                        className="inline-block bg-[#FFD54A] text-[#1F2F55] text-2xl sm:text-3xl leading-none tabular-nums pl-5 pr-3 py-1.5"
                        aria-label={`Precio ${Number(p.price).toFixed(2)} pesos`}
                      >
                        ${Number(p.price).toFixed(2)}
                      </p>
                      <button
                        onClick={() => addToCart(p)}
                        disabled={soldOut}
                        className="mt-2 w-full min-h-11 bg-[#C83E74] hover:bg-[#AD2E60] disabled:bg-stone-300 disabled:text-slate-600 text-white rounded-xl text-sm font-bold flex items-center justify-center gap-1.5 transition-colors active:scale-[0.98]"
                      >
                        <Plus size={16} aria-hidden="true" />
                        {soldOut ? 'Agotado' : inCart > 0 ? `Agregar otro (${inCart})` : 'Agregar'}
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
          <div className="bg-slate-900 text-white text-sm font-semibold px-4 py-2.5 rounded-xl max-w-sm text-center">{toast}</div>
        )}
      </div>

      {/* BARRA INFERIOR MÓVIL: bolsa o WhatsApp */}
      <div className="fixed bottom-0 inset-x-0 z-40 p-3 bg-white/95 backdrop-blur-md border-t border-[#F3DFEA] sm:hidden">
        {cartItemsCount > 0 ? (
          <button
            onClick={() => setShowCartModal(true)}
            className="w-full min-h-12 bg-[#C83E74] text-white font-bold rounded-2xl flex items-center justify-between px-5 text-sm"
          >
            <span className="flex items-center gap-2"><ShoppingCart size={18} /> Ver mi bolsa ({cartItemsCount})</span>
            <span className="tabular-nums">${cartTotal.toFixed(2)}</span>
          </button>
        ) : (
          <a
            href={generalWhatsApp}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full min-h-12 bg-[#1FA855] text-white font-bold rounded-2xl flex items-center justify-center gap-2 text-sm"
          >
            <MessageCircle size={18} /> Escríbenos por WhatsApp
          </a>
        )}
      </div>

      {/* BOLSA */}
      {showCartModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={closeCart}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="bolsa-titulo"
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-t-3xl sm:rounded-3xl max-w-md w-full p-5 sm:p-6 border border-stone-200 max-h-[88vh] flex flex-col"
          >
            <div className="flex items-center justify-between pb-4 border-b border-stone-200">
              <div className="flex items-center gap-2">
                <ShoppingCart className="text-[#C83E74]" size={20} aria-hidden="true" />
                <h2 id="bolsa-titulo" className="text-lg font-bold text-slate-900">Mi Bolsa de Pedido</h2>
              </div>
              <button
                onClick={closeCart}
                autoFocus
                className="min-h-11 min-w-11 flex items-center justify-center text-slate-600 hover:text-slate-900 rounded-xl"
                aria-label="Cerrar bolsa"
              >
                <X size={22} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto py-4 space-y-3">
              {cart.length === 0 ? (
                <div className="text-center py-10">
                  <ShoppingCart size={36} className="text-stone-400 mx-auto mb-2" aria-hidden="true" />
                  <p className="text-sm font-semibold text-slate-600">Tu bolsa está vacía</p>
                </div>
              ) : (
                cart.map((item) => (
                  <div key={item.product.id} className="flex items-center justify-between gap-3 p-3 bg-stone-50 rounded-2xl border border-stone-200">
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-bold text-slate-900 line-clamp-2">{item.product.name}</p>
                      <p className="text-sm text-[#B02F63] font-bold tabular-nums">${(item.product.price * item.quantity).toFixed(2)}</p>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => updateQuantity(item.product.id, -1)}
                        className="w-11 h-11 rounded-xl bg-white text-slate-800 hover:bg-stone-200 border border-stone-300 flex items-center justify-center"
                        aria-label={`Quitar una pieza de ${item.product.name}`}
                      >
                        <Minus size={16} />
                      </button>
                      <span className="text-sm font-bold text-slate-900 w-7 text-center tabular-nums">{item.quantity}</span>
                      <button
                        onClick={() => updateQuantity(item.product.id, 1)}
                        disabled={item.quantity >= getMaxQuantity(item.product)}
                        className="w-11 h-11 rounded-xl bg-white text-slate-800 hover:bg-stone-200 disabled:opacity-40 border border-stone-300 flex items-center justify-center"
                        aria-label={`Agregar una pieza de ${item.product.name}`}
                      >
                        <Plus size={16} />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>

            {cart.length > 0 && (
              <div className="pt-4 border-t border-stone-200 space-y-3">
                <div className="flex items-center justify-between font-bold text-slate-900">
                  <span className="text-base">Total aproximado</span>
                  <span className="text-2xl text-[#B02F63] tabular-nums">${cartTotal.toFixed(2)}</span>
                </div>
                <button
                  onClick={handleSendWhatsAppOrder}
                  className="w-full min-h-12 bg-[#1FA855] hover:bg-[#188a45] text-white font-bold rounded-2xl flex items-center justify-center gap-2 text-base"
                >
                  <MessageCircle size={20} />
                  Solicitar pedido por WhatsApp
                </button>
                <button
                  onClick={() => setCart([])}
                  className="w-full min-h-11 text-slate-600 hover:text-slate-900 text-sm font-semibold flex items-center justify-center gap-1.5"
                >
                  <Trash2 size={15} /> Vaciar bolsa
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* LA TIENDA POR DENTRO */}
      <section className="max-w-3xl mx-auto px-4 mt-14 text-center">
        <h2 style={DISPLAY_FONT} className="text-2xl sm:text-4xl text-[#2B4882] tracking-wide">Mira la tienda por dentro</h2>
        <p className="mt-2 text-base text-slate-700">Los lotes nuevos, la bodega y los productos en video, en nuestro TikTok.</p>
        <a
          href={TIKTOK_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-4 inline-flex min-h-12 items-center px-6 bg-[#2B4882] hover:bg-[#223a6b] text-white font-bold rounded-2xl text-base"
        >
          Ver @los.chunches.de.c en TikTok
        </a>
      </section>

      {/* FOOTER */}
      <footer className="mt-16 border-t border-[#F3DFEA] bg-white py-8 px-4 text-center">
        <div className="max-w-4xl mx-auto space-y-3">
          <p className="font-black text-[#C83E74] text-base uppercase">Los Chunches de Cons</p>
          <address className="not-italic text-sm text-slate-700 space-y-1">
            <p>
              <a href={STORE_MAPS_URL} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-1.5 font-semibold underline underline-offset-2 hover:text-slate-900">
                <MapPin size={16} aria-hidden="true" /> {STORE_ADDRESS}
              </a>
            </p>
            {STORE_HOURS.map((h) => (
              <p key={h.days}><span className="font-semibold">{h.days}:</span> {h.hours}</p>
            ))}
          </address>
          <a
            href={generalWhatsApp}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-11 items-center gap-2 px-5 bg-[#1FA855] hover:bg-[#188a45] text-white font-bold rounded-2xl text-sm"
          >
            <MessageCircle size={18} /> Tel / WhatsApp: (443) 124-4490
          </a>
          <p className="text-sm text-slate-600">© {new Date().getFullYear()} Los Chunches de Cons</p>
          <p className="text-xs text-slate-600">
            <span className="font-bold tracking-widest uppercase">Powered by Reisbloc</span>
            {' · '}
            <Link to="/login?brand=loschunches" className="inline-flex min-h-11 items-center underline underline-offset-2 hover:text-slate-900">
              Acceso colaboradores
            </Link>
          </p>
        </div>
      </footer>
    </div>
  )
}
