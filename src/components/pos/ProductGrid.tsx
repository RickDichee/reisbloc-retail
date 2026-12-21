import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Product } from '@/types'
import { Package, AlertTriangle, ShoppingBag } from 'lucide-react'
import { resolveProductPackPricing } from '@/utils/packPricing'

interface ProductGridProps {
  products: Product[]
  onAdd: (product: Product, isPackageMode: boolean) => void
  disableAdd?: boolean
  isPackageMode?: boolean
  showPackageOption?: boolean
  onTogglePackageMode?: (isPack: boolean) => void
}

const currency = new Intl.NumberFormat('es-MX', {
  style: 'currency',
  currency: 'MXN',
})

const categoryTints: Record<string, string> = {
  'General': 'from-slate-100 to-slate-200/70 text-slate-400',
  'Electrónicos': 'from-amber-50 to-orange-100/70 text-amber-500',
  'Hogar': 'from-teal-50 to-emerald-100/70 text-teal-500',
  'Accesorio': 'from-emerald-50 to-lime-100/70 text-emerald-500',
  'Oferta': 'from-rose-50 to-pink-100/70 text-rose-400',
  'Otros': 'from-slate-100 to-slate-200/70 text-slate-400',
}

export function ProductGrid({
  products,
  onAdd,
  disableAdd = false,
  isPackageMode: externalIsPackageMode,
  showPackageOption = false,
  onTogglePackageMode
}: ProductGridProps) {
  const { t } = useTranslation()
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null)

  const isPackageMode = showPackageOption && (externalIsPackageMode !== undefined ? externalIsPackageMode : false)

  const categories = Array.from(new Set(products.map(p => p.category || 'General')))

  const filteredProducts = selectedCategory
    ? products.filter(p => (p.category || 'General') === selectedCategory)
    : products

  const isOutOfStock = (product: Product): boolean => {
    return product.hasInventory && (product.currentStock ?? 0) <= 0
  }

  const isLowStock = (product: Product): boolean => {
    return product.hasInventory && (product.currentStock ?? 0) > 0 && (product.currentStock ?? 0) <= (product.minimumStock ?? 5)
  }

  return (
    <div className="h-full flex flex-col min-h-0">

      {/* Modo de Venta: Paquete (exclusivo para tenants mayoristas con paquetes) */}
      {showPackageOption && (
        <div
          className="px-3.5 py-2.5 shrink-0 flex flex-wrap items-center justify-between gap-2 border-b"
          style={{
            backgroundColor: 'var(--bg-canvas)',
            borderBottomColor: 'var(--border-light)'
          }}
        >
          <div className="flex items-center gap-2.5">
            <div
              className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0 border"
              style={isPackageMode ? {
                backgroundColor: 'rgba(245, 158, 11, 0.12)',
                borderColor: 'rgba(245, 158, 11, 0.3)',
                color: '#B45309'
              } : {
                backgroundColor: 'var(--primary-soft)',
                borderColor: 'var(--primary-soft-border)',
                color: 'var(--primary)'
              }}
            >
              {isPackageMode ? <Package size={16} /> : <ShoppingBag size={16} />}
            </div>
            <div>
              <p className="text-[11px] font-semibold leading-none" style={{ color: 'var(--text-secondary)' }}>{t('pos.saleMode')}</p>
              <p className="text-xs font-bold leading-tight mt-0.5" style={{ color: 'var(--text-main)' }}>
                {isPackageMode ? t('pos.packMode') : t('pos.pieceMode')}
              </p>
            </div>
          </div>

          {onTogglePackageMode ? (
            <div
              className="flex items-center p-0.5 rounded-xl border"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-light)'
              }}
            >
              <button
                type="button"
                onClick={() => onTogglePackageMode(false)}
                className="px-3 py-1.5 min-h-[34px] rounded-lg font-semibold text-xs transition-all flex items-center gap-1.5"
                style={!isPackageMode ? {
                  backgroundColor: 'var(--primary)',
                  color: '#FFFFFF'
                } : {
                  color: 'var(--text-secondary)'
                }}
              >
                <ShoppingBag size={13} />
                <span>{t('pos.piece')}</span>
              </button>
              <button
                type="button"
                onClick={() => onTogglePackageMode(true)}
                className={`px-3 py-1.5 min-h-[34px] rounded-lg font-semibold text-xs transition-all flex items-center gap-1.5 ${
                  isPackageMode ? 'bg-amber-500 text-white shadow-xs' : ''
                }`}
                style={!isPackageMode ? { color: 'var(--text-secondary)' } : undefined}
              >
                <Package size={13} />
                <span>{t('pos.pack')}</span>
              </button>
            </div>
          ) : (
            <div className="px-3 py-1 bg-amber-100 text-amber-900 border border-amber-300/70 font-bold text-xs rounded-xl flex items-center gap-1.5">
              <Package size={14} />
              <span>{t('pos.pack')}</span>
            </div>
          )}
        </div>
      )}

      {/* Category Tabs - Horizontal Scroll */}
      <div
        className="shrink-0 px-2.5 py-2.5 border-b"
        style={{
          borderBottomColor: 'var(--border-light)',
          backgroundColor: 'var(--bg-surface)'
        }}
      >
        <div className="flex gap-1.5 overflow-x-auto pb-0.5 scrollbar-hide -mx-0.5 px-0.5">
          <button
            type="button"
            onClick={() => setSelectedCategory(null)}
            className="px-3.5 py-2 min-h-[36px] rounded-full text-xs font-semibold whitespace-nowrap transition-all border"
            style={selectedCategory === null ? {
              backgroundColor: 'var(--primary)',
              borderColor: 'var(--primary)',
              color: '#FFFFFF'
            } : {
              backgroundColor: 'var(--bg-canvas)',
              borderColor: 'var(--border-light)',
              color: 'var(--text-secondary)'
            }}
          >
            {t('common.all')} <span className="tabular-nums opacity-75 ml-0.5">({products.length})</span>
          </button>
          {categories.map(cat => {
            const count = products.filter(p => (p.category || 'General') === cat).length
            const active = selectedCategory === cat
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className="px-3.5 py-2 min-h-[36px] rounded-full text-xs font-semibold whitespace-nowrap transition-all border"
                style={active ? {
                  backgroundColor: 'var(--primary)',
                  borderColor: 'var(--primary)',
                  color: '#FFFFFF'
                } : {
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-light)',
                  color: 'var(--text-secondary)'
                }}
              >
                {cat} <span className="tabular-nums opacity-75 ml-0.5">({count})</span>
              </button>
            )
          })}
        </div>
      </div>

      {/* Products Grid */}
      <div className="flex-1 min-h-0 overflow-y-auto p-2.5 sm:p-3 custom-scrollbar">
        {filteredProducts.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-14 text-center">
            <div
              className="w-12 h-12 rounded-2xl flex items-center justify-center mb-3 border"
              style={{
                backgroundColor: 'var(--surface-muted)',
                borderColor: 'var(--border-light)',
                color: 'var(--text-secondary)'
              }}
            >
              <Package size={22} />
            </div>
            <p className="text-sm font-bold" style={{ color: 'var(--text-main)' }}>{t('pos.noProducts')}</p>
            <p className="text-xs mt-1" style={{ color: 'var(--text-secondary)' }}>{t('pos.noProductsHint')}</p>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-4 xl:grid-cols-5 gap-2.5 sm:gap-3 pb-28 lg:pb-6">
            {filteredProducts.map(product => {
              const disabled = isOutOfStock(product) || disableAdd
              const rawPrice = Number(product.price || 0)
              const packPricing = resolveProductPackPricing(product)
              const unitPackPrice = packPricing.unitPiecePrice
              const packQty = packPricing.packQty
              const hasConfiguredPack = packPricing.hasConfiguredPackQty

              const imgSrc = product.image || product.imageUrl
              const tint = categoryTints[product.category || 'Otros'] || categoryTints['Otros']

              return (
                <button
                  key={product.id}
                  type="button"
                  onClick={() => !disabled && onAdd(product, isPackageMode)}
                  disabled={disabled}
                  className={`group relative text-left rounded-2xl border overflow-hidden transition-all duration-150 active:scale-[0.98] flex flex-col justify-between min-h-[180px] ${
                    disabled
                      ? 'opacity-55 cursor-not-allowed'
                      : 'rb-surface-hover cursor-pointer'
                  }`}
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: disabled
                      ? 'var(--border-light)'
                      : isPackageMode
                        ? (hasConfiguredPack ? 'rgba(245, 158, 11, 0.55)' : 'rgba(225, 29, 72, 0.55)')
                        : 'var(--border-light)',
                    boxShadow: disabled ? 'none' : 'var(--shadow-card)'
                  }}
                >
                  {/* Badge de Paquete si está en modo paquete */}
                  {isPackageMode && (
                    hasConfiguredPack ? (
                      <div className="bg-amber-100 text-amber-900 border-b border-amber-200 font-bold text-[11px] px-2 py-1 text-center">
                        {t('pos.packBadge', { qty: packQty })}
                      </div>
                    ) : (
                      <div className="bg-rose-100 text-rose-800 border-b border-rose-200 font-bold text-[11px] px-2 py-1 text-center">
                        {t('pos.definePackQty')}
                      </div>
                    )
                  )}

                  {/* Product Image / Clean Placeholder */}
                  {imgSrc ? (
                    <div
                      className="w-full h-28 sm:h-32 flex items-center justify-center p-2.5 border-b overflow-hidden"
                      style={{
                        backgroundColor: 'var(--bg-canvas)',
                        borderBottomColor: 'var(--border-light)'
                      }}
                    >
                      <img
                        loading="lazy"
                        decoding="async"
                        src={imgSrc}
                        alt={product.name}
                        className="w-full h-full object-contain transition-transform duration-300 group-hover:scale-105"
                        onError={(e) => { (e.target as HTMLImageElement).parentElement!.className = `w-full h-24 sm:h-28 bg-gradient-to-br ${tint} flex items-center justify-center border-b` }}
                      />
                    </div>
                  ) : (
                    <div
                      className={`w-full h-24 sm:h-28 bg-gradient-to-br ${tint} flex items-center justify-center border-b`}
                      style={{ borderBottomColor: 'var(--border-light)' }}
                    >
                      <Package size={24} className="opacity-70" />
                    </div>
                  )}

                  <div className="p-2.5 sm:p-3 flex-1 flex flex-col justify-between gap-2">
                    <div>
                      {(product.sku || product.barcode) && (
                        <div className="mb-1 flex items-center justify-between gap-1.5 min-w-0">
                          <span
                            className="inline-flex items-center text-[11px] font-mono font-semibold px-1.5 py-0.5 rounded-md truncate border"
                            style={{
                              backgroundColor: 'var(--surface-muted)',
                              borderColor: 'var(--border-light)',
                              color: 'var(--text-secondary)'
                            }}
                          >
                            {product.sku || product.barcode}
                          </span>
                          {product.category && (
                            <span
                              className="text-[11px] font-medium truncate min-w-0"
                              style={{ color: 'var(--text-secondary)' }}
                            >
                              {product.category}
                            </span>
                          )}
                        </div>
                      )}

                      <h2
                        className="font-bold leading-snug line-clamp-2 text-[13px] sm:text-sm"
                        style={{ color: 'var(--text-main)' }}
                        title={product.name}
                      >
                        {product.name}
                      </h2>
                    </div>

                    <div
                      className="pt-2 border-t flex items-baseline justify-between gap-1.5"
                      style={{ borderTopColor: 'var(--border-light)' }}
                    >
                      {/* Precio grande tabular-nums para escaneo rápido en mostrador */}
                      <div className="flex items-baseline gap-1 min-w-0">
                        <span
                          className="text-base sm:text-[17px] font-extrabold tabular-nums tracking-tight leading-none"
                          style={{ color: 'var(--text-main)' }}
                        >
                          {currency.format(isPackageMode ? unitPackPrice : rawPrice)}
                        </span>
                        <span className="text-[11px] font-medium shrink-0" style={{ color: 'var(--text-secondary)' }}>
                          {isPackageMode ? t('pos.perPiecePack') : t('pos.each')}
                        </span>
                      </div>

                      {/* Stock Indicator */}
                      {product.hasInventory && (
                        <div className="shrink-0">
                          {isOutOfStock(product) ? (
                            <span className="text-[11px] text-rose-700 bg-rose-50 border border-rose-200/80 px-1.5 py-0.5 rounded-md font-bold inline-flex items-center gap-0.5">
                              <AlertTriangle size={10} /> {t('pos.outOfStock')}
                            </span>
                          ) : isLowStock(product) ? (
                            <span className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200/80 px-1.5 py-0.5 rounded-md font-bold tabular-nums inline-flex items-center gap-0.5">
                              <AlertTriangle size={10} /> {product.currentStock}
                            </span>
                          ) : (
                            <span className="text-[11px] text-emerald-800 bg-emerald-50 border border-emerald-200/80 px-1.5 py-0.5 rounded-md font-semibold tabular-nums">
                              {product.currentStock}
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </button>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}

export default ProductGrid
