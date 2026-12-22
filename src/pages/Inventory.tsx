import { useState, useEffect, useCallback } from 'react'
import { useTranslation } from 'react-i18next'
import { Navigate } from 'react-router-dom'
import { Package, Plus, Search, AlertTriangle, Share2, Edit2, Printer, ExternalLink } from 'lucide-react'
import { useAppStore } from '@/store/appStore'
import { usePermissions } from '@/hooks/usePermissions'
import { tenantHasFeature } from '@/config/tenantFeatures'
import logger from '@/utils/logger'
import supabaseService from '@/services/supabaseService'
import ProductModal from '@/components/admin/ProductModal'
import ImportProductsModal from '@/components/admin/ImportProductsModal'
import LabelPrintModal from '@/components/admin/LabelPrintModal'
import DashboardLayout from '@/components/layout/DashboardLayout'
import PageHeader from '@/components/ui/PageHeader'
import { useBarcodeScanner } from '@/hooks/useBarcodeScanner'
import { BRANDING } from '@/config/branding'

export default function Inventory() {
  const { t } = useTranslation()
  const { products, setProducts, currentUser } = useAppStore()
  const { hasAnyRole } = usePermissions()
  const normalizedRole = (currentUser?.role || '').toLowerCase()
  const isAdminOrManager = ['admin', 'superadmin', 'owner', 'manager'].includes(normalizedRole)
  const isAdmin = ['admin', 'superadmin', 'owner'].includes(normalizedRole)
  const [loading, setLoading] = useState(true)
  const [searchTerm, setSearchTerm] = useState('')
  const [filterLowStock, setFilterLowStock] = useState(false)
  const [showCreateModal, setShowCreateModal] = useState(false)
  const [showImportModal, setShowImportModal] = useState(false)
  const [editingProduct, setEditingProduct] = useState<any>(null)
  const [printingProduct, setPrintingProduct] = useState<any>(null)
  const [scannedBarcode, setScannedBarcode] = useState('')

  useBarcodeScanner((code) => {
    const product = products.find(p => p.barcode === code || p.sku === code)
    if (product) {
      setEditingProduct(product)
    } else {
      setScannedBarcode(code)
      setShowCreateModal(true)
    }
  })

  const loadInventory = useCallback(async () => {
    setLoading(true)
    try {
      const data = await supabaseService.getAllRetailProducts()
      setProducts(data)
      void supabaseService.consolidateLegacyVariants().catch(() => {})
    } catch (e) {
      logger.error('inventory', 'Error loading inventory', e as any)
    } finally {
      setLoading(false)
    }
  }, [setProducts])

  useEffect(() => {
    loadInventory()
  }, [loadInventory])

  if (!currentUser) return <Navigate to="/login" replace />
  if (!hasAnyRole(['admin', 'manager', 'supervisor', 'employee', 'cashier', 'superadmin', 'owner'])) return <Navigate to="/pos" replace />

  const canCreateProduct = ['admin', 'manager', 'employee', 'cashier', 'superadmin', 'owner'].includes(normalizedRole)

  const handleShareProduct = async (product: any) => {
    const text = `
🔥 *¡PROMO DEL DÍA!* 🔥

🛍️ *${product.name}*
💰 Solo: $${Number(product.price).toFixed(2)}

📍 ¡Encuéntralo hoy en ${currentUser?.businessName || BRANDING.appName}!
  `.trim()

    if (navigator.share) {
      try {
        await navigator.share({
          title: `Promo: ${product.name}`,
          text: text,
        })
      } catch (err) {
        // Usuario canceló o error
      }
    } else {
      navigator.clipboard.writeText(text)
      alert('📋 Promo copiada al portapapeles')
    }
  }

  const handlePrintLabel = (product: any) => {
    setPrintingProduct(product)
  }

  const handleSearchOnline = (product: any) => {
    const query = encodeURIComponent(`${(product.name || '').trim()} precio`)
    window.open(`https://www.google.com/search?q=${query}`, '_blank', 'noopener')
  }

  const filteredProducts = products.filter(p => {
    const searchLower = searchTerm.toLowerCase()
    const matchesSearch =
      p.name.toLowerCase().includes(searchLower) ||
      p.category.toLowerCase().includes(searchLower) ||
      (p.sku && p.sku.toLowerCase().includes(searchLower)) ||
      (p.barcode && p.barcode.toLowerCase().includes(searchLower))

    const isLowStock = p.hasInventory && (p.currentStock || 0) <= (p.minimumStock || 0)
    return matchesSearch && (filterLowStock ? isLowStock : true)
  })

  return (
    <DashboardLayout>
      <div className="relative space-y-4 sm:space-y-5 p-2 sm:p-0">
        {/* Header - Modular Light Theme-Aware */}
        <PageHeader
          title={t('inventory.title')}
          subtitle={t('inventory.subtitle')}
          badge={t('inventory.badge')}
          icon={Package}
          actions={
            <>
              {isAdminOrManager && (
                <button
                  type="button"
                  onClick={() => setShowImportModal(true)}
                  className="btn-secondary text-xs py-2 px-3.5 min-h-[40px]"
                >
                  {t('common.import')}
                </button>
              )}
              {canCreateProduct && (
                <button
                  type="button"
                  onClick={() => setShowCreateModal(true)}
                  className="btn-primary flex-1 sm:flex-initial gap-1.5 text-xs py-2 px-4 min-h-[40px]"
                >
                  <Plus size={16} />
                  <span>{t('inventory.newProduct')}</span>
                </button>
              )}
            </>
          }
        />

        {/* Search & Stats */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          <div className="flex-1 rb-surface rounded-2xl p-1.5 flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2" style={{ color: 'var(--text-secondary)' }} size={16} />
              <input
                type="text"
                placeholder={t('inventory.searchPlaceholder')}
                className="w-full pl-9 pr-3 py-1.5 bg-transparent border-none rounded-xl focus:ring-0 outline-none font-medium text-xs sm:text-sm"
                style={{ color: 'var(--text-main)' }}
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
            </div>
            <button
              type="button"
              onClick={() => setFilterLowStock(!filterLowStock)}
              className={`px-3 py-1.5 min-h-[34px] rounded-xl transition-colors border flex items-center gap-1.5 font-semibold text-xs shrink-0 ${
                filterLowStock
                  ? 'bg-rose-50 border-rose-200 text-rose-700'
                  : 'hover:bg-[var(--surface-muted)]'
              }`}
              style={!filterLowStock ? {
                backgroundColor: 'var(--bg-canvas)',
                borderColor: 'var(--border-light)',
                color: 'var(--text-secondary)'
              } : undefined}
            >
              <AlertTriangle size={14} />
              <span className="hidden xs:inline">{t('inventory.lowStock')}</span>
            </button>
          </div>

          <div className="rb-surface rounded-2xl px-4 py-2 flex items-center justify-between sm:justify-end gap-2.5 shrink-0">
            <span className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>{t('inventory.productsCount')}</span>
            <div className="flex items-center gap-1.5">
              <span className="text-base font-extrabold tabular-nums leading-none" style={{ color: 'var(--text-main)' }}>
                {filteredProducts.length}
              </span>
              <Package size={15} style={{ color: 'var(--text-secondary)' }} />
            </div>
          </div>
        </div>

        {/* Product Grid - Clean Light Modular Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3 pb-20">
          {filteredProducts.map(product => (
            <div
              key={product.id}
              className="rb-surface rb-surface-hover rounded-2xl group overflow-hidden flex flex-col"
            >
              <div className="p-3 flex-1 flex flex-col justify-between space-y-2">
                {/* Product Image */}
                {product.image ? (
                  <div
                    className="w-full h-36 sm:h-40 rounded-xl overflow-hidden border flex items-center justify-center p-2 relative"
                    style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-light)' }}
                  >
                    <img
                      loading="lazy"
                      decoding="async"
                      src={product.image}
                      alt={product.name}
                      className="w-full h-full object-contain group-hover:scale-105 transition-transform duration-200"
                      onError={(e) => { (e.target as HTMLImageElement).parentElement!.style.display = 'none' }}
                    />
                    {/* Floating Low Stock Badge */}
                    {product.hasInventory && Number(product.currentStock) <= Number(product.minimumStock) && (
                      <div className="absolute top-1.5 right-1.5 bg-rose-600 text-white text-[11px] font-bold px-1.5 py-0.5 rounded-md shadow-xs flex items-center gap-0.5">
                        <AlertTriangle size={10} />
                        <span>{t('inventory.low')}</span>
                      </div>
                    )}
                  </div>
                ) : (
                  <div
                    className="w-full h-24 rounded-xl flex items-center justify-center border"
                    style={{ backgroundColor: 'var(--bg-canvas)', borderColor: 'var(--border-light)', color: 'var(--text-secondary)' }}
                  >
                    <Package size={24} className="opacity-45" />
                  </div>
                )}

                {/* SKU & Category Row */}
                <div className="flex items-center justify-between gap-1 min-w-0">
                  <span className="text-[11px] font-medium truncate" style={{ color: 'var(--text-secondary)' }}>
                    {product.category || 'General'}
                  </span>
                  {(product.sku || product.barcode) && (
                    <span
                      className="inline-flex items-center font-mono font-semibold text-[11px] px-1.5 py-0.5 rounded-md border truncate"
                      style={{
                        backgroundColor: 'var(--surface-muted)',
                        borderColor: 'var(--border-light)',
                        color: 'var(--text-secondary)'
                      }}
                    >
                      {product.sku || product.barcode}
                    </span>
                  )}
                </div>

                {/* Product Name */}
                <h3
                  className="text-xs sm:text-[13px] font-bold transition-colors line-clamp-2 leading-snug min-h-[2.2rem]"
                  style={{ color: 'var(--text-main)' }}
                >
                  {product.name}
                </h3>

                {/* Sizes pill if available */}
                {(() => {
                  if (!product.description) return null
                  if (product.description.startsWith('{') && product.description.endsWith('}')) {
                    try {
                      const parsed = JSON.parse(product.description)
                      if (parsed.sizes && Object.keys(parsed.sizes).length > 0) {
                        const sizesText = Object.entries(parsed.sizes)
                          .filter(([_, qty]) => (qty as number) > 0)
                          .map(([sz, qty]) => `${sz}: ${qty}`)
                          .join(' | ')
                        if (!sizesText) return null
                        return (
                          <div
                            className="text-[11px] font-mono px-1.5 py-0.5 rounded-md truncate"
                            style={{ backgroundColor: 'var(--surface-muted)', color: 'var(--text-secondary)' }}
                          >
                            {sizesText}
                          </div>
                        )
                      }
                    } catch (e) { /* ignore */ }
                  }
                  return null
                })()}

                {/* Price & Stock Row */}
                <div className="flex items-baseline justify-between pt-2 border-t mt-auto" style={{ borderTopColor: 'var(--border-light)' }}>
                  <div>
                    <p className="text-[11px] font-medium" style={{ color: 'var(--text-secondary)' }}>
                      {tenantHasFeature(currentUser?.organizationId || null, 'packLabel') ? t('inventory.packLabel') : t('inventory.priceLabel')}
                    </p>
                    <div className="text-base sm:text-lg font-extrabold tabular-nums tracking-tight leading-none mt-0.5" style={{ color: 'var(--text-main)' }}>
                      ${Number(product.packPrice || product.price || 0).toFixed(2)}
                    </div>
                  </div>
                  {product.hasInventory && (
                    <div className="text-right">
                      <p className="text-[11px] font-medium" style={{ color: 'var(--text-secondary)' }}>Stock</p>
                      <p
                        className={`text-base sm:text-lg font-extrabold tabular-nums leading-none mt-0.5 ${
                          Number(product.currentStock) <= Number(product.minimumStock) ? 'text-rose-600' : ''
                        }`}
                        style={Number(product.currentStock) > Number(product.minimumStock) ? { color: 'var(--text-main)' } : undefined}
                      >
                        {product.currentStock}
                      </p>
                    </div>
                  )}
                </div>

                {tenantHasFeature(currentUser?.organizationId || null, 'unitCost') && isAdmin && Number(product.unitCost) > 0 && (
                  <button
                    type="button"
                    onClick={() => setEditingProduct(product)}
                    className="w-full text-center text-[11px] font-semibold tabular-nums text-emerald-800 bg-emerald-50 border border-emerald-200/80 rounded-lg px-2 py-1.5 transition-colors hover:bg-emerald-100 active:scale-[0.98]"
                    title="Costo unitario (privado) — tocar para editar la ficha"
                  >
                    {t('inventory.costLabel')} ${Number(product.unitCost).toFixed(0)}
                  </button>
                )}
              </div>

              {/* Action Buttons */}
              <div
                className="px-2.5 py-2 border-t flex gap-1.5"
                style={{ backgroundColor: 'var(--bg-canvas)', borderTopColor: 'var(--border-light)' }}
              >
                <button
                  type="button"
                  onClick={() => handlePrintLabel(product)}
                  className="p-2 min-h-[34px] min-w-[34px] bg-white border hover:bg-[var(--surface-muted)] transition-colors rounded-lg flex items-center justify-center shrink-0"
                  style={{ borderColor: 'var(--border-light)', color: 'var(--text-secondary)' }}
                  title={t('inventory.printLabelTitle')}
                  aria-label={t('inventory.printLabelTitle')}
                >
                  <Printer size={14} />
                </button>
                {tenantHasFeature(currentUser?.organizationId || null, 'webReference') && (
                  <button
                    type="button"
                    onClick={() => handleSearchOnline(product)}
                    className="p-2 min-h-[34px] min-w-[34px] bg-white border hover:bg-[var(--surface-muted)] transition-colors rounded-lg flex items-center justify-center shrink-0"
                    style={{ borderColor: 'var(--border-light)', color: 'var(--text-secondary)' }}
                    title={t('inventory.searchOnlineTitle')}
                    aria-label={t('inventory.searchOnlineTitle')}
                  >
                    <ExternalLink size={14} />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleShareProduct(product)}
                  className="flex-1 bg-white border py-1.5 px-2 min-h-[34px] rounded-lg hover:bg-[var(--surface-muted)] transition-colors flex items-center justify-center gap-1 text-[11px] font-semibold"
                  style={{ borderColor: 'var(--border-light)', color: 'var(--text-main)' }}
                >
                  <Share2 size={13} />
                  <span className="hidden xs:inline">{t('common.share')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setEditingProduct(product)}
                  className="p-2 min-h-[34px] min-w-[34px] text-white rounded-lg hover:opacity-90 transition-opacity flex items-center justify-center shrink-0"
                  style={{ backgroundColor: 'var(--primary)' }}
                  title={t('inventory.editProductTitle')}
                  aria-label={t('inventory.editProductTitle')}
                >
                  <Edit2 size={14} />
                </button>
              </div>
            </div>
          ))}
        </div>

        {loading && (
          <div className="p-12 text-center text-slate-400 animate-pulse font-bold uppercase tracking-widest">
            {t('inventory.syncing')}
          </div>
        )}

        {!loading && filteredProducts.length === 0 && (
          <div className="bg-white rounded-3xl border-2 border-dashed border-slate-200 p-20 text-center space-y-4">
            <Package size={64} className="mx-auto text-slate-200" />
            <div className="space-y-2">
              <h3 className="text-xl font-black text-slate-900 uppercase">{t('inventory.emptyTitle')}</h3>
              <p className="text-slate-400 font-medium">{t('inventory.emptyHint')}</p>
            </div>
          </div>
        )}

        {(showCreateModal || editingProduct) && (
          <ProductModal
            product={editingProduct || undefined}
            initialBarcode={scannedBarcode || undefined}
            onClose={() => {
              setShowCreateModal(false)
              setEditingProduct(null)
              setScannedBarcode('')
            }}
            onSuccess={() => {
              setShowCreateModal(false)
              setEditingProduct(null)
              setScannedBarcode('')
              loadInventory()
            }}
          />
        )}

        {showImportModal && (
          <ImportProductsModal
            onClose={() => setShowImportModal(false)}
            onSuccess={() => {
              setShowImportModal(false)
              loadInventory()
            }}
            currentProductsCount={products.length}
          />
        )}

        {printingProduct && (
          <LabelPrintModal
            product={printingProduct}
            onClose={() => setPrintingProduct(null)}
          />
        )}

      </div>
    </DashboardLayout>
  )
}