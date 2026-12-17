import { useState, useEffect } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  Shield,
  HelpCircle,
  ShoppingBag,
  ShoppingCart,
  Shirt,
  Heart,
  QrCode,
  Sparkles,
  Search,
  MessageCircle,
  Plus,
  Minus,
  CheckCircle,
  Package,
  UserCheck
} from 'lucide-react'
import supabaseService from '@/services/supabaseService'
import { useAppStore } from '@/store/appStore'
import { Product } from '@/types'

interface CartItem {
  product: Product
  quantity: number
}

export default function ModaMielBrandPage() {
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
  const [searchTerm, setSearchTerm] = useState('')
  const [selectedCategory, setSelectedCategory] = useState<string>('Todos')
  const [cart, setCart] = useState<CartItem[]>([])
  const [showCartModal, setShowCartModal] = useState(false)

  // Package presets fallback if DB is empty for demo
  const fallbackPackages: Product[] = [
    {
      id: 'mm-pkg-1',
      name: 'Paquete Vestidos de Temporada (Mayoreo)',
      description: 'Lote de 6 vestidos surtidos de alta calidad para boutique.',
      price: 1800,
      category: 'Vestidos',
      packQuantity: 6,
      sku: 'MM-VES-06',
      stock: 25,
      isAvailable: true,
      imageUrl: 'https://images.unsplash.com/photo-1515372039744-b8f02a3ae446?auto=format&fit=crop&w=600&q=80',
      createdAt: new Date(),
      updatedAt: new Date(),
      hasInventory: true,
      active: true
    },
    {
      id: 'mm-pkg-2',
      name: 'Paquete Blusas Moda Importación',
      description: 'Paquete de 12 blusas tendencias actuales en colores de temporada.',
      price: 2400,
      category: 'Blusas',
      packQuantity: 12,
      sku: 'MM-BLU-12',
      stock: 40,
      isAvailable: true,
      imageUrl: 'https://images.unsplash.com/photo-1564257631407-4deb1f99d992?auto=format&fit=crop&w=600&q=80',
      createdAt: new Date(),
      updatedAt: new Date(),
      hasInventory: true,
      active: true
    },
    {
      id: 'mm-pkg-3',
      name: 'Paquete Conjuntos Femeninos Trendy',
      description: 'Lote de 6 conjuntos de saco y pantalón/falda de vestir.',
      price: 3200,
      category: 'Conjuntos',
      packQuantity: 6,
      sku: 'MM-CNJ-06',
      stock: 18,
      isAvailable: true,
      imageUrl: 'https://images.unsplash.com/photo-1539109136881-3be0616acf4b?auto=format&fit=crop&w=600&q=80',
      createdAt: new Date(),
      updatedAt: new Date(),
      hasInventory: true,
      active: true
    },
    {
      id: 'mm-pkg-4',
      name: 'Paquete Jeans Premium Stretch',
      description: 'Paquete de 10 jeans mezclilla stretch corte colombiano.',
      price: 3500,
      category: 'Jeans',
      packQuantity: 10,
      sku: 'MM-[#JNS]-10',
      stock: 30,
      isAvailable: true,
      imageUrl: 'https://images.unsplash.com/photo-1541099649105-f69ad21f3246?auto=format&fit=crop&w=600&q=80',
      createdAt: new Date(),
      updatedAt: new Date(),
      hasInventory: true,
      active: true
    }
  ]

  useEffect(() => {
    const loadStoreProducts = async () => {
      setLoading(true)
      console.log('🔍 [ModaMielMX] Descargando catálogo web en tiempo real...')

      try {
        const fetchedProducts = await supabaseService.getPublicProducts('modamiel')
        console.log('📦 [ModaMielMX] Productos obtenidos:', fetchedProducts?.length || 0)

        if (fetchedProducts && fetchedProducts.length > 0) {
          setProducts(fetchedProducts)
          setLoading(false)
          return
        }
      } catch (e) {
        console.error('❌ [ModaMielMX] Error descargando productos:', e)
      }

      console.warn('⚠️ [ModaMielMX] Usando productos de demostración por omisión (fallbackPackages)')
      setProducts(fallbackPackages)
      setLoading(false)
    }
    loadStoreProducts()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const categories = ['Todos', ...Array.from(new Set(products.map(p => p.category || 'General')))]

  const filteredProducts = products.filter(p => {
    const term = searchTerm.toLowerCase()
    const matchesSearch =
      p.name.toLowerCase().includes(term) ||
      (p.sku && p.sku.toLowerCase().includes(term)) ||
      (p.barcode && p.barcode.toLowerCase().includes(term)) ||
      (p.description && p.description.toLowerCase().includes(term))
    const matchesCat = selectedCategory === 'Todos' || p.category === selectedCategory
    return matchesSearch && matchesCat
  })

  // 🔍 Helper para calcular detalles de paquete exactos sin inventar números ficticios
  const calculatePackageItemDetails = (product: any) => {
    let parsedDesc: any = {}
    if (product.description && typeof product.description === 'string' && product.description.trim().startsWith('{')) {
      try {
        parsedDesc = JSON.parse(product.description)
      } catch { /* ignore */ }
    }

    const explicitPackQty = Number(
      product.packQuantity ||
      (product as any).pack_quantity ||
      (product as any).pack_qty ||
      parsedDesc.packQty ||
      parsedDesc.pack_quantity ||
      product.wholesale_min_qty ||
      product.wholesaleMinQty ||
      0
    )

    const hasExplicitPackQty = explicitPackQty > 1
    const packQty = hasExplicitPackQty ? explicitPackQty : 1

    const rawPrice = Number(product.price || 0)
    const wholesalePrice = Number(product.wholesalePrice || (product as any).wholesale_price || parsedDesc.wholesalePrice || 0)
    const packPrice = Number((product as any).packPrice || (product as any).pack_price || parsedDesc.packPrice || 0)

    let extractedPriceFromName: number | null = null
    const nameStr = product.name || ''
    if (nameStr.includes('$')) {
      const afterDollar = nameStr.split('$')[1] || ''
      const parsedNum = parseFloat(afterDollar)
      if (!isNaN(parsedNum) && parsedNum > 0) {
        extractedPriceFromName = parsedNum
      }
    }

    let unitPackPrice = rawPrice
    if (extractedPriceFromName !== null && extractedPriceFromName > 0) {
      unitPackPrice = extractedPriceFromName
    } else if (packPrice > 0) {
      unitPackPrice = packPrice > rawPrice * 2 && hasExplicitPackQty ? packPrice / packQty : packPrice
    } else if (wholesalePrice > 0) {
      unitPackPrice = wholesalePrice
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
    cleanName = cleanName.trim()
    if (!cleanName) cleanName = nameStr || 'Producto'

    let fullPackagePrice = unitPackPrice
    if (hasExplicitPackQty) {
      fullPackagePrice = Math.round(unitPackPrice * packQty)
      if (rawPrice > 500 && rawPrice > unitPackPrice * 2) {
        fullPackagePrice = Math.round(rawPrice)
      }
    }

    return {
      cleanName,
      unitPackPrice,
      packQty,
      hasExplicitPackQty,
      fullPackagePrice
    }
  }

  const addToCart = (product: Product) => {
    setCart(prev => {
      const existing = prev.find(item => item.product.id === product.id)
      if (existing) {
        return prev.map(item =>
          item.product.id === product.id ? { ...item, quantity: item.quantity + 1 } : item
        )
      }
      return [...prev, { product, quantity: 1 }]
    })
  }

  const updateQuantity = (productId: string, delta: number) => {
    setCart(prev =>
      prev
        .map(item => {
          if (item.product.id === productId) {
            const newQty = item.quantity + delta
            return newQty > 0 ? { ...item, quantity: newQty } : null
          }
          return item
        })
        .filter(Boolean) as CartItem[]
    )
  }

  const totalCartCount = cart.reduce((acc, item) => acc + item.quantity, 0)
  const totalCartPrice = cart.reduce((acc, item) => {
    const details = calculatePackageItemDetails(item.product)
    return acc + (details.fullPackagePrice * item.quantity)
  }, 0)

  const [showSuccessModal, setShowSuccessModal] = useState(false)
  const [lastOrderText, setLastOrderText] = useState('')
  const [, setLastOrderItems] = useState<CartItem[]>([])

  const sendWhatsAppOrder = async () => {
    if (cart.length === 0) return

    const currentCart = [...cart]
    const orderLines = currentCart.map(item => {
      const details = calculatePackageItemDetails(item.product)
      const total = details.fullPackagePrice * item.quantity
      const pzaInfo = details.hasExplicitPackQty ? ` de ${details.packQty} pzas @ $${details.unitPackPrice}/pza` : ''
      return `• *${details.cleanName}* (${item.quantity} Paquete${item.quantity > 1 ? 's' : ''}${pzaInfo}) - *$${total.toLocaleString()} MXN*`
    })
    const text = `Hola *Moda Miel MX* 🐞, quiero realizar el siguiente pedido por paquete desde su tienda web:\n\n${orderLines.join('\n')}\n\n*TOTAL:* $${totalCartPrice.toLocaleString()} MXN\n*Ubicación de entrega/recogida:* Pasillo 3 Local 230.\n¡Muchas gracias!`

    setLastOrderText(text)
    setLastOrderItems(currentCart)
    setShowCartModal(false)
    setShowSuccessModal(true)

    // 📦 Registrar en Supabase en segundo plano para notificar a la caja en el POS
    try {
      const org = await supabaseService.getOrganizationBySlug('modamiel')
      const targetOrgId = org?.id || '1b498fa6-aca5-428c-9bdd-01e6fea30316'
      if (targetOrgId) {
        await supabaseService.createEcommerceOrder({
          organization_id: targetOrgId,
          customer_name: 'Cliente Web WhatsApp',
          customer_phone: 'Pendiente WhatsApp',
          items: currentCart.map(i => ({
            id: i.product.id,
            name: i.product.name,
            quantity: i.quantity,
            price: i.product.price,
            packQuantity: Number(i.product.packQuantity) > 0 ? Number(i.product.packQuantity) : 1
          })),
          total: totalCartPrice,
          status: 'pending',
          channel: 'whatsapp_web',
          created_at: new Date().toISOString()
        })
      }
    } catch (e) {
      console.info('Pedido registrado localmente', e)
    }

    setCart([])
  }

  return (
    <div className="min-h-screen bg-[#FFF5F7] text-slate-900 font-sans selection:bg-pink-200">
      {/* 🛡️ Barra de Colaborador Autenticado (Acceso rápido a POS y Admin) */}
      {currentUser && (
        <div className="bg-slate-900 border-b border-slate-800 text-white px-4 py-2.5 text-xs sticky top-0 z-50 shadow-md">
          <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
              <span className="text-slate-300">Sesión activa:</span>
              <strong className="text-white font-bold">{currentUser.name || currentUser.email}</strong>
              <span className="bg-emerald-950 text-emerald-300 border border-emerald-500/40 text-[10px] px-2 py-0.5 rounded-full font-black uppercase">
                {currentUser.role}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <Link
                to="/pos"
                className="bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black px-4 py-1.5 rounded-xl transition-all flex items-center gap-1.5 shadow-md shadow-emerald-500/20 hover:scale-105"
              >
                <ShoppingCart size={15} />
                <span>Ir al Punto de Venta (POS)</span>
              </Link>
              <Link
                to="/admin"
                className="bg-slate-800 hover:bg-slate-700 text-slate-200 hover:text-white font-bold px-3 py-1.5 rounded-xl border border-slate-700 transition-all flex items-center gap-1.5"
              >
                <Shield size={14} />
                <span>Admin</span>
              </Link>
            </div>
          </div>
        </div>
      )}

      {/* 🌸 Top Navigation Bar */}
      <div className={`bg-[#E62E6B] text-white shadow-md ${currentUser ? 'relative' : 'sticky top-0'} z-40 border-b-2 border-pink-300`}>
        <div className="max-w-6xl mx-auto px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-white text-[#E62E6B] rounded-2xl flex items-center justify-center font-black text-xl shadow-md border-2 border-pink-200">
              🐞
            </div>
            <div>
              <h1 className="font-['Playfair_Display',Georgia,serif] text-lg sm:text-xl font-black text-white tracking-tight">
                Moda Miel MX
              </h1>
              <p className="text-[10px] text-pink-100 font-bold uppercase tracking-widest">
                Tienda de Importación · Pasillo 3 Local 230
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {/* Cart Button */}
            {totalCartCount > 0 && (
              <button
                onClick={() => setShowCartModal(true)}
                className="bg-white text-[#E62E6B] hover:bg-pink-50 px-4 py-2 rounded-2xl font-black text-sm flex items-center gap-2 shadow-lg transition-all animate-bounce"
              >
                <ShoppingBag size={18} />
                <span>{totalCartCount} paq.</span>
                <span className="bg-[#E62E6B] text-white px-2 py-0.5 rounded-full text-xs">
                  ${totalCartPrice.toLocaleString()}
                </span>
              </button>
            )}

            {/* Staff / POS Button */}
            {currentUser ? (
              <div className="flex items-center gap-2">
                <Link
                  to="/pos"
                  className="bg-white text-[#E62E6B] hover:bg-pink-50 font-black px-4 py-2 rounded-2xl text-xs sm:text-sm transition-all flex items-center gap-2 shadow-lg"
                  title="Abrir el Punto de Venta para cobrar y registrar ventas"
                >
                  <ShoppingCart size={16} className="text-[#E62E6B]" />
                  <span>Abrir POS</span>
                </Link>
                <Link
                  to="/admin"
                  className="bg-pink-950/40 hover:bg-pink-950/60 border border-pink-300/40 text-white font-bold px-3 py-2 rounded-2xl text-xs sm:text-sm transition-all flex items-center gap-1.5"
                  title="Panel de Administración"
                >
                  <Shield size={15} />
                  <span className="hidden sm:inline">Admin</span>
                </Link>
              </div>
            ) : (
              <Link
                to="/login?brand=modamiel"
                className="bg-pink-950/40 hover:bg-pink-950/60 border border-pink-300/40 text-white font-bold px-3.5 py-2 rounded-2xl text-xs sm:text-sm transition-all flex items-center gap-2"
                title="Acceso restringido a colaboradores autorizados de Moda Miel MX"
              >
                <UserCheck size={16} className="text-pink-200" />
                <span>Acceso a Colaboradores</span>
              </Link>
            )}
          </div>
        </div>
      </div>

      <div className="max-w-6xl mx-auto px-4 py-8 space-y-12">
        {/* 🌸 BRAND FLYER HERO SECTION (Exact Flyer Design with Catarina Mariquita 🐞) */}
        <div className="relative bg-white rounded-3xl p-8 sm:p-14 shadow-xl border-4 border-pink-100 text-center overflow-hidden">
          {/* Decorative Background Accents */}
          <div className="absolute -top-12 -left-12 w-40 h-40 bg-pink-100/60 rounded-full blur-2xl pointer-events-none" />
          <div className="absolute -bottom-12 -right-12 w-40 h-40 bg-pink-200/50 rounded-full blur-2xl pointer-events-none" />

          {/* Powered by Badge */}
          <div className="inline-flex items-center gap-2 bg-pink-50 text-[#E62E6B] border border-pink-200 px-4 py-1.5 rounded-full text-xs font-black tracking-wider uppercase mb-6 shadow-xs">
            <Sparkles size={14} className="animate-spin text-[#E62E6B]" style={{ animationDuration: '4s' }} />
            TIENDA OFICIAL · SITIO WEB & E-COMMERCE MAYOREO
          </div>

          {/* Main Brand Header Typography */}
          <div className="relative inline-block mb-4">
            <div className="flex flex-col sm:flex-row items-center justify-center gap-2 sm:gap-4">
              <span className="font-['Playfair_Display',Georgia,serif] text-5xl sm:text-7xl font-extrabold text-slate-900 tracking-tight">
                Moda
              </span>
              <div className="relative flex items-center">
                <span className="font-['Dancing_Script',cursive] text-6xl sm:text-8xl font-bold text-[#E62E6B] leading-none drop-shadow-xs">
                  Miel
                </span>
                {/* Floating Catarina Mascot 🐞 */}
                <div
                  className="ml-2 sm:ml-3 transform -rotate-12 bg-pink-100 border border-pink-300 p-2 sm:p-2.5 rounded-full shadow-md animate-bounce"
                  style={{ animationDuration: '3s' }}
                >
                  <span className="text-3xl sm:text-4xl" role="img" aria-label="Catarina Moda Miel">
                    🐞
                  </span>
                </div>
              </div>
            </div>

            {/* Subtitle Hearts MX */}
            <div className="flex items-center justify-center gap-2 mt-2 text-[#E62E6B] font-black text-xl tracking-widest uppercase">
              <Heart size={18} fill="#E62E6B" />
              <span>M X</span>
              <Heart size={18} fill="#E62E6B" />
            </div>
          </div>

          {/* Ribbon Banner: TODO POR PAQUETE */}
          <div className="my-6 max-w-md mx-auto">
            <div className="bg-[#E62E6B] text-white font-extrabold text-lg sm:text-xl py-2.5 px-6 rounded-2xl shadow-md border-2 border-white tracking-wider uppercase flex items-center justify-between">
              <span className="text-pink-200 text-sm">❮❮</span>
              <span>TODO POR PAQUETE</span>
              <span className="text-pink-200 text-sm">❯❯</span>
            </div>
          </div>

          {/* Main Location Badge (PASILLO 3 LOCAL 230) */}
          <div className="my-8 max-w-lg mx-auto">
            <div className="bg-[#1A1A1A] text-white p-5 sm:p-7 rounded-[2.5rem] border-4 border-[#E62E6B] shadow-2xl transition-transform hover:scale-[1.02] duration-300">
              <div className="font-['Outfit',sans-serif] text-3xl sm:text-5xl font-black tracking-tight text-white uppercase drop-shadow-sm">
                PASILLO 3
              </div>
              <div className="font-['Outfit',sans-serif] text-4xl sm:text-6xl font-black tracking-tight text-[#E62E6B] uppercase drop-shadow-md mt-1">
                LOCAL 230
              </div>
            </div>
          </div>

          {/* Feature Pills (Hacemos Envíos · Contacto · Marcas de Moda) */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 pt-4 max-w-3xl mx-auto items-center">
            {/* Pill 1: Hacemos Envíos */}
            <div className="bg-pink-50 border border-pink-200 p-5 rounded-2xl flex flex-col items-center justify-center gap-2 text-center hover:shadow-md transition-shadow">
              <div className="w-14 h-14 bg-[#E62E6B] text-white rounded-full flex items-center justify-center shadow-md">
                <ShoppingBag size={26} />
              </div>
              <span className="font-black text-slate-900 tracking-wide uppercase text-sm mt-1">
                HACEMOS ENVÍOS
              </span>
            </div>

            {/* Pill 2: Contacto WhatsApp / QR */}
            <div className="bg-white border-2 border-pink-200 p-4 rounded-2xl flex flex-col items-center justify-center gap-2 text-center shadow-sm hover:shadow-md transition-shadow">
              <span className="font-['Dancing_Script',cursive] text-2xl font-bold text-slate-800">
                Contáctanos
              </span>
              <div className="bg-slate-50 border border-slate-200 p-2 rounded-xl">
                <QrCode size={64} className="text-slate-900" />
              </div>
              <span className="text-xs font-bold text-slate-500">Tienda de Importación Mx</span>
            </div>

            {/* Pill 3: Marcas de Moda */}
            <div className="bg-pink-50 border border-pink-200 p-5 rounded-2xl flex flex-col items-center justify-center gap-2 text-center hover:shadow-md transition-shadow">
              <div className="w-14 h-14 bg-[#1A1A1A] text-white rounded-full flex items-center justify-center shadow-md">
                <Shirt size={26} />
              </div>
              <span className="font-black text-slate-900 tracking-wide uppercase text-sm mt-1">
                MARCAS DE MODA
              </span>
            </div>
          </div>
        </div>

        {/* 🛍️ LIVE PUBLIC E-COMMERCE CATALOG SECTION */}
        <div className="bg-white rounded-3xl p-6 sm:p-10 shadow-lg border border-pink-100 space-y-8">
          <div className="flex flex-col md:flex-row items-center justify-between gap-4 border-b border-pink-100 pb-6">
            <div>
              <h2 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight font-['Playfair_Display',serif]">
                Catálogo de Paquetes en Existencia 📦
              </h2>
              <p className="text-slate-500 text-sm font-medium mt-1">
                Precios especiales de mayoreo. Elige tus paquetes y recíbelos por envío o recógelos en Pasillo 3 Local 230.
              </p>
            </div>

            {/* Search Input */}
            <div className="relative w-full md:w-72">
              <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-pink-400" size={18} />
              <input
                type="text"
                placeholder="Buscar prenda o lote..."
                value={searchTerm}
                onChange={e => setSearchTerm(e.target.value)}
                className="w-full pl-11 pr-4 py-2.5 bg-pink-50/50 border border-pink-200 rounded-2xl text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-[#E62E6B] transition-all"
              />
            </div>
          </div>

          {/* Category Filter Pills */}
          <div className="flex items-center gap-2 overflow-x-auto pb-2 scrollbar-none">
            {categories.map(cat => (
              <button
                key={cat}
                onClick={() => setSelectedCategory(cat)}
                className={`px-4 py-2 rounded-2xl text-xs font-black whitespace-nowrap transition-all ${
                  selectedCategory === cat
                    ? 'bg-[#E62E6B] text-white shadow-md scale-105'
                    : 'bg-pink-50 text-slate-700 hover:bg-pink-100 border border-pink-100'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          {/* Products Grid */}
          {loading ? (
            <div className="py-16 text-center">
              <div className="w-12 h-12 border-4 border-[#E62E6B] border-t-transparent rounded-full animate-spin mx-auto mb-3" />
              <p className="font-bold text-slate-400 text-sm">Cargando paquetes de mayoreo...</p>
            </div>
          ) : filteredProducts.length === 0 ? (
            <div className="py-12 text-center bg-pink-50/50 rounded-2xl border border-pink-100">
              <Package size={40} className="text-pink-300 mx-auto mb-2" />
              <p className="font-bold text-slate-700">No encontramos paquetes para esta búsqueda</p>
              <button
                onClick={() => {
                  setSearchTerm('')
                  setSelectedCategory('Todos')
                }}
                className="mt-3 text-xs font-black text-[#E62E6B] underline"
              >
                Ver todos los paquetes
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
              {filteredProducts.map(product => {
                const inCart = cart.find(item => item.product.id === product.id)
                const details = calculatePackageItemDetails(product)

                return (
                  <div
                    key={product.id}
                    className="bg-white border-2 border-pink-100 rounded-3xl overflow-hidden shadow-sm hover:shadow-xl transition-all duration-300 flex flex-col group"
                  >
                    {/* 🖼️ Imagen Completa (object-contain sin cortar prendar) */}
                    <div className="relative h-64 bg-slate-50/80 p-3 flex items-center justify-center overflow-hidden border-b border-slate-100">
                      <img
                        loading="lazy"
                        decoding="async"
                        src={
                          product.imageUrl ||
                          product.image ||
                          'https://images.unsplash.com/photo-1489987707025-afc232f7ea0f?auto=format&fit=crop&w=600&q=80'
                        }
                        alt={details.cleanName}
                        className="max-h-full max-w-full object-contain drop-shadow-sm group-hover:scale-105 transition-transform duration-500"
                      />
                      <div className="absolute top-3 left-3 bg-[#E62E6B] text-white px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-wider shadow-md">
                        {details.hasExplicitPackQty ? `PAQUETE DE ${details.packQty} PIEZAS` : 'PAQUETE DE MAYOREO'}
                      </div>
                    </div>

                    <div className="p-5 flex-1 flex flex-col justify-between space-y-4">
                      <div>
                        <div className="flex items-center gap-1.5 flex-wrap mb-1">
                          {(product.sku || (product as any).barcode) && (
                            <span className="bg-amber-100 text-amber-900 font-mono font-black text-[10px] px-1.5 py-0.5 rounded border border-amber-300 shadow-xs">
                              SKU: {product.sku || (product as any).barcode}
                            </span>
                          )}
                          <span className="text-[10px] font-bold text-[#E62E6B] uppercase tracking-wider">
                            {product.category || 'Mayoreo'}
                          </span>
                        </div>
                        <h3 className="font-bold text-slate-900 text-base leading-tight mt-1">
                          {details.cleanName}
                        </h3>
                        <p className="text-xs text-slate-500 mt-1 line-clamp-2">
                          {(() => {
                            let desc = product.description || ''
                            while (typeof desc === 'string' && desc.trim().startsWith('{')) {
                              try {
                                const parsed = JSON.parse(desc)
                                desc = typeof parsed === 'string' ? parsed : (parsed.description || '')
                              } catch (e) {
                                break
                              }
                            }
                            if (typeof desc !== 'string' || desc.includes('{') || !desc.trim()) {
                              return `Paquete surtido de ${product.category || 'moda'} para boutique.`
                            }
                            return desc.trim()
                          })()}
                        </p>
                      </div>

                      <div className="pt-3 border-t border-pink-100 flex items-center justify-between">
                        <div>
                          <span className="text-[10px] font-bold text-slate-400 block uppercase tracking-wider">
                            {details.hasExplicitPackQty ? 'Precio por Pieza en Paquete' : 'Precio por Paquete'}
                          </span>
                          <div className="flex items-baseline gap-1">
                            <span className="text-2xl font-black text-[#E62E6B]">
                              ${details.hasExplicitPackQty ? details.unitPackPrice.toFixed(0) : details.fullPackagePrice.toLocaleString()}
                            </span>
                            <span className="text-xs font-bold text-slate-500">
                              {details.hasExplicitPackQty ? 'MXN / pza' : 'MXN'}
                            </span>
                          </div>
                          <span className="text-[9px] font-bold text-emerald-600 block mt-0.5">
                            {details.hasExplicitPackQty ? `(Lote surtido de ${details.packQty} pzas)` : '(Venta por Paquete Surtido)'}
                          </span>
                        </div>

                        {inCart ? (
                          <div className="flex items-center gap-2 bg-pink-100 border border-pink-300 rounded-2xl px-2 py-1">
                            <button
                              onClick={() => updateQuantity(product.id, -1)}
                              className="w-7 h-7 bg-white text-[#E62E6B] rounded-xl flex items-center justify-center font-black shadow-xs active:scale-95"
                            >
                              <Minus size={14} />
                            </button>
                            <span className="font-black text-sm text-[#E62E6B] px-1">
                              {inCart.quantity}
                            </span>
                            <button
                              onClick={() => updateQuantity(product.id, 1)}
                              className="w-7 h-7 bg-[#E62E6B] text-white rounded-xl flex items-center justify-center font-black shadow-xs active:scale-95"
                            >
                              <Plus size={14} />
                            </button>
                          </div>
                        ) : (
                          <button
                            onClick={() => addToCart(product)}
                            className="bg-[#E62E6B] hover:bg-[#C41E53] text-white px-4 py-2.5 rounded-2xl font-bold text-xs flex items-center gap-1.5 shadow-md active:scale-95 transition-all"
                          >
                            <Plus size={16} />
                            Agregar
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>

        {/* 📜 GOOGLE OAUTH VERIFICATION & LEGAL DISCLOSURES SECTION */}
        <div className="bg-white rounded-3xl p-8 sm:p-12 shadow-sm border border-pink-100 space-y-10">
          <div className="border-b border-slate-100 pb-6 flex flex-col md:flex-row items-center justify-between gap-6">
            <div className="text-center md:text-left">
              <h3 className="text-2xl font-black text-slate-900 tracking-tight">
                Moda Miel MX · Powered by Reisbloc
              </h3>
              <p className="text-slate-500 font-medium mt-1">
                Página Web Oficial & Sistema POS SaaS Registrado
              </p>
            </div>
            <div className="flex items-center gap-3 bg-slate-50 p-3 rounded-2xl border border-slate-100 shrink-0">
              <div className="w-10 h-10 rounded-xl bg-[#E62E6B] text-white font-black text-xs flex items-center justify-center text-center">
                MM
              </div>
              <div className="text-xs font-bold text-slate-400">
                POWERED BY<br />
                <span className="text-pink-600 text-sm font-black">REISBLOC</span>
              </div>
            </div>
          </div>

          <section className="bg-pink-50/50 rounded-2xl p-6 border border-pink-100">
            <div className="flex gap-4">
              <Shield className="text-[#E62E6B] shrink-0 mt-1" size={24} />
              <div>
                <h4 className="text-lg font-bold text-slate-900 mb-2">
                  Declaración de Uso Limitado de Datos de Google (Google API Disclosure)
                </h4>
                <p className="text-sm text-slate-600 leading-relaxed">
                  El inicio de sesión mediante Google OAuth 2.0 se utiliza exclusivamente para validar la identidad de empleados contratados por Moda Miel MX. No vendemos ni compartimos datos con terceros.
                </p>
              </div>
            </div>
          </section>

          <section className="bg-slate-50 rounded-2xl p-6 border border-slate-100 flex items-center gap-4">
            <HelpCircle className="text-slate-500 shrink-0" size={24} />
            <div className="text-xs md:text-sm text-slate-600">
              <strong>¿Dudas sobre pedidos o atención en tienda?</strong><br />
              Visítanos en <strong>Pasillo 3 Local 230</strong> o escríbenos directamente por WhatsApp.
            </div>
          </section>
        </div>
      </div>

      {/* 🛒 FLOATING CART DRAWER / MODAL */}
      {showCartModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white rounded-t-3xl sm:rounded-3xl w-full max-w-lg p-6 sm:p-8 space-y-6 max-h-[90vh] overflow-y-auto shadow-2xl animate-fadeIn">
            <div className="flex items-center justify-between border-b border-pink-100 pb-4">
              <div className="flex items-center gap-2">
                <ShoppingBag className="text-[#E62E6B]" size={24} />
                <h3 className="text-xl font-black text-slate-900">Tu Pedido de Paquetes</h3>
              </div>
              <button
                onClick={() => setShowCartModal(false)}
                className="text-slate-400 hover:text-slate-600 font-bold text-sm"
              >
                ✕ Cerrar
              </button>
            </div>

            {cart.length === 0 ? (
              <p className="text-center text-slate-500 py-8 font-medium">Tu carrito está vacío</p>
            ) : (
              <div className="space-y-4">
                {cart.map(item => {
                  const details = calculatePackageItemDetails(item.product)
                  const itemTotalPrice = details.fullPackagePrice * item.quantity

                  return (
                    <div
                      key={item.product.id}
                      className="flex items-center justify-between p-3.5 bg-pink-50/60 border border-pink-100 rounded-2xl"
                    >
                      <div className="flex-1 pr-3">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {(item.product.sku || (item.product as any).barcode) && (
                            <span className="bg-amber-200 text-slate-900 font-mono font-black text-[10px] px-1.5 py-0.5 rounded border border-amber-300">
                              SKU: {item.product.sku || (item.product as any).barcode}
                            </span>
                          )}
                          <h4 className="font-bold text-slate-900 text-sm leading-tight">
                            {details.cleanName}
                          </h4>
                        </div>
                        <div className="flex flex-col gap-0.5 mt-0.5">
                          <span className="text-xs text-[#E62E6B] font-black">
                            ${itemTotalPrice.toLocaleString()} MXN
                          </span>
                          <span className="text-[10px] text-slate-500 font-bold">
                            {item.quantity} {item.quantity === 1 ? 'Paquete' : 'Paquetes'} ({details.packQty} pzas c/u @ ${details.unitPackPrice}/pza)
                          </span>
                        </div>
                      </div>

                    <div className="flex items-center gap-2 bg-white border border-pink-200 rounded-xl px-2 py-1">
                      <button
                        onClick={() => updateQuantity(item.product.id, -1)}
                        className="w-6 h-6 text-[#E62E6B] font-black"
                      >
                        -
                      </button>
                      <span className="font-black text-sm">{item.quantity}</span>
                      <button
                        onClick={() => updateQuantity(item.product.id, 1)}
                        className="w-6 h-6 text-[#E62E6B] font-black"
                      >
                        +
                      </button>
                    </div>
                  </div>
                )
              })}

                <div className="pt-4 border-t border-pink-100 flex items-center justify-between">
                  <span className="font-bold text-slate-500">Total a pagar:</span>
                  <span className="text-2xl font-black text-[#E62E6B]">
                    ${totalCartPrice.toLocaleString()} MXN
                  </span>
                </div>

                <button
                  onClick={sendWhatsAppOrder}
                  className="w-full py-4 bg-[#E62E6B] hover:bg-[#C41E53] text-white rounded-2xl font-black text-base flex items-center justify-center gap-2 shadow-lg active:scale-95 transition-all"
                >
                  <MessageCircle size={20} />
                  Generar Confirmación de Pedido
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ⭐ SHINY TRANSPARENT ORDER SUCCESS MODAL */}
      {showSuccessModal && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl w-full max-w-lg p-6 sm:p-8 space-y-6 shadow-2xl border-4 border-pink-200 animate-fadeIn text-center relative overflow-hidden">
            {/* Header Badge */}
            <div className="w-16 h-16 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center mx-auto shadow-md border border-emerald-300">
              <CheckCircle size={36} />
            </div>

            <div>
              <span className="text-xs font-black text-[#E62E6B] uppercase tracking-widest bg-pink-50 px-3 py-1 rounded-full border border-pink-200">
                ¡PEDIDO REGISTRADO CON ÉXITO!
              </span>
              <h3 className="text-2xl font-black text-slate-900 mt-2 font-['Playfair_Display',serif]">
                Confirmación Moda Miel MX 🐞
              </h3>
              <p className="text-xs text-slate-500 font-bold mt-1">
                Su pedido fue notificado automáticamente al POS y caja en Pasillo 3 Local 230.
              </p>
            </div>

            {/* Direct WhatsApp Action Button */}
            <div className="space-y-3 pt-2">
              <a
                href={`https://wa.me/5214451457252?text=${encodeURIComponent(lastOrderText)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full py-4 bg-emerald-600 hover:bg-emerald-700 text-white rounded-2xl font-black text-base flex items-center justify-center gap-2 shadow-xl active:scale-95 transition-all border-2 border-emerald-400"
              >
                <MessageCircle size={22} />
                Abrir WhatsApp con mi Pedido
              </a>

              <button
                onClick={() => setShowSuccessModal(false)}
                className="w-full py-3 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-2xl font-bold text-sm transition-all"
              >
                Entendido / Cerrar Ventana
              </button>
            </div>

            {/* Manager Alert Notice */}
            <div className="bg-pink-50/70 p-3.5 rounded-2xl border border-pink-200 text-[11px] text-slate-600 text-left space-y-1">
              <div className="font-black text-[#E62E6B] uppercase flex items-center gap-1">
                <span>🛡️ Notificación a Gerencia & Cajas</span>
              </div>
              <p>
                Este pedido quedó respaldado en la base de datos de Moda Miel MX para evitar errores de conteo o duplicación en el mostrador.
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
