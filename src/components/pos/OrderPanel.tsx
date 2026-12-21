import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { OrderItem, Order } from '@/types'
import { LucideIcon, ShoppingBag, Plus, Minus, Trash2, Pencil } from 'lucide-react'

interface OrderPanelProps {
  tableNumber: number
  items: OrderItem[]
  activeOrders?: Order[]
  onIncrement: (itemId: string) => void
  onDecrement: (itemId: string) => void
  onUpdateQuantity?: (itemId: string, newQuantity: number) => void
  onRemove: (itemId: string) => void
  onClear: () => void
  onEditNote: (item: OrderItem) => void
  onUpdatePrice: (itemId: string, newPrice: number) => void
  onPrintAccount?: () => void
  onPay?: (total: number) => void
  icon?: LucideIcon
}

const currency = new Intl.NumberFormat('es-MX', {
  style: 'currency',
  currency: 'MXN',
})

export function OrderPanel({
  tableNumber,
  items,
  activeOrders = [],
  onIncrement,
  onDecrement,
  onUpdateQuantity,
  onRemove,
  onClear,
  onEditNote,
  onUpdatePrice,
  icon: Icon = ShoppingBag
}: OrderPanelProps) {
  const { t } = useTranslation()
  const [editingPriceId, setEditingPriceId] = useState<string | null>(null)
  const [editingPriceVal, setEditingPriceVal] = useState<string>('')
  const [editingQtyId, setEditingQtyId] = useState<string | null>(null)
  const [editingQtyVal, setEditingQtyVal] = useState<string>('')

  const safeItems = items || []
  const totalPieces = safeItems.reduce((sum, item) => sum + ((item?.quantity || 0) * (item?.packQuantity || 1)), 0)

  const effectiveTotal = safeItems.reduce((sum, item) => {
    return sum + ((item?.unitPrice || 0) * (item?.quantity || 0))
  }, 0)

  const commitQuantityEdit = (itemId: string, originalQty: number) => {
    if (!onUpdateQuantity) {
      setEditingQtyId(null)
      return
    }
    const parsed = parseInt(editingQtyVal, 10)
    if (!isNaN(parsed) && parsed >= 0) {
      onUpdateQuantity(itemId, parsed)
    } else {
      onUpdateQuantity(itemId, originalQty)
    }
    setEditingQtyId(null)
  }

  return (
    <div className="p-3 sm:p-4 flex flex-col h-full min-h-0">
      {/* Header Compacto */}
      <div
        className="flex items-center justify-between gap-2 pb-3 border-b shrink-0"
        style={{ borderBottomColor: 'var(--border-light)' }}
      >
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <Icon className="shrink-0" style={{ color: 'var(--primary)' }} size={17} />
            <h2 className="text-sm font-extrabold tracking-tight" style={{ color: 'var(--text-main)' }}>
              {t('pos.ticket')} #{tableNumber}
            </h2>
          </div>
          <p className="text-[11px] font-medium mt-0.5 tabular-nums" style={{ color: 'var(--text-secondary)' }}>
            {t('pos.productsAndPieces', { count: items.length, pieces: totalPieces })}
          </p>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {items.length > 0 && (
            <button
              type="button"
              onClick={onClear}
              className="px-2 py-1.5 min-h-[32px] bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200/80 rounded-lg text-[11px] font-semibold flex items-center gap-1 transition-colors"
              title={t('pos.clearTicketTitle')}
            >
              <Trash2 size={12} />
              <span>{t('pos.clearTicket')}</span>
            </button>
          )}

          <div
            className="px-2.5 py-1 rounded-xl font-extrabold text-sm tabular-nums border"
            style={{
              backgroundColor: 'var(--primary-soft)',
              borderColor: 'var(--primary-soft-border)',
              color: 'var(--primary)'
            }}
          >
            {currency.format(effectiveTotal)}
          </div>
        </div>
      </div>

      {/* Lista o Carrito Vacío Compacto */}
      {items.length === 0 && activeOrders.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center p-4 text-center my-auto">
          <div
            className="w-11 h-11 rounded-2xl flex items-center justify-center mb-2.5 border"
            style={{
              backgroundColor: 'var(--surface-muted)',
              borderColor: 'var(--border-light)',
              color: 'var(--text-secondary)'
            }}
          >
            <ShoppingBag size={20} className="opacity-70" />
          </div>
          <p className="text-xs font-bold" style={{ color: 'var(--text-main)' }}>{t('pos.emptyTicket')}</p>
          <p className="text-xs mt-0.5" style={{ color: 'var(--text-secondary)' }}>{t('pos.emptyTicketHint')}</p>
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto space-y-2 py-2.5 pr-1 custom-scrollbar">
          {items.map(item => (
            <div
              key={item.id}
              className="group relative rounded-2xl border p-2.5 transition-all space-y-2"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-light)',
                boxShadow: 'var(--shadow-card)'
              }}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-bold truncate leading-snug" style={{ color: 'var(--text-main)' }}>{item.productName}</p>
                  {(item.sku || (item as any).barcode) && (
                    <div className="mt-0.5">
                      <span
                        className="text-[11px] font-mono font-semibold px-1.5 py-0.5 rounded-md border inline-block"
                        style={{
                          backgroundColor: 'var(--surface-muted)',
                          borderColor: 'var(--border-light)',
                          color: 'var(--text-secondary)'
                        }}
                      >
                        {item.sku || (item as any).barcode}
                      </span>
                    </div>
                  )}
                  {editingPriceId === item.id ? (
                    <div className="flex items-center gap-1 mt-1.5">
                      <span className="text-xs font-bold" style={{ color: 'var(--text-secondary)' }}>$</span>
                      <input
                        type="number"
                        value={editingPriceVal}
                        onChange={(e) => setEditingPriceVal(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            const num = parseFloat(editingPriceVal)
                            if (!isNaN(num) && num >= 0) {
                              onUpdatePrice(item.id, num)
                            }
                            setEditingPriceId(null)
                          } else if (e.key === 'Escape') {
                            setEditingPriceId(null)
                          }
                        }}
                        className="w-20 px-2 py-1 border rounded-lg font-bold text-xs tabular-nums outline-none"
                        style={{
                          borderColor: 'var(--primary)',
                          backgroundColor: 'var(--bg-canvas)',
                          color: 'var(--text-main)'
                        }}
                        autoFocus
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const num = parseFloat(editingPriceVal)
                          if (!isNaN(num) && num >= 0) {
                            onUpdatePrice(item.id, num)
                          }
                          setEditingPriceId(null)
                        }}
                        className="text-xs text-white font-bold px-2 py-1 rounded-lg"
                        style={{ backgroundColor: 'var(--primary)' }}
                      >
                        OK
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center flex-wrap gap-1.5 mt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingPriceId(item.id)
                          setEditingPriceVal(item.unitPrice.toString())
                        }}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border text-xs font-semibold tabular-nums transition-colors"
                        style={{
                          backgroundColor: 'var(--primary-soft)',
                          borderColor: 'var(--primary-soft-border)',
                          color: 'var(--primary)'
                        }}
                        title={t('pos.editPriceTitle')}
                      >
                        <span>{currency.format(item.unitPrice)}</span>
                        <Pencil size={11} className="opacity-75" />
                      </button>
                      {(item as any).originalPrice !== undefined && Number((item as any).originalPrice) !== Number(item.unitPrice) && (
                        <span className="text-[11px] font-semibold text-amber-800 bg-amber-50 border border-amber-200/80 px-1.5 py-0.5 rounded-md tabular-nums">
                          {t('pos.adjusted')}
                        </span>
                      )}
                    </div>
                  )}
                </div>

                {/* Subtotal */}
                <div className="text-right shrink-0">
                  <span className="font-extrabold text-[13px] tabular-nums" style={{ color: 'var(--text-main)' }}>
                    {currency.format(item.unitPrice * item.quantity)}
                  </span>
                </div>
              </div>

              {/* Botones de Cantidad (+ / - / teclado directo / eliminar) */}
              <div
                className="flex items-center justify-between pt-2 border-t text-xs"
                style={{ borderTopColor: 'var(--border-light)' }}
              >
                {item.notes ? (
                  <button
                    type="button"
                    onClick={() => onEditNote(item)}
                    className="text-[11px] font-semibold text-amber-800 bg-amber-50 border border-amber-200/70 px-2 py-1 rounded-lg truncate max-w-[120px]"
                  >
                    {item.notes}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => onEditNote(item)}
                    className="text-[11px] font-semibold hover:underline"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    {t('pos.addNote')}
                  </button>
                )}

                <div className="flex items-center gap-1.5">
                  <div
                    className="flex items-center gap-1 border rounded-xl p-0.5"
                    style={{
                      backgroundColor: 'var(--bg-canvas)',
                      borderColor: 'var(--border-light)'
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => onDecrement(item.id)}
                      className="w-7 h-7 bg-white hover:bg-[var(--surface-muted)] rounded-lg font-bold flex items-center justify-center transition-colors border"
                      style={{
                        borderColor: 'var(--border-light)',
                        color: 'var(--text-main)'
                      }}
                      title={t('pos.decreaseQty')}
                      aria-label={t('pos.decreaseQty')}
                    >
                      <Minus size={12} />
                    </button>

                    {editingQtyId === item.id ? (
                      <input
                        type="number"
                        min="0"
                        value={editingQtyVal}
                        onChange={(e) => setEditingQtyVal(e.target.value)}
                        onBlur={() => commitQuantityEdit(item.id, item.quantity)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault()
                            commitQuantityEdit(item.id, item.quantity)
                          } else if (e.key === 'Escape') {
                            setEditingQtyId(null)
                          }
                        }}
                        className="w-11 h-7 px-1 text-center font-bold text-xs tabular-nums bg-white border rounded-lg outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                        style={{
                          borderColor: 'var(--primary)',
                          color: 'var(--text-main)'
                        }}
                        autoFocus
                        onFocus={(e) => e.target.select()}
                      />
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingQtyId(item.id)
                          setEditingQtyVal(String(item.quantity))
                        }}
                        className="min-w-[30px] h-7 px-1.5 text-center font-bold text-xs tabular-nums rounded-lg transition-colors cursor-text hover:bg-white"
                        style={{ color: 'var(--text-main)' }}
                        title={t('pos.editQtyTitle')}
                      >
                        {item.quantity}
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => onIncrement(item.id)}
                      className="w-7 h-7 text-white rounded-lg font-bold flex items-center justify-center transition-opacity hover:opacity-90"
                      style={{ backgroundColor: 'var(--primary)' }}
                      aria-label={t('pos.increaseQty')}
                    >
                      <Plus size={12} />
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => onRemove(item.id)}
                    className="p-1.5 rounded-lg transition-colors hover:bg-rose-50 hover:text-rose-600"
                    style={{ color: 'var(--text-secondary)' }}
                    title={t('pos.removeItem')}
                    aria-label={t('pos.removeItem')}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

export default OrderPanel
