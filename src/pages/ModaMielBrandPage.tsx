import { useState, useEffect, useCallback, useMemo } from 'react'
import { Link, useLocation } from 'react-router-dom'
import {
  ShoppingBag,
  Search,
  Plus,
  Minus,
  Trash2,
  ArrowUpRight,
  Truck,
  MapPin,
  Package,
  X,
  Check,
  RefreshCw,
  ZoomIn,
  Copy
} from 'lucide-react'
import supabaseService from '@/services/supabaseService'
import { Product } from '@/types/index'
import { useAppStore } from '@/store/appStore'

interface CartItem {
  product: Product
  quantity: number
}

interface StoredCartEntry {
  productId: string
  quantity: number
}

const MODAMIEL_ORG_ID = '1b498fa6-aca5-428c-9bdd-01e6fea30316'
const MODAMIEL_WA_PRIMARY = '5214451457252'
const MODAMIEL_WA_SECONDARY = '5214451050265'
const CART_STORAGE_KEY = 'modamiel_public_cart_v2'
const INITIAL_VISIBLE_COUNT = 24
const PAGE_STEP = 24

// Solo para modo ?demo=1 explícito (jamás se mezcla silenciosamente con inventario real)
const DEMO_PACKAGES: Product[] = [
  {
    id: 'demo-mm-1',
    name: 'Vestido Midi Floral Primavera',
    price: 300,
    packQuantity: 6,
    category: 'VESTIDOS',
    description: 'Corrida surtida CH, M y G. Tela fresca de caída suave.',
    sku: 'MM-VES-06',
    imageUrl: '/images/moda-miel-mx-banner.jpeg',
    isAvailable: true,
    active: true,
    stock: 60,
    currentStock: 60,
    minimumStock: 6,
    hasInventory: true,
    createdAt: new Date(),
    updatedAt: new Date()
  },
  {
    id: 'demo-mm-2',
    name: 'Blusa Satín Cuello V',
    price: 105,
    packQuantity: 10,
    category: 'BLUSAS',
    description: 'Colores surtidos de temporada. Corte favorecedor para boutique.',
    sku: 'MM-BLU-10',
    imageUrl: '/images/moda-miel-mx-logo.jpeg',
    isAvailable: true,
    active: true,
    stock: 100,
    currentStock: 100,
    minimumStock: 10,
    hasInventory: true,
    createdAt: new Date(),
    updatedAt: new Date()
  }
]

function unwrapDescription(raw?: string): { text: string; parsed: Record<string, any> } {
  if (!raw || typeof raw !== 'string') return { text: '', parsed: {} }
  let current = raw.trim()
  let lastParsed: Record<string, any> = {}
  let guard = 0
  while (current.startsWith('{') && guard < 3) {
    guard++
    try {
      const obj = JSON.parse(current)
      if (obj && typeof obj === 'object') {
        lastParsed = { ...lastParsed, ...obj }
        current = typeof obj.description === 'string' ? obj.description.trim() : ''
      } else {
        break
      }
    } catch {
      break
    }
  }
  if (current.includes('{') && current.includes('}')) {
    current = ''
  }
  return { text: current, parsed: lastParsed }
}

function calculateModaMielPack(product: Product) {
  const { text: cleanDesc, parsed } = unwrapDescription(product.description)

  const explicitQty = Number(
    product.packQuantity ||
      (product as any).pack_quantity ||
      parsed.packQty ||
      parsed.pack_quantity ||
      1
  )
  const packQty = explicitQty > 0 ? explicitQty : 1

  // En Moda Miel el precio registrado en inventario es el precio por pieza dentro del paquete
  let unitPrice = Number(product.price || 0)
  const nameStr = String(product.name || '').trim()

  if (nameStr.startsWith('$')) {
    const afterDollar = nameStr.slice(1)
    const parsedFromName = parseFloat(afterDollar)
    if (!Number.isNaN(parsedFromName) && parsedFromName > 0) {
      unitPrice = parsedFromName
    }
  }

  let cleanName = nameStr
  if (cleanName.startsWith('$')) {
    const dashPos = cleanName.indexOf('-')
    if (dashPos !== -1 && dashPos < 30) {
      cleanName = cleanName.slice(dashPos + 1)
    }
  }
  if (cleanName.toUpperCase().startsWith('PQT')) {
    const dashPos = cleanName.indexOf('-')
    if (dashPos !== -1 && dashPos < 10) {
      cleanName = cleanName.slice(dashPos + 1)
    }
  }
  cleanName = cleanName.trim() || nameStr || 'Modelo Moda Miel'

  // Multiplicación exacta por las piezas del paquete al cargar al pedido
  const fullPackagePrice = Math.round(unitPrice * packQty)

  // El pedido web funciona como pre-orden / lead mayorista: existencias, pago y entrega
  // se confirman directamente por WhatsApp sin bloquear ni descontar inventario desde aquí.
  const isInactive = product.isAvailable === false || product.active === false

  const cleanSku =
    product.sku && !/^\d{12,14}$/.test(product.sku.trim()) ? product.sku.trim() : ''

  return {
    cleanName,
    cleanDesc,
    cleanSku,
    unitPrice,
    packQty,
    fullPackagePrice,
    isInactive
  }
}

export default function ModaMielBrandPage() {
  const location = useLocation()
  const { currentUser } = useAppStore()
  const isDemoMode = useMemo(
    () => new URLSearchParams(location.search).get('demo') === '1',
    [location.search]
  )

  const [products, setProducts] = useState<Product[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(false)
  const [searchTerm, setSearchTerm] = useState('')
  const [selectedCategory, setSelectedCategory] = useState<string>('Todos')
  const [showAllCategories, setShowAllCategories] = useState(false)
  const [visibleCount, setVisibleCount] = useState(INITIAL_VISIBLE_COUNT)

  const [cart, setCart] = useState<CartItem[]>([])
  const [cartPulse, setCartPulse] = useState(false)
  const [showCartModal, setShowCartModal] = useState(false)
  const [quickViewProduct, setQuickViewProduct] = useState<Product | null>(null)

  // Datos de cierre de pedido mayorista
  const [buyerName, setBuyerName] = useState('')
  const [buyerPhone, setBuyerPhone] = useState('')
  const [deliveryMode, setDeliveryMode] = useState<'shipping' | 'pickup'>('shipping')
  const [shippingCity, setShippingCity] = useState('')
  const [pickupDay, setPickupDay] = useState<'Lunes' | 'Martes' | 'Sábado'>('Lunes')
  const [checkoutError, setCheckoutError] = useState('')
  const [submittingOrder, setSubmittingOrder] = useState(false)

  const [showSuccessModal, setShowSuccessModal] = useState(false)
  const [lastOrderWaUrl, setLastOrderWaUrl] = useState('')
  const [lastOrderText, setLastOrderText] = useState('')
  const [posSavedOk, setPosSavedOk] = useState(true)
  const [copiedOrder, setCopiedOrder] = useState(false)

  const loadCatalog = useCallback(async () => {
    setLoading(true)
    setLoadError(false)

    if (isDemoMode) {
      setProducts(DEMO_PACKAGES)
      setLoading(false)
      return
    }

    try {
      // Usa el caché de 5 minutos de getPublicProducts para proteger el egress de Supabase
      const fetched = await supabaseService.getPublicProducts('modamiel')
      setProducts(Array.isArray(fetched) ? fetched : [])
    } catch {
      setLoadError(true)
      setProducts([])
    } finally {
      setLoading(false)
    }
  }, [isDemoMode])

  useEffect(() => {
    loadCatalog()
  }, [loadCatalog])

  // Rehidratar carrito desde localStorage cuando el catálogo en memoria está listo (0 llamadas extra a BD)
  useEffect(() => {
    if (products.length === 0) return
    try {
      const raw = localStorage.getItem(CART_STORAGE_KEY)
      if (!raw) return
      const saved: StoredCartEntry[] = JSON.parse(raw)
      if (!Array.isArray(saved)) return
      const hydrated: CartItem[] = []
      for (const entry of saved) {
        const found = products.find(p => p.id === entry.productId)
        if (!found) continue
        const info = calculateModaMielPack(found)
        if (info.isInactive) continue
        const clampedQty = Math.max(1, Number(entry.quantity) || 1)
        hydrated.push({ product: found, quantity: clampedQty })
      }
      if (hydrated.length > 0) {
        setCart(hydrated)
      }
    } catch {
      /* ignore storage errors */
    }
  }, [products])

  // Persistir carrito en localStorage
  useEffect(() => {
    try {
      if (cart.length === 0) {
        localStorage.removeItem(CART_STORAGE_KEY)
      } else {
        const compact: StoredCartEntry[] = cart.map(i => ({
          productId: i.product.id,
          quantity: i.quantity
        }))
        localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(compact))
      }
    } catch {
      /* ignore quota errors */
    }
  }, [cart])

  // Resetear paginación en memoria al filtrar
  useEffect(() => {
    setVisibleCount(INITIAL_VISIBLE_COUNT)
  }, [searchTerm, selectedCategory])

  // Cerrar modales con Escape y bloquear scroll de fondo
  const closeAllModals = useCallback(() => {
    setShowCartModal(false)
    setQuickViewProduct(null)
    setShowSuccessModal(false)
  }, [])

  useEffect(() => {
    const anyOpen = showCartModal || Boolean(quickViewProduct) || showSuccessModal
    if (!anyOpen) return
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeAllModals()
    }
    window.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = prevOverflow
      window.removeEventListener('keydown', onKey)
    }
  }, [showCartModal, quickViewProduct, showSuccessModal, closeAllModals])

  const categories = useMemo(() => {
    const unique = Array.from(
      new Set(products.map(p => (p.category || 'General').trim()).filter(Boolean))
    )
    return ['Todos', ...unique]
  }, [products])

  const displayedCategories = showAllCategories ? categories : categories.slice(0, 5)
  const hiddenCategoriesCount = Math.max(0, categories.length - 5)

  const filteredProducts = useMemo(() => {
    const term = searchTerm.trim().toLowerCase()
    return products.filter(p => {
      const matchesCat =
        selectedCategory === 'Todos' || (p.category || 'General').trim() === selectedCategory
      if (!matchesCat) return false
      if (!term) return true
      return (
        p.name.toLowerCase().includes(term) ||
        (p.sku && p.sku.toLowerCase().includes(term)) ||
        (p.description && p.description.toLowerCase().includes(term))
      )
    })
  }, [products, searchTerm, selectedCategory])

  const visibleProducts = useMemo(
    () => filteredProducts.slice(0, visibleCount),
    [filteredProducts, visibleCount]
  )

  const triggerCartPulse = () => {
    setCartPulse(true)
    window.setTimeout(() => setCartPulse(false), 260)
  }

  const addToCart = (product: Product) => {
    const info = calculateModaMielPack(product)
    if (info.isInactive) return

    setCart(prev => {
      const existing = prev.find(item => item.product.id === product.id)
      if (existing) {
        return prev.map(item =>
          item.product.id === product.id ? { ...item, quantity: item.quantity + 1 } : item
        )
      }
      return [...prev, { product, quantity: 1 }]
    })
    triggerCartPulse()
  }

  const updateQuantity = (productId: string, delta: number) => {
    setCart(prev =>
      prev
        .map(item => {
          if (item.product.id !== productId) return item
          const nextQty = item.quantity + delta
          return nextQty > 0 ? { ...item, quantity: nextQty } : null
        })
        .filter(Boolean) as CartItem[]
    )
  }

  const setDirectQuantity = (productId: string, rawValue: string) => {
    const parsed = parseInt(rawValue, 10)
    if (Number.isNaN(parsed) || parsed <= 0) {
      setCart(prev => prev.filter(i => i.product.id !== productId))
      return
    }
    setCart(prev =>
      prev.map(item =>
        item.product.id === productId ? { ...item, quantity: Math.min(parsed, 999) } : item
      )
    )
  }

  const totalCartPacks = cart.reduce((acc, item) => acc + item.quantity, 0)
  const totalCartPieces = cart.reduce((acc, item) => {
    const info = calculateModaMielPack(item.product)
    return acc + info.packQty * item.quantity
  }, 0)
  const totalCartPrice = cart.reduce((acc, item) => {
    const info = calculateModaMielPack(item.product)
    return acc + info.fullPackagePrice * item.quantity
  }, 0)

  const waDirectLink = (msg: string, phone = MODAMIEL_WA_PRIMARY) =>
    `https://wa.me/${phone}?text=${encodeURIComponent(msg)}`

  const handleCheckoutSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (cart.length === 0 || isDemoMode) return

    const cleanName = buyerName.trim()
    const digits = buyerPhone.replace(/\D/g, '')
    if (!cleanName) {
      setCheckoutError('Escribe tu nombre o el de tu boutique.')
      return
    }
    if (digits.length < 10) {
      setCheckoutError('Ingresa un número de WhatsApp válido de 10 dígitos.')
      return
    }
    if (deliveryMode === 'shipping' && !shippingCity.trim()) {
      setCheckoutError('Indica tu ciudad y estado para cotizar el envío.')
      return
    }
    setCheckoutError('')
    setSubmittingOrder(true)

    const currentCart = [...cart]
    const orderLines = currentCart.map(i => {
      const info = calculateModaMielPack(i.product)
      const lineTotal = info.fullPackagePrice * i.quantity
      const skuTag = info.cleanSku ? ` [${info.cleanSku}]` : ''
      return `• ${i.quantity} paq. ${info.cleanName}${skuTag} (${info.packQty} pzas c/u × $${info.unitPrice}/pza) = $${lineTotal.toLocaleString('es-MX')} MXN`
    })

    const deliverySummary =
      deliveryMode === 'shipping'
        ? `Envío foráneo a: ${shippingCity.trim()}`
        : `Recoger en Plaza Texticuitzeo · Pasillo 3 Local 230 (Día: ${pickupDay})`

    const text =
      `Hola *Moda Miel MX*, quiero cotizar y confirmar este pedido mayorista por paquete:\n\n` +
      `*Cliente / Boutique:* ${cleanName}\n` +
      `*WhatsApp:* ${buyerPhone.trim()}\n` +
      `*Entrega:* ${deliverySummary}\n\n` +
      `${orderLines.join('\n')}\n\n` +
      `*RESUMEN:* ${totalCartPacks} paquetes (${totalCartPieces} piezas en total)\n` +
      `*TOTAL ESTIMADO:* $${totalCartPrice.toLocaleString('es-MX')} MXN\n` +
      `Quedo al pendiente para confirmar existencias, pago y políticas de entrega.`

    const targetWaUrl = waDirectLink(text)

    // Abrir WhatsApp directamente dentro del gesto del usuario para evitar bloqueo en Safari/móvil
    window.open(targetWaUrl, '_blank', 'noopener,noreferrer')

    let savedInDb = false
    try {
      const org = await supabaseService.getOrganizationBySlug('modamiel')
      const targetOrgId = org?.id || MODAMIEL_ORG_ID
      await supabaseService.createEcommerceOrder({
        organization_id: targetOrgId,
        customer_name: `${cleanName} (${deliveryMode === 'shipping' ? shippingCity.trim() : `Local 230 - ${pickupDay}`})`,
        customer_phone: buyerPhone.trim(),
        items: currentCart.map(i => {
          const info = calculateModaMielPack(i.product)
          return {
            id: i.product.id,
            name: info.cleanName,
            sku: info.cleanSku || undefined,
            quantity: i.quantity,
            unitPrice: info.unitPrice,
            price: info.fullPackagePrice,
            packQuantity: info.packQty
          }
        }),
        total: totalCartPrice,
        status: 'pending',
        channel: 'whatsapp_web',
        created_at: new Date().toISOString()
      })
      savedInDb = true
    } catch {
      savedInDb = false
    }

    setPosSavedOk(savedInDb)
    setLastOrderText(text)
    setLastOrderWaUrl(targetWaUrl)
    setSubmittingOrder(false)
    setShowCartModal(false)
    setShowSuccessModal(true)
    setCart([])
  }

  const handleCopyOrder = async () => {
    if (!lastOrderText) return
    try {
      await navigator.clipboard.writeText(lastOrderText)
      setCopiedOrder(true)
      window.setTimeout(() => setCopiedOrder(false), 2000)
    } catch {
      /* ignore clipboard denial */
    }
  }

  const isAdminOrStaff = Boolean(currentUser)

  return (
    <div className="min-h-screen bg-[#FFF8F9] text-[#141115] font-['Bricolage_Grotesque','Outfit',sans-serif] selection:bg-[#D4386C] selection:text-white pb-24 md:pb-0">
      <style>{`
        @keyframes modamielMarquee {
          0% { transform: translateX(0%); }
          100% { transform: translateX(-50%); }
        }
        .modamiel-marquee {
          display: flex;
          width: max-content;
          animation: modamielMarquee 26s linear infinite;
        }
        .modamiel-marquee:hover {
          animation-play-state: paused;
        }
        @media (prefers-reduced-motion: reduce) {
          .modamiel-marquee {
            animation: none;
          }
        }
      `}</style>

      {/* Barra discreta solo cuando personal de Moda Miel está autenticado (sin redirigir ni bloquearlos) */}
      {isAdminOrStaff && (
        <div className="bg-[#141115] text-[#FFF8F9] px-4 py-2.5 border-b-2 border-[#D4386C]">
          <div className="max-w-[1400px] mx-auto flex flex-wrap items-center justify-between gap-2 text-xs font-['JetBrains_Mono',monospace] uppercase">
            <span>SESIÓN ACTIVA: {currentUser?.name || currentUser?.email}</span>
            <div className="flex items-center gap-3">
              <Link
                to="/pos"
                className="px-3 py-1 bg-[#D4386C] text-white font-bold hover:bg-[#B52656] transition-colors"
              >
                IR AL POS ↗
              </Link>
              {['admin', 'owner', 'superadmin', 'manager'].includes(currentUser?.role || '') && (
                <Link
                  to="/admin"
                  className="px-3 py-1 border border-white/40 hover:bg-white hover:text-[#141115] font-bold transition-colors"
                >
                  PANEL ADMIN
                </Link>
              )}
            </div>
          </div>
        </div>
      )}

      {isDemoMode && (
        <div className="bg-[#141115] text-[#FFD6E8] px-4 py-2 text-center font-['JetBrains_Mono',monospace] text-xs font-bold uppercase border-b-2 border-[#141115]">
          VISTA DEMO (?demo=1) · LOS PEDIDOS ESTÁN DESHABILITADOS EN ESTE MODO
        </div>
      )}

      {/* =================================================================== */}
      {/* STICKY FASHION-BRUTALIST HEADER                                     */}
      {/* =================================================================== */}
      <header className="sticky top-0 z-40 bg-[#FFF8F9] border-b-2 border-[#141115]">
        <div className="max-w-[1400px] mx-auto flex items-stretch justify-between h-16 sm:h-20">
          <a
            href="#catalogo"
            className="flex items-center gap-3 px-4 sm:px-6 border-r-2 border-[#141115] hover:bg-[#FCEEF2] transition-colors min-w-0"
          >
            <img
              src="/images/moda-miel-mx-logo.jpeg"
              alt="Moda Miel MX"
              className="w-10 h-10 sm:w-11 sm:h-11 object-cover border-2 border-[#141115] flex-shrink-0 bg-white"
            />
            <div className="min-w-0">
              <span className="block font-extrabold text-lg sm:text-2xl uppercase tracking-[-0.04em] leading-none truncate">
                MODA MIEL <span className="text-[#D4386C]">MX</span>
              </span>
              <span className="block font-['JetBrains_Mono',monospace] text-[11px] font-bold uppercase text-[#5C4D55] truncate mt-0.5">
                MAYOREO POR PAQUETE
              </span>
            </div>
          </a>

          <div className="flex items-stretch">
            <a
              href={waDirectLink('Hola Moda Miel MX, tengo una consulta sobre sus paquetes de temporada.')}
              target="_blank"
              rel="noopener noreferrer"
              className="hidden lg:flex items-center gap-2 px-5 border-l-2 border-[#141115] font-['JetBrains_Mono',monospace] text-xs font-bold uppercase hover:bg-[#128C7E] hover:text-white transition-colors"
            >
              <span>WHATSAPP</span>
              <ArrowUpRight size={15} />
            </a>

            <Link
              to={currentUser ? '/pos' : '/login?brand=modamiel'}
              className="flex items-center justify-center gap-1.5 px-3 sm:px-5 border-l-2 border-[#141115] bg-[#FFF8F9] hover:bg-[#141115] text-[#141115] hover:text-white font-['JetBrains_Mono',monospace] text-[11px] sm:text-xs font-bold uppercase transition-colors"
              title="Acceso a Punto de Venta para personal de Moda Miel MX"
            >
              <span>{currentUser ? 'IR AL POS' : 'ACCESO POS'}</span>
              <ArrowUpRight size={14} />
            </Link>

            <button
              type="button"
              onClick={() => setShowCartModal(true)}
              aria-label={`Ver pedido: ${totalCartPacks} paquetes, total ${totalCartPrice} pesos`}
              className={`min-w-[116px] sm:min-w-[184px] px-3.5 sm:px-6 border-l-2 border-[#141115] flex items-center justify-center gap-2 font-extrabold uppercase text-xs sm:text-sm transition-transform ${
                totalCartPacks > 0
                  ? 'bg-[#D4386C] text-white hover:bg-[#B52656]'
                  : 'bg-[#141115] text-[#FFF8F9] hover:bg-[#D4386C]'
              } ${cartPulse ? 'scale-[1.03]' : 'scale-100'}`}
            >
              <ShoppingBag size={17} />
              <span className="font-['JetBrains_Mono',monospace] tabular-nums">
                {totalCartPacks > 0
                  ? `${totalCartPacks} PAQ · $${totalCartPrice.toLocaleString('es-MX')}`
                  : 'PEDIDO (0)'}
              </span>
            </button>
          </div>
        </div>
      </header>

      <main>
        {/* ================================================================= */}
        {/* COMPACT EDITORIAL RUNWAY HERO (Catalog peeks right below!)        */}
        {/* ================================================================= */}
        <section className="max-w-[1400px] mx-auto border-b-2 border-[#141115] grid grid-cols-1 lg:grid-cols-12">
          <div className="lg:col-span-7 p-6 sm:p-10 lg:p-12 border-b-2 lg:border-b-0 lg:border-r-2 border-[#141115] flex flex-col justify-between gap-6 bg-[#FFF8F9]">
            <div className="space-y-4">
              <h1 className="text-[clamp(2.35rem,5.5vw,4.75rem)] font-extrabold uppercase leading-[0.92] tracking-[-0.04em] text-[#141115]">
                MODA DE IMPORTACIÓN.{' '}
                <span className="text-[#D4386C] italic font-['Playfair_Display',Georgia,serif] font-black normal-case">
                  Todo por paquete.
                </span>
              </h1>
              <p className="text-base sm:text-lg text-[#3D3238] font-medium leading-relaxed max-w-[56ch]">
                Venta exclusiva por paquete cerrado para boutiques y mayoristas. Cada tarjeta muestra el <strong>precio por pieza</strong>; al agregarlo a tu pedido se multiplica automáticamente por las piezas que incluye ese modelo.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3.5 pt-1">
              <a
                href="#catalogo"
                className="px-6 py-3.5 bg-[#D4386C] text-white border-2 border-[#141115] font-extrabold uppercase text-xs sm:text-sm tracking-wider shadow-[4px_4px_0px_#141115] hover:translate-x-[2px] hover:translate-y-[2px] hover:shadow-[2px_2px_0px_#141115] transition-all"
              >
                Explorar modelos ↓
              </a>
              <a
                href={waDirectLink('Hola Moda Miel MX, quiero información para surtir mi negocio por paquete.')}
                target="_blank"
                rel="noopener noreferrer"
                className="px-6 py-3.5 bg-[#128C7E] text-white border-2 border-[#141115] font-extrabold uppercase text-xs sm:text-sm tracking-wider shadow-[4px_4px_0px_#141115] hover:translate-x-[2px] hover:translate-y-[2px] hover:shadow-[2px_2px_0px_#141115] transition-all inline-flex items-center gap-2"
              >
                <span>Atención por WhatsApp</span>
                <ArrowUpRight size={16} />
              </a>
            </div>
          </div>

          {/* Right Panel: Brutalist Venue & Logistics Rules */}
          <div className="lg:col-span-5 bg-[#141115] text-[#FFF8F9] divide-y-2 divide-[#FFF8F9]/20 flex flex-col justify-between">
            <div className="p-6 sm:p-8 space-y-2">
              <div className="flex items-center justify-between font-['JetBrains_Mono',monospace] text-xs font-bold uppercase text-[#FF8FB3]">
                <span className="inline-flex items-center gap-1.5">
                  <MapPin size={14} /> TIENDA FÍSICA
                </span>
                <span>MICHOACÁN</span>
              </div>
              <p className="text-2xl sm:text-3xl font-extrabold uppercase tracking-tight text-white">
                PLAZA TEXTICUITZEO · PASILLO 3 LOCAL 230
              </p>
              <p className="font-['JetBrains_Mono',monospace] text-xs sm:text-sm font-bold uppercase bg-[#D4386C] text-white inline-block px-3 py-1">
                ABIERTO SOLO LUNES, MARTES Y SÁBADO
              </p>
            </div>

            <div className="p-6 sm:p-8 space-y-2 bg-[#1E1920]">
              <div className="flex items-center justify-between font-['JetBrains_Mono',monospace] text-xs font-bold uppercase text-[#5EEAD4]">
                <span className="inline-flex items-center gap-1.5">
                  <Truck size={14} /> ENVÍOS FORÁNEOS
                </span>
                <span>REPÚBLICA MEXICANA</span>
              </div>
              <p className="text-xl sm:text-2xl font-extrabold uppercase tracking-tight text-white">
                ENVÍOS A TODO MÉXICO
              </p>
              <p className="text-xs sm:text-sm text-[#FFF8F9]/80 leading-relaxed">
                Arma tu pedido en línea cualquier día de la semana y coordinamos paquetería o autobús directo a tu ciudad por WhatsApp.
              </p>
            </div>
          </div>
        </section>

        {/* ================================================================= */}
        {/* KINETIC WHOLESALE RULES TICKER                                    */}
        {/* ================================================================= */}
        <div
          aria-hidden="true"
          className="overflow-hidden bg-[#D4386C] text-white border-b-2 border-[#141115] py-2.5"
        >
          <div className="modamiel-marquee font-['JetBrains_Mono',monospace] text-xs font-bold uppercase tracking-widest">
            {[0, 1].map(loop => (
              <div key={loop} className="flex items-center gap-8 pr-8">
                <span>SOLO VENTA POR PAQUETE CERRADO (SIN PIEZAS SUELTAS)</span>
                <span className="inline-block w-2 h-2 bg-[#141115]" />
                <span>CANTIDAD DE PIEZAS VARIABLE SEGÚN MODELO</span>
                <span className="inline-block w-2 h-2 bg-white" />
                <span>LOCAL 230 PASILLO 3: LUNES, MARTES Y SÁBADO</span>
                <span className="inline-block w-2 h-2 bg-[#141115]" />
                <span>ENVÍOS SEGUROS A TODO MÉXICO</span>
                <span className="inline-block w-2 h-2 bg-white" />
              </div>
            ))}
          </div>
        </div>

        {/* ================================================================= */}
        {/* CATALOG TOOLBAR: SEARCH + SMART CATEGORY TABS                     */}
        {/* ================================================================= */}
        <section id="catalogo" className="scroll-mt-20 max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 pt-8 pb-16 space-y-6">
          <div className="border-2 border-[#141115] bg-white p-4 sm:p-5 shadow-[4px_4px_0px_#141115] space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <h2 className="text-2xl sm:text-3xl font-extrabold uppercase tracking-tight text-[#141115]">
                  Catálogo de Paquetes
                </h2>
                <p className="font-['JetBrains_Mono',monospace] text-xs text-[#5C4D55] uppercase">
                  {loading
                    ? 'SINCRONIZANDO INVENTARIO...'
                    : `${filteredProducts.length} MODELOS DISPONIBLES · PRECIO MOSTRADO POR PIEZA`}
                </p>
              </div>

              {/* Search Input */}
              <div className="relative w-full md:w-96">
                <Search
                  size={18}
                  className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#5C4D55] pointer-events-none"
                />
                <input
                  type="search"
                  aria-label="Buscar modelo por nombre o código SKU"
                  placeholder="Buscar blusa, vestido, código SKU..."
                  value={searchTerm}
                  onChange={e => setSearchTerm(e.target.value)}
                  className="w-full min-h-[44px] pl-10 pr-10 py-2.5 bg-[#FFF8F9] border-2 border-[#141115] text-sm font-medium text-[#141115] placeholder:text-[#6E5D66] focus:outline-none focus:bg-white"
                />
                {searchTerm && (
                  <button
                    type="button"
                    onClick={() => setSearchTerm('')}
                    aria-label="Limpiar búsqueda"
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 min-w-[36px] min-h-[36px] inline-flex items-center justify-center text-[#141115] hover:bg-[#FCEEF2]"
                  >
                    <X size={16} />
                  </button>
                )}
              </div>
            </div>

            {/* Category Filter Pills (capped at 5 until expanded) */}
            {categories.length > 1 && (
              <div className="flex flex-wrap items-center gap-2 pt-3 border-t-2 border-[#141115]/15">
                {displayedCategories.map(cat => {
                  const active = selectedCategory === cat
                  return (
                    <button
                      key={cat}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setSelectedCategory(cat)}
                      className={`min-h-[40px] px-4 py-2 border-2 border-[#141115] font-['JetBrains_Mono',monospace] text-xs font-bold uppercase transition-colors ${
                        active
                          ? 'bg-[#141115] text-white'
                          : 'bg-[#FFF8F9] text-[#141115] hover:bg-[#FCEEF2]'
                      }`}
                    >
                      {cat}
                    </button>
                  )
                })}

                {hiddenCategoriesCount > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowAllCategories(!showAllCategories)}
                    className="min-h-[40px] px-3.5 py-2 border-2 border-dashed border-[#141115] font-['JetBrains_Mono',monospace] text-xs font-bold uppercase text-[#D4386C] hover:bg-[#FCEEF2]"
                  >
                    {showAllCategories
                      ? 'MENOS CATEGORÍAS'
                      : `+${hiddenCategoriesCount} CATEGORÍAS MÁS`}
                  </button>
                )}
              </div>
            )}
          </div>

          {/* =============================================================== */}
          {/* CATALOG STATES: LOADING / ERROR / EMPTY / LOOKBOOK GRID         */}
          {/* =============================================================== */}
          {loading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
              {[0, 1, 2, 3, 4, 5, 6, 7].map(skeleton => (
                <div
                  key={skeleton}
                  className="border-2 border-[#141115] bg-white p-4 space-y-4 animate-pulse motion-reduce:animate-none"
                >
                  <div className="h-64 bg-[#FCEEF2] border border-[#141115]/20" />
                  <div className="h-5 bg-[#FCEEF2] w-3/4" />
                  <div className="h-4 bg-[#FCEEF2] w-1/2" />
                  <div className="h-11 bg-[#FCEEF2]" />
                </div>
              ))}
            </div>
          ) : loadError ? (
            <div className="border-2 border-[#141115] bg-white p-8 sm:p-12 text-center space-y-4 shadow-[4px_4px_0px_#141115]">
              <p className="text-xl font-extrabold uppercase text-[#141115]">
                No pudimos conectar con el catálogo en este instante
              </p>
              <p className="text-sm text-[#5C4D55] max-w-md mx-auto">
                Verifica tu conexión o pídenos el catálogo actualizado directo por WhatsApp.
              </p>
              <div className="flex flex-wrap justify-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={loadCatalog}
                  className="min-h-[44px] px-6 py-2.5 bg-[#141115] text-white border-2 border-[#141115] font-bold uppercase text-xs inline-flex items-center gap-2"
                >
                  <RefreshCw size={15} />
                  <span>Reintentar carga</span>
                </button>
                <a
                  href={waDirectLink('Hola Moda Miel MX, ¿me comparten los paquetes disponibles hoy?')}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[44px] px-6 py-2.5 bg-[#128C7E] text-white border-2 border-[#141115] font-bold uppercase text-xs inline-flex items-center gap-2"
                >
                  <span>Pedir fotos por WhatsApp</span>
                  <ArrowUpRight size={15} />
                </a>
              </div>
            </div>
          ) : filteredProducts.length === 0 ? (
            <div className="border-2 border-[#141115] bg-white p-8 sm:p-12 text-center space-y-4 shadow-[4px_4px_0px_#141115]">
              <p className="text-xl font-extrabold uppercase text-[#141115]">
                {products.length === 0
                  ? 'Actualizando corrida de paquetes de temporada'
                  : 'Ningún modelo coincide con ese filtro'}
              </p>
              {products.length > 0 ? (
                <button
                  type="button"
                  onClick={() => {
                    setSearchTerm('')
                    setSelectedCategory('Todos')
                  }}
                  className="min-h-[44px] px-6 py-2.5 bg-[#D4386C] text-white border-2 border-[#141115] font-extrabold uppercase text-xs"
                >
                  Ver todos los paquetes
                </button>
              ) : (
                <a
                  href={waDirectLink('Hola Moda Miel MX, quiero ver los nuevos paquetes disponibles.')}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[44px] px-6 py-2.5 bg-[#128C7E] text-white border-2 border-[#141115] font-extrabold uppercase text-xs inline-flex items-center gap-2"
                >
                  <span>Solicitar catálogo por WhatsApp</span>
                  <ArrowUpRight size={15} />
                </a>
              )}
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
                {visibleProducts.map(product => {
                  const info = calculateModaMielPack(product)
                  const inCart = cart.find(c => c.product.id === product.id)
                  const imgSrc =
                    product.imageUrl || product.image || '/images/moda-miel-mx-logo.jpeg'

                  return (
                    <article
                      key={product.id}
                      className="border-2 border-[#141115] bg-white flex flex-col justify-between shadow-[4px_4px_0px_#141115] hover:shadow-[6px_6px_0px_#D4386C] transition-shadow"
                    >
                      <div>
                        {/* Top Bar on Card: Variable Pack Size + Category */}
                        <div className="flex items-center justify-between px-3 py-2 border-b-2 border-[#141115] bg-[#FCEEF2] font-['JetBrains_Mono',monospace] text-xs font-bold uppercase gap-2">
                          <span className="inline-flex items-center gap-1.5 text-[#141115] flex-shrink-0">
                            <Package size={13} className="text-[#D4386C]" />
                            PAQ. {info.packQty} PZAS
                          </span>
                          <span className="text-[#5C4D55] truncate">
                            {product.category || 'TEMPORADA'}
                          </span>
                        </div>

                        {/* Full-Silhouette Garment Frame (object-contain, clickable zoom, lazy egress-safe) */}
                        <button
                          type="button"
                          onClick={() => setQuickViewProduct(product)}
                          aria-label={`Ampliar foto y detalles de ${info.cleanName}`}
                          className="relative w-full h-64 sm:h-72 bg-white p-3 flex items-center justify-center border-b-2 border-[#141115] group overflow-hidden cursor-zoom-in"
                        >
                          <img
                            src={imgSrc}
                            alt={info.cleanName}
                            loading="lazy"
                            decoding="async"
                            className="max-h-full max-w-full object-contain transition-transform duration-300 group-hover:scale-105 motion-reduce:transition-none"
                          />
                          <span className="absolute bottom-2.5 right-2.5 px-2.5 py-1 bg-[#141115]/85 text-white font-['JetBrains_Mono',monospace] text-[11px] font-bold uppercase inline-flex items-center gap-1 opacity-90 group-hover:bg-[#D4386C] transition-colors">
                            <ZoomIn size={12} />
                            VER
                          </span>
                        </button>

                        {/* Garment Title, Subtle SKU & Description */}
                        <div className="p-4 space-y-2">
                          <div className="space-y-0.5">
                            <h3 className="text-lg font-extrabold uppercase leading-snug text-[#141115] break-words">
                              {info.cleanName}
                            </h3>
                            <div className="flex flex-wrap items-center gap-2 font-['JetBrains_Mono',monospace] text-xs text-[#5C4D55]">
                              <span>{product.category || 'General'}</span>
                              {info.cleanSku && <span>· SKU: {info.cleanSku}</span>}
                            </div>
                          </div>

                          {info.cleanDesc && (
                            <p className="text-xs text-[#4E4047] leading-relaxed line-clamp-2">
                              {info.cleanDesc}
                            </p>
                          )}
                        </div>
                      </div>

                      {/* Inventory-Bound Unit Price + Package Multiplier & Add Action */}
                      <div className="p-4 pt-3 border-t-2 border-[#141115]/15 bg-[#FFF8F9] space-y-3">
                        <div className="flex items-baseline justify-between gap-2">
                          <div>
                            <span className="block font-['JetBrains_Mono',monospace] text-[11px] font-bold uppercase text-[#5C4D55]">
                              PRECIO POR PIEZA
                            </span>
                            <span className="text-2xl font-extrabold text-[#141115] font-['JetBrains_Mono',monospace] tabular-nums">
                              ${info.unitPrice.toLocaleString('es-MX')}
                              <span className="text-xs font-bold text-[#5C4D55]"> /pza</span>
                            </span>
                          </div>
                          <div className="text-right">
                            <span className="block font-['JetBrains_Mono',monospace] text-[11px] font-bold uppercase text-[#D4386C]">
                              × {info.packQty} PZAS
                            </span>
                            <span className="font-['JetBrains_Mono',monospace] text-sm font-bold text-[#141115] tabular-nums">
                              ${info.fullPackagePrice.toLocaleString('es-MX')} paq.
                            </span>
                          </div>
                        </div>

                        {inCart ? (
                          <div className="grid grid-cols-3 border-2 border-[#141115] bg-white">
                            <button
                              type="button"
                              onClick={() => updateQuantity(product.id, -1)}
                              aria-label={`Quitar un paquete de ${info.cleanName}`}
                              className="min-h-[44px] flex items-center justify-center hover:bg-[#FCEEF2] text-[#141115]"
                            >
                              <Minus size={18} />
                            </button>
                            <input
                              type="number"
                              min={1}
                              max={999}
                              aria-label={`Cantidad de paquetes de ${info.cleanName}`}
                              value={inCart.quantity}
                              onChange={e => setDirectQuantity(product.id, e.target.value)}
                              className="w-full text-center font-['JetBrains_Mono',monospace] font-extrabold text-sm text-[#141115] border-x-2 border-[#141115] focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => addToCart(product)}
                              aria-label={`Agregar otro paquete de ${info.cleanName}`}
                              className="min-h-[44px] flex items-center justify-center bg-[#D4386C] text-white hover:bg-[#B52656]"
                            >
                              <Plus size={18} />
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => addToCart(product)}
                            aria-label={`Agregar paquete de ${info.packQty} piezas de ${info.cleanName}`}
                            className="w-full min-h-[44px] px-4 py-2.5 bg-[#141115] hover:bg-[#D4386C] text-white border-2 border-[#141115] font-extrabold uppercase text-xs tracking-wider transition-colors flex items-center justify-center gap-2"
                          >
                            <Plus size={16} />
                            <span>Agregar paquete ({info.packQty} pzas)</span>
                          </button>
                        )}
                      </div>
                    </article>
                  )
                })}
              </div>

              {/* Progressive Client-Side Pagination (Protects Supabase Storage Egress!) */}
              {visibleCount < filteredProducts.length && (
                <div className="pt-6 text-center">
                  <button
                    type="button"
                    onClick={() => setVisibleCount(prev => prev + PAGE_STEP)}
                    className="min-h-[48px] px-8 py-3.5 bg-white hover:bg-[#141115] text-[#141115] hover:text-white border-2 border-[#141115] font-extrabold uppercase text-xs sm:text-sm tracking-wider shadow-[4px_4px_0px_#141115] transition-colors"
                  >
                    Mostrar más modelos ({filteredProducts.length - visibleCount} restantes)
                  </button>
                </div>
              )}
            </>
          )}
        </section>

        {/* ================================================================= */}
        {/* BUYER INFO: SHIPPING, SCHEDULE & STORE RULES                      */}
        {/* ================================================================= */}
        <section className="border-t-2 border-[#141115] bg-[#FCEEF2]">
          <div className="max-w-[1400px] mx-auto grid grid-cols-1 md:grid-cols-3 divide-y-2 md:divide-y-0 md:divide-x-2 divide-[#141115]">
            <div className="p-6 sm:p-8 space-y-2">
              <h3 className="text-lg font-extrabold uppercase text-[#141115]">
                1. Regla de Mayoreo
              </h3>
              <p className="text-sm text-[#3D3238] leading-relaxed">
                Toda la tienda opera <strong>exclusivamente por paquete cerrado</strong> (no manejamos piezas sueltas). La cantidad de piezas depende de cada modelo y se calcula directo al armar tu pedido.
              </p>
            </div>

            <div className="p-6 sm:p-8 space-y-2">
              <h3 className="text-lg font-extrabold uppercase text-[#141115]">
                2. Piso en Plaza Texticuitzeo
              </h3>
              <p className="text-sm text-[#3D3238] leading-relaxed">
                Puedes recoger y liquidar en <strong>Pasillo 3, Local 230</strong> únicamente los días <strong>Lunes, Martes y Sábado</strong>. En mercancía mayorista de importación no aplican cambios ni devoluciones.
              </p>
            </div>

            <div className="p-6 sm:p-8 space-y-3">
              <h3 className="text-lg font-extrabold uppercase text-[#141115]">
                3. Envíos a Todo México
              </h3>
              <p className="text-sm text-[#3D3238] leading-relaxed">
                Enviamos paquetes a toda la República. Atención directa por WhatsApp:
              </p>
              <div className="flex flex-wrap gap-2 pt-1 font-['JetBrains_Mono',monospace] text-xs font-bold">
                <a
                  href={waDirectLink('Hola Moda Miel MX, quiero cotizar un envío a mi ciudad.', MODAMIEL_WA_PRIMARY)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3 py-2 bg-[#128C7E] text-white border-2 border-[#141115] inline-flex items-center gap-1"
                >
                  <span>WA 1: 445 145 7252</span>
                  <ArrowUpRight size={13} />
                </a>
                <a
                  href={waDirectLink('Hola Moda Miel MX, quiero cotizar un envío a mi ciudad.', MODAMIEL_WA_SECONDARY)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3 py-2 bg-white text-[#141115] border-2 border-[#141115] hover:bg-[#141115] hover:text-white transition-colors inline-flex items-center gap-1"
                >
                  <span>WA 2: 445 105 0265</span>
                  <ArrowUpRight size={13} />
                </a>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* =================================================================== */}
      {/* QUIET FOOTER (Legal, OAuth compliance & Collaborator Login tucked)  */}
      {/* =================================================================== */}
      <footer className="bg-[#141115] text-[#FFF8F9] border-t-2 border-[#141115]">
        <div className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-4">
          <div className="flex flex-col md:flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <img
                src="/images/moda-miel-mx-logo.jpeg"
                alt=""
                aria-hidden="true"
                className="w-8 h-8 object-cover border border-white/30"
              />
              <span className="font-extrabold uppercase text-base">
                MODA MIEL MX · PLAZA TEXTICUITZEO PASILLO 3 LOCAL 230
              </span>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-5 font-['JetBrains_Mono',monospace] text-xs font-bold uppercase">
              <Link to="/login?brand=modamiel" className="text-[#FF8FB3] hover:underline">
                Acceso Colaboradores
              </Link>
              <Link to="/privacy" className="text-[#FFF8F9]/80 hover:text-white">
                Privacidad
              </Link>
              <Link to="/terms" className="text-[#FFF8F9]/80 hover:text-white">
                Términos
              </Link>
              <Link to="/" className="text-[#FFF8F9]/70 hover:text-white">
                Tecnología Reisbloc
              </Link>
            </div>
          </div>

          <p className="text-xs text-[#FFF8F9]/65 text-center md:text-left leading-relaxed">
            &copy; 2026 Moda Miel MX. El inicio de sesión para colaboradores utiliza Google OAuth 2.0 únicamente para verificar identidad corporativa autorizada conforme a las políticas de uso limitado de Google API.
          </p>
        </div>
      </footer>

      {/* =================================================================== */}
      {/* STICKY MOBILE THUMB-ZONE CHECKOUT BAR                               */}
      {/* =================================================================== */}
      {totalCartPacks > 0 && (
        <div className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-[#141115] text-white border-t-2 border-[#D4386C] p-3">
          <button
            type="button"
            onClick={() => setShowCartModal(true)}
            className="w-full min-h-[48px] px-4 bg-[#D4386C] text-white border-2 border-white font-extrabold uppercase text-xs flex items-center justify-between"
          >
            <span className="inline-flex items-center gap-2">
              <ShoppingBag size={17} />
              <span>
                VER PEDIDO ({totalCartPacks} PAQ · {totalCartPieces} PZAS)
              </span>
            </span>
            <span className="font-['JetBrains_Mono',monospace] text-sm tabular-nums">
              ${totalCartPrice.toLocaleString('es-MX')} MXN →
            </span>
          </button>
        </div>
      )}

      {/* =================================================================== */}
      {/* QUICK-VIEW PHOTO ZOOM MODAL (0 Extra DB Egress!)                    */}
      {/* =================================================================== */}
      {quickViewProduct && (() => {
        const info = calculateModaMielPack(quickViewProduct)
        const inCart = cart.find(c => c.product.id === quickViewProduct.id)
        const imgSrc =
          quickViewProduct.imageUrl || quickViewProduct.image || '/images/moda-miel-mx-logo.jpeg'

        return (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="quickview-title"
            onClick={() => setQuickViewProduct(null)}
            className="fixed inset-0 z-50 bg-[#141115]/80 flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
          >
            <div
              onClick={e => e.stopPropagation()}
              className="bg-[#FFF8F9] border-2 border-[#141115] shadow-[8px_8px_0px_#D4386C] max-w-3xl w-full grid grid-cols-1 md:grid-cols-12 relative max-h-[92vh] overflow-y-auto my-auto"
            >
              <button
                type="button"
                onClick={() => setQuickViewProduct(null)}
                aria-label="Cerrar vista de prenda"
                className="absolute top-3 right-3 z-10 min-w-[44px] min-h-[44px] bg-white border-2 border-[#141115] flex items-center justify-center hover:bg-[#141115] hover:text-white transition-colors"
              >
                <X size={20} />
              </button>

              <div className="md:col-span-7 bg-white p-4 sm:p-6 border-b-2 md:border-b-0 md:border-r-2 border-[#141115] flex items-center justify-center min-h-[320px] sm:min-h-[440px]">
                <img
                  src={imgSrc}
                  alt={info.cleanName}
                  className="max-h-[420px] w-auto object-contain"
                />
              </div>

              <div className="md:col-span-5 p-6 flex flex-col justify-between gap-6">
                <div className="space-y-4 pr-8">
                  <span className="inline-block px-2.5 py-1 bg-[#FCEEF2] border border-[#141115] font-['JetBrains_Mono',monospace] text-xs font-bold uppercase">
                    PAQUETE CERRADO · {info.packQty} PIEZAS
                  </span>
                  <h3 id="quickview-title" className="text-2xl font-extrabold uppercase leading-tight">
                    {info.cleanName}
                  </h3>
                  {info.cleanSku && (
                    <p className="font-['JetBrains_Mono',monospace] text-xs text-[#5C4D55]">
                      CÓDIGO SKU: {info.cleanSku}
                    </p>
                  )}
                  <p className="text-sm text-[#3D3238] leading-relaxed whitespace-pre-line">
                    {info.cleanDesc || 'Paquete mayorista surtido de temporada.'}
                  </p>
                </div>

                <div className="space-y-4 pt-4 border-t-2 border-[#141115]">
                  <div>
                    <span className="block font-['JetBrains_Mono',monospace] text-xs font-bold uppercase text-[#5C4D55]">
                      PRECIO POR PIEZA EN PAQUETE
                    </span>
                    <span className="text-3xl font-extrabold font-['JetBrains_Mono',monospace] tabular-nums">
                      ${info.unitPrice.toLocaleString('es-MX')} MXN
                    </span>
                    <span className="block font-['JetBrains_Mono',monospace] text-xs font-bold text-[#D4386C] mt-1">
                      TOTAL PAQUETE ({info.packQty} PZAS): ${info.fullPackagePrice.toLocaleString('es-MX')} MXN
                    </span>
                  </div>

                  {!info.isInactive && (
                    <button
                      type="button"
                      onClick={() => addToCart(quickViewProduct)}
                      className="w-full min-h-[48px] px-5 bg-[#D4386C] hover:bg-[#B52656] text-white border-2 border-[#141115] font-extrabold uppercase text-xs tracking-wider shadow-[4px_4px_0px_#141115]"
                    >
                      {inCart
                        ? `+ Sumar otro paquete (${inCart.quantity} en pedido)`
                        : `+ Agregar paquete (${info.packQty} pzas)`}
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        )
      })()}

      {/* =================================================================== */}
      {/* WHOLESALE CART & SINGLE-STEP CHECKOUT DRAWER                        */}
      {/* =================================================================== */}
      {showCartModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="cart-drawer-title"
          onClick={() => setShowCartModal(false)}
          className="fixed inset-0 z-50 bg-[#141115]/75 flex justify-end"
        >
          <div
            onClick={e => e.stopPropagation()}
            className="w-full max-w-lg bg-[#FFF8F9] h-full border-l-2 border-[#141115] flex flex-col justify-between overflow-hidden"
          >
            {/* Header */}
            <div className="px-5 py-4 bg-[#141115] text-white border-b-2 border-[#141115] flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <ShoppingBag size={20} className="text-[#FF8FB3]" />
                <h3 id="cart-drawer-title" className="text-lg font-extrabold uppercase">
                  Tu Pedido de Paquetes
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowCartModal(false)}
                aria-label="Cerrar pedido"
                className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center border border-white/30 hover:bg-[#D4386C] transition-colors"
              >
                <X size={20} />
              </button>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              {cart.length === 0 ? (
                <div className="py-16 text-center space-y-4">
                  <Package size={44} className="mx-auto text-[#5C4D55]" />
                  <p className="text-base font-bold uppercase text-[#141115]">
                    Aún no has agregado paquetes
                  </p>
                  <button
                    type="button"
                    onClick={() => setShowCartModal(false)}
                    className="min-h-[44px] px-6 bg-[#D4386C] text-white border-2 border-[#141115] font-extrabold uppercase text-xs"
                  >
                    Explorar catálogo
                  </button>
                </div>
              ) : (
                <>
                  {/* Itemized Packages */}
                  <div className="space-y-3">
                    {cart.map(item => {
                      const info = calculateModaMielPack(item.product)
                      const lineTotal = info.fullPackagePrice * item.quantity
                      return (
                        <div
                          key={item.product.id}
                          className="bg-white border-2 border-[#141115] p-3.5 flex items-center justify-between gap-3"
                        >
                          <div className="min-w-0 flex-1 space-y-1">
                            <p className="font-extrabold uppercase text-sm text-[#141115] truncate">
                              {info.cleanName}
                            </p>
                            <p className="font-['JetBrains_Mono',monospace] text-xs text-[#5C4D55]">
                              {item.quantity} paq. × ({info.packQty} pzas × ${info.unitPrice}/pza)
                            </p>
                            <p className="font-['JetBrains_Mono',monospace] text-sm font-extrabold text-[#D4386C] tabular-nums">
                              ${lineTotal.toLocaleString('es-MX')} MXN
                            </p>
                          </div>

                          <div className="flex items-center border-2 border-[#141115] bg-[#FFF8F9]">
                            <button
                              type="button"
                              onClick={() => updateQuantity(item.product.id, -1)}
                              aria-label={`Reducir paquetes de ${info.cleanName}`}
                              className="min-w-[40px] min-h-[40px] flex items-center justify-center hover:bg-[#FCEEF2]"
                            >
                              {item.quantity === 1 ? <Trash2 size={15} /> : <Minus size={15} />}
                            </button>
                            <span className="px-2.5 font-['JetBrains_Mono',monospace] font-extrabold text-sm tabular-nums">
                              {item.quantity}
                            </span>
                            <button
                              type="button"
                              onClick={() => updateQuantity(item.product.id, 1)}
                              aria-label={`Aumentar paquetes de ${info.cleanName}`}
                              className="min-w-[40px] min-h-[40px] flex items-center justify-center hover:bg-[#FCEEF2]"
                            >
                              <Plus size={15} />
                            </button>
                          </div>
                        </div>
                      )
                    })}
                  </div>

                  {/* Buyer & Fulfillment Form (Shipping vs Mon/Tue/Sat Local 230 Pickup) */}
                  <form id="modamiel-checkout-form" onSubmit={handleCheckoutSubmit} className="border-2 border-[#141115] bg-white p-4 space-y-4">
                    <p className="font-['JetBrains_Mono',monospace] text-xs font-bold uppercase text-[#141115] border-b border-[#141115]/20 pb-2">
                      DATOS PARA SURTIR TU PEDIDO
                    </p>

                    <div>
                      <label
                        htmlFor="mm-buyer-name"
                        className="block font-['JetBrains_Mono',monospace] text-xs font-bold uppercase mb-1"
                      >
                        Tu Nombre o Boutique *
                      </label>
                      <input
                        id="mm-buyer-name"
                        required
                        type="text"
                        placeholder="Ej: Valeria · Boutique Luna"
                        value={buyerName}
                        onChange={e => setBuyerName(e.target.value)}
                        className="w-full min-h-[44px] px-3 bg-[#FFF8F9] border-2 border-[#141115] text-sm focus:outline-none focus:bg-white"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="mm-buyer-phone"
                        className="block font-['JetBrains_Mono',monospace] text-xs font-bold uppercase mb-1"
                      >
                        Tu WhatsApp (10 dígitos) *
                      </label>
                      <input
                        id="mm-buyer-phone"
                        required
                        type="tel"
                        inputMode="tel"
                        placeholder="443 000 0000"
                        value={buyerPhone}
                        onChange={e => setBuyerPhone(e.target.value)}
                        className="w-full min-h-[44px] px-3 bg-[#FFF8F9] border-2 border-[#141115] text-sm focus:outline-none focus:bg-white"
                      />
                    </div>

                    <div className="space-y-2">
                      <span className="block font-['JetBrains_Mono',monospace] text-xs font-bold uppercase">
                        Método de entrega *
                      </span>
                      <div className="grid grid-cols-2 border-2 border-[#141115] font-['JetBrains_Mono',monospace] text-xs font-bold uppercase">
                        <button
                          type="button"
                          onClick={() => setDeliveryMode('shipping')}
                          className={`min-h-[44px] px-2 ${
                            deliveryMode === 'shipping'
                              ? 'bg-[#141115] text-white'
                              : 'bg-[#FFF8F9] text-[#141115]'
                          }`}
                        >
                          ENVÍO A MÉXICO
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeliveryMode('pickup')}
                          className={`min-h-[44px] px-2 border-l-2 border-[#141115] ${
                            deliveryMode === 'pickup'
                              ? 'bg-[#D4386C] text-white'
                              : 'bg-[#FFF8F9] text-[#141115]'
                          }`}
                        >
                          LOCAL 230
                        </button>
                      </div>
                    </div>

                    {deliveryMode === 'shipping' ? (
                      <div>
                        <label
                          htmlFor="mm-city"
                          className="block font-['JetBrains_Mono',monospace] text-xs font-bold uppercase mb-1"
                        >
                          Ciudad y Estado de destino *
                        </label>
                        <input
                          id="mm-city"
                          required
                          type="text"
                          placeholder="Ej: Querétaro, Qro. o Guadalajara, Jal."
                          value={shippingCity}
                          onChange={e => setShippingCity(e.target.value)}
                          className="w-full min-h-[44px] px-3 bg-[#FFF8F9] border-2 border-[#141115] text-sm focus:outline-none focus:bg-white"
                        />
                      </div>
                    ) : (
                      <div className="space-y-2 bg-[#FCEEF2] p-3 border border-[#141115]">
                        <p className="font-['JetBrains_Mono',monospace] text-xs font-bold uppercase text-[#141115]">
                          Plaza Texticuitzeo · Pasillo 3 Local 230
                        </p>
                        <p className="text-xs text-[#3D3238]">
                          El local abre <strong>únicamente Lunes, Martes y Sábado</strong>. ¿Qué día pasas por tu pedido?
                        </p>
                        <div className="grid grid-cols-3 gap-2 pt-1 font-['JetBrains_Mono',monospace] text-xs font-bold uppercase">
                          {(['Lunes', 'Martes', 'Sábado'] as const).map(day => (
                            <button
                              key={day}
                              type="button"
                              onClick={() => setPickupDay(day)}
                              className={`min-h-[40px] border-2 border-[#141115] ${
                                pickupDay === day
                                  ? 'bg-[#141115] text-white'
                                  : 'bg-white text-[#141115]'
                              }`}
                            >
                              {day}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {checkoutError && (
                      <p className="text-xs font-bold text-[#B52656]">{checkoutError}</p>
                    )}
                  </form>
                </>
              )}
            </div>

            {/* Footer Totals & Direct WhatsApp Submit */}
            {cart.length > 0 && (
              <div className="p-5 bg-white border-t-2 border-[#141115] space-y-3">
                <div className="flex items-baseline justify-between">
                  <span className="font-['JetBrains_Mono',monospace] text-xs font-bold uppercase text-[#5C4D55]">
                    {totalCartPacks} PAQUETES ({totalCartPieces} PIEZAS)
                  </span>
                  <span className="font-['JetBrains_Mono',monospace] text-2xl font-extrabold text-[#141115] tabular-nums">
                    ${totalCartPrice.toLocaleString('es-MX')} MXN
                  </span>
                </div>

                <p className="text-xs text-[#5C4D55] leading-snug">
                  Al enviar, confirmamos existencias, colores, pago y políticas de entrega directo contigo en WhatsApp.
                </p>

                <button
                  type="submit"
                  form="modamiel-checkout-form"
                  disabled={submittingOrder || isDemoMode}
                  className="w-full min-h-[52px] px-5 bg-[#128C7E] hover:bg-[#0E6F64] text-white border-2 border-[#141115] font-extrabold uppercase text-sm tracking-wider shadow-[4px_4px_0px_#141115] disabled:opacity-50 flex items-center justify-center gap-2 transition-colors"
                >
                  <span>
                    {submittingOrder
                      ? 'Generando solicitud...'
                      : 'Solicitar pedido por WhatsApp'}
                  </span>
                  <ArrowUpRight size={18} />
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* POST-CHECKOUT CONFIRMATION & WHATSAPP FALLBACK MODAL                */}
      {/* =================================================================== */}
      {showSuccessModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="order-ready-title"
          onClick={() => setShowSuccessModal(false)}
          className="fixed inset-0 z-50 bg-[#141115]/80 flex items-center justify-center p-4"
        >
          <div
            onClick={e => e.stopPropagation()}
            className="bg-[#FFF8F9] border-2 border-[#141115] shadow-[8px_8px_0px_#D4386C] max-w-md w-full p-6 sm:p-8 space-y-5"
          >
            <div className="w-12 h-12 bg-[#128C7E] text-white border-2 border-[#141115] flex items-center justify-center">
              <Check size={26} />
            </div>

            <div className="space-y-2">
              <h3 id="order-ready-title" className="text-2xl font-extrabold uppercase">
                Envía el mensaje en WhatsApp para finalizar
              </h3>
              <p className="text-sm text-[#3D3238] leading-relaxed">
                {posSavedOk
                  ? 'Tu pedido ya fue notificado a mostrador. Si WhatsApp no se abrió automáticamente, toca el botón verde de abajo para enviarnos tu confirmación.'
                  : 'Toca el botón verde de abajo para enviarnos tu pedido directo por WhatsApp y apartar tus paquetes.'}
              </p>
            </div>

            <div className="space-y-2.5">
              <a
                href={lastOrderWaUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full min-h-[48px] px-5 bg-[#128C7E] hover:bg-[#0E6F64] text-white border-2 border-[#141115] font-extrabold uppercase text-xs tracking-wider shadow-[4px_4px_0px_#141115] flex items-center justify-center gap-2"
              >
                <span>Abrir WhatsApp con mi pedido</span>
                <ArrowUpRight size={17} />
              </a>

              <button
                type="button"
                onClick={handleCopyOrder}
                className="w-full min-h-[44px] px-5 bg-white hover:bg-[#FCEEF2] text-[#141115] border-2 border-[#141115] font-bold uppercase text-xs flex items-center justify-center gap-2"
              >
                <Copy size={15} />
                <span>{copiedOrder ? '¡Pedido copiado!' : 'Copiar resumen del pedido'}</span>
              </button>

              <button
                type="button"
                onClick={() => setShowSuccessModal(false)}
                className="w-full min-h-[44px] px-5 bg-[#FCEEF2] text-[#141115] border-2 border-[#141115] font-bold uppercase text-xs"
              >
                Volver al catálogo
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
