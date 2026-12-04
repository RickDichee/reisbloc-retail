import { useMemo, useState } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import {
  X,
  Plus,
  Minus,
  Trash2,
  Search,
  Printer,
  Save,
  AlertTriangle,
  Ban,
  Loader2,
  Package,
  ArrowRight,
  ShieldCheck,
} from 'lucide-react'
import { Product } from '@/types/index'
import { useAppStore } from '@/store/appStore'
import supabaseService from '@/services/supabaseService'
import printService from '@/services/printService'
import ReceiptTicket from '@/components/pos/ReceiptTicket'
import { BRANDING, checkIsModaMiel } from '@/config/branding'
import { isAdminOrManagement } from '@/config/roles'
import { resolveProductPackPricing, stripProductIdPostfix } from '@/utils/packPricing'

export interface EditableSaleItem {
  key: string
  productId?: string | null
  parentId?: string | null
  productName: string
  quantity: number
  packQuantity: number
  unitMode: string
  unitPrice: number
  sku?: string
}

export interface EditableSaleRecord {
  id: string
  tableNumber?: number
  table_number?: number
  items: any[]
  subtotal?: number
  discounts?: number
  tax?: number
  total: number
  paymentMethod?: string
  payment_method?: string
  saleBy?: string
  notes?: string
  status?: string
  revision?: number
  editReason?: string | null
  created_at: string
  clientName?: string
  clientPhone?: string
}

interface TicketEditModalProps {
  sale: EditableSaleRecord
  products: Product[]
  onClose: () => void
  onSaved: (payload: {
    action: 'amended' | 'voided'
    saleId: string
    revision?: number
    newTotal?: number
    updatedSale?: EditableSaleRecord
    ticketHtml?: string
    stockDeltas?: Array<{ product_id: string; stock_change: number }>
  }) => void
}

const QUICK_REASONS = [
  'Error en cantidad de piezas/paquetes',
  'Cambio de prenda / producto',
  'Error en método de pago',
  'Ajuste de precio o descuento',
  'Corrección de datos del cliente',
]

function parseClientFromNotes(notes?: string): { cleanNotes: string; clientName: string; clientPhone: string } {
  if (!notes) return { cleanNotes: '', clientName: '', clientPhone: '' }
  let clientName = ''
  let clientPhone = ''
  const match = notes.match(/\[Cliente:\s*([^\]\n]+)\]/i)
  if (match) {
    const raw = match[1].trim()
    const phoneMatch = raw.match(/\(Tel:\s*([^)]+)\)/i) || raw.match(/\(([^)]+)\)/)
    if (phoneMatch) {
      clientPhone = phoneMatch[1].trim()
      clientName = raw.replace(phoneMatch[0], '').trim()
    } else {
      clientName = raw
    }
  }
  const cleanNotes = notes.replace(/\n?\[Cliente:\s*[^\]\n]+\]/gi, '').trim()
  return { cleanNotes, clientName, clientPhone }
}

function normalizePaymentValue(method?: string): string {
  const m = (method || 'cash').toLowerCase()
  if (m === 'cash' || m === 'efectivo') return 'cash'
  if (['digital', 'transfer', 'transferencia'].includes(m)) return 'transferencia'
  if (['clip', 'card', 'tarjeta'].includes(m) || m.includes('tarjeta')) return 'tarjeta'
  if (m === 'mixed' || m === 'mixto') return 'mixed'
  return m
}

function paymentDisplayLabel(method: string): string {
  switch (normalizePaymentValue(method)) {
    case 'cash':
      return 'Efectivo'
    case 'transferencia':
      return 'Transferencia'
    case 'tarjeta':
      return 'Tarjeta'
    case 'mixed':
      return 'Mixto'
    default:
      return method || 'Efectivo'
  }
}

export default function TicketEditModal({ sale, products, onClose, onSaved }: TicketEditModalProps) {
  const { currentUser, organizationSettings } = useAppStore()
  const authorized = isAdminOrManagement(currentUser?.role)

  const activeOrgHint = [
    currentUser?.organizationId,
    organizationSettings?.id,
    organizationSettings?.slug,
    organizationSettings?.name,
  ]
    .filter(Boolean)
    .join(' ')
  const isModaMiel = activeOrgHint ? checkIsModaMiel('', '', '', activeOrgHint) : BRANDING.isModaMiel

  const parsedInitial = useMemo(() => parseClientFromNotes(sale.notes), [sale.notes])

  const initialItems: EditableSaleItem[] = useMemo(() => {
    return (sale.items || []).map((it: any, idx: number) => ({
      key: `${it.id || it.productId || 'line'}-${idx}`,
      productId: it.productId || it.product_id || null,
      parentId: it.parentId || it.parent_product_id || null,
      productName: it.productName || it.product_name || it.name || 'Artículo manual',
      quantity: Number(it.quantity || 1),
      packQuantity: Number(it.packQuantity ?? it.pack_quantity ?? 1) || 1,
      unitMode: it.unitMode || it.unit_mode || 'piece',
      unitPrice: Number(it.unitPrice ?? it.unit_price ?? it.price ?? 0),
      sku: it.sku || '',
    }))
  }, [sale.items])

  const [items, setItems] = useState<EditableSaleItem[]>(initialItems)
  const [paymentMethod, setPaymentMethod] = useState<string>(
    normalizePaymentValue(sale.paymentMethod || sale.payment_method)
  )
  const [discounts, setDiscounts] = useState<number>(Number(sale.discounts || 0))
  const [clientName, setClientName] = useState<string>(sale.clientName || parsedInitial.clientName)
  const [clientPhone, setClientPhone] = useState<string>(sale.clientPhone || parsedInitial.clientPhone)
  const [notes, setNotes] = useState<string>(parsedInitial.cleanNotes)
  const [reason, setReason] = useState<string>('')
  const [productSearch, setProductSearch] = useState<string>('')
  const [saving, setSaving] = useState<boolean>(false)
  const [showVoidSection, setShowVoidSection] = useState<boolean>(false)
  const [voidReason, setVoidReason] = useState<string>('')
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  const shortFolio = (sale.id || '').replace(/^ticket-/, '').replace(/^sale-/, '').slice(0, 8).toUpperCase()
  const tableNum = Number(sale.tableNumber ?? sale.table_number ?? 1) || 1
  const currentRevision = Number(sale.revision || 1)

  const newSubtotal = useMemo(
    () => Math.round(items.reduce((sum, it) => sum + Number(it.quantity || 0) * Number(it.unitPrice || 0), 0) * 100) / 100,
    [items]
  )
  const newTotal = useMemo(
    () => Math.max(0, Math.round((newSubtotal - Number(discounts || 0) + Number(sale.tax || 0)) * 100) / 100),
    [newSubtotal, discounts, sale.tax]
  )
  const totalDiff = Math.round((newTotal - Number(sale.total || 0)) * 100) / 100

  // Calcular DELTA de inventario en vivo (en piezas reales = quantity * packQuantity)
  const inventoryDeltas = useMemo(() => {
    const oldMap = new Map<string, { name: string; pieces: number }>()
    const newMap = new Map<string, { name: string; pieces: number }>()

    for (const it of initialItems) {
      const targetId = stripProductIdPostfix(it.parentId || it.productId || '')
      if (!targetId) continue
      const prev = oldMap.get(targetId)
      const pieces = Number(it.quantity || 0) * Number(it.packQuantity || 1)
      oldMap.set(targetId, { name: it.productName, pieces: (prev?.pieces || 0) + pieces })
    }

    for (const it of items) {
      const targetId = stripProductIdPostfix(it.parentId || it.productId || '')
      if (!targetId) continue
      const prev = newMap.get(targetId)
      const pieces = Number(it.quantity || 0) * Number(it.packQuantity || 1)
      newMap.set(targetId, { name: it.productName, pieces: (prev?.pieces || 0) + pieces })
    }

    const allIds = new Set([...oldMap.keys(), ...newMap.keys()])
    const deltas: Array<{
      productId: string
      name: string
      oldPieces: number
      newPieces: number
      stockChange: number // positivo = regresa a inventario, negativo = se descuenta adicional
    }> = []

    allIds.forEach(pid => {
      const oldEntry = oldMap.get(pid)
      const newEntry = newMap.get(pid)
      const oldPieces = oldEntry?.pieces || 0
      const newPieces = newEntry?.pieces || 0
      const stockChange = oldPieces - newPieces
      if (stockChange !== 0) {
        const prod = products.find(p => p.id === pid)
        deltas.push({
          productId: pid,
          name: prod?.name || newEntry?.name || oldEntry?.name || 'Producto',
          oldPieces,
          newPieces,
          stockChange,
        })
      }
    })

    return deltas
  }, [initialItems, items, products])

  const searchResults = useMemo(() => {
    const q = productSearch.trim().toLowerCase()
    if (!q) return []
    return (products || [])
      .filter(
        p =>
          p.active !== false &&
          (p.name?.toLowerCase().includes(q) ||
            p.sku?.toLowerCase().includes(q) ||
            (p as any).barcode?.toLowerCase().includes(q))
      )
      .slice(0, 6)
  }, [productSearch, products])

  if (!authorized) {
    return (
      <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200">
          <div className="flex items-center gap-3 text-rose-600 mb-3">
            <Ban size={24} />
            <h3 className="font-black text-lg">Acceso Restringido</h3>
          </div>
          <p className="text-sm text-slate-600 mb-5">
            Solo <strong>Administración y Gerencia</strong> pueden modificar o anular tickets impresos.
          </p>
          <button
            type="button"
            onClick={onClose}
            className="w-full py-2.5 bg-slate-900 text-white rounded-xl font-bold text-sm"
          >
            Entendido
          </button>
        </div>
      </div>
    )
  }

  const handleAddProductToTicket = (product: Product, mode: 'pack' | 'half' | 'piece') => {
    const pricing = resolveProductPackPricing(product)
    let qtyToAdd = 1
    let unitPrice = Number(product.price || 0)

    if (mode === 'pack') {
      if (!pricing.hasConfiguredPackQty) {
        const raw = window.prompt(
          `⚠️ "${product.name}" no tiene configuradas sus piezas por paquete.\nIngresa el número EXACTO de piezas de este paquete (ej. 6, 10, 12, 15):`,
          ''
        )
        const parsed = Number(raw)
        if (!Number.isFinite(parsed) || parsed <= 0) return
        qtyToAdd = Math.round(parsed)
        unitPrice = resolveProductPackPricing(product, qtyToAdd).unitPiecePrice
      } else {
        qtyToAdd = pricing.packQty
        unitPrice = pricing.unitPiecePrice
      }
    } else if (mode === 'half') {
      if (!pricing.hasConfiguredPackQty) {
        const raw = window.prompt(
          `⚠️ "${product.name}" no tiene piezas por paquete configuradas.\n¿Cuántas piezas exactas deseas agregar para este 1/2 paquete?`,
          ''
        )
        const parsed = Number(raw)
        if (!Number.isFinite(parsed) || parsed <= 0) return
        qtyToAdd = Math.round(parsed)
        unitPrice = resolveProductPackPricing(product, qtyToAdd * 2).unitPiecePrice
      } else {
        qtyToAdd = pricing.halfPackQty
        unitPrice = pricing.unitPiecePrice
      }
    } else {
      qtyToAdd = 1
      unitPrice = isModaMiel ? pricing.unitPiecePrice : Number(product.price || 0)
    }

    setItems(prev => {
      const existingIdx = prev.findIndex(
        it =>
          stripProductIdPostfix(it.productId || '') === product.id &&
          Number(it.packQuantity || 1) === 1 &&
          Math.abs(Number(it.unitPrice) - unitPrice) < 0.01
      )
      if (existingIdx >= 0) {
        return prev.map((it, i) =>
          i === existingIdx ? { ...it, quantity: Number(it.quantity) + qtyToAdd } : it
        )
      }
      return [
        ...prev,
        {
          key: `${product.id}-${Date.now()}`,
          productId: product.id,
          parentId: product.parentId || null,
          productName: product.name,
          quantity: qtyToAdd,
          packQuantity: 1,
          unitMode: mode,
          unitPrice,
          sku: product.sku || (product as any).barcode || '',
        },
      ]
    })
    setProductSearch('')
  }

  const updateItem = (key: string, patch: Partial<EditableSaleItem>) => {
    setItems(prev => prev.map(it => (it.key === key ? { ...it, ...patch } : it)))
  }

  const removeItem = (key: string) => {
    setItems(prev => prev.filter(it => it.key !== key))
  }

  const buildComposedNotes = () => {
    const clean = notes.trim()
    const clientBlock = clientName.trim()
      ? `[Cliente: ${clientName.trim()}${clientPhone.trim() ? ` (Tel: ${clientPhone.trim()})` : ''}]`
      : ''
    return [clean, clientBlock].filter(Boolean).join('\n')
  }

  const handleSave = async (shouldPrint: boolean) => {
    setErrorMsg(null)
    if (items.length === 0) {
      setErrorMsg('El ticket debe tener al menos un artículo. Si deseas cancelarlo completo, usa "Anular Ticket".')
      return
    }
    if (items.some(it => Number(it.quantity) <= 0 || Number(it.unitPrice) < 0)) {
      setErrorMsg('Todas las cantidades deben ser mayores a 0 y los precios no pueden ser negativos.')
      return
    }
    if (newTotal <= 0) {
      setErrorMsg('El total corregido debe ser mayor a $0.00. Para dejarlo en $0, anula el ticket.')
      return
    }
    if (!reason.trim()) {
      setErrorMsg('Debes indicar el motivo de la corrección para el registro de auditoría.')
      return
    }

    setSaving(true)
    try {
      const composedNotes = buildComposedNotes()
      const res = await supabaseService.amendRetailSale(
        sale.id,
        {
          paymentMethod,
          discounts: Number(discounts || 0),
          tax: Number(sale.tax || 0),
          notes: composedNotes,
        },
        items.map(it => ({
          productId: it.productId,
          parentId: it.parentId,
          productName: it.productName,
          quantity: Number(it.quantity),
          packQuantity: Number(it.packQuantity || 1),
          unitMode: it.unitMode || 'piece',
          unitPrice: Number(it.unitPrice),
          totalPrice: Math.round(Number(it.quantity) * Number(it.unitPrice) * 100) / 100,
        })),
        reason.trim()
      )

      const newRevision = Number(res?.revision || currentRevision + 1)
      const selectedTicketWidth =
        organizationSettings?.ticketPrinterWidth ||
        (typeof window !== 'undefined' ? parseInt(localStorage.getItem('preferred_ticket_width') || '80', 10) || 80 : 80)

      const ticketHTML = renderToStaticMarkup(
        <ReceiptTicket
          order={{
            id: sale.id,
            items: items.map(it => ({
              productId: it.productId || '',
              name: it.productName,
              productName: it.productName,
              quantity: Number(it.quantity),
              price: Number(it.unitPrice),
              unitPrice: Number(it.unitPrice),
              totalPrice: Math.round(Number(it.quantity) * Number(it.unitPrice) * 100) / 100,
              sku: it.sku || '',
            })),
            status: 'completed',
            total: newTotal,
            subtotal: newSubtotal,
            discounts: Number(discounts || 0),
            tax: Number(sale.tax || 0),
            paymentMethod: paymentDisplayLabel(paymentMethod),
            tableNumber: tableNum,
            createdAt: sale.created_at,
          } as any}
          products={products}
          saleTotal={newTotal}
          paymentMethod={paymentDisplayLabel(paymentMethod)}
          tableNumber={tableNum}
          businessName={
            organizationSettings?.ticketBusinessName ||
            organizationSettings?.businessName ||
            organizationSettings?.name ||
            BRANDING.appName
          }
          address={organizationSettings?.ticketAddress || BRANDING.theme.locationBadge || ''}
          phone={organizationSettings?.ticketPhone || BRANDING.theme.receiptWhatsappPlaceholder || ''}
          secondaryPhone={
            organizationSettings?.ticketSecondaryPhone || BRANDING.theme.receiptWhatsappSecondary || ''
          }
          clientName={clientName.trim()}
          clientPhone={clientPhone.trim()}
          width={selectedTicketWidth}
          logoUrl={
            organizationSettings?.ticketLogoUrl ||
            organizationSettings?.logoUrl ||
            BRANDING.ticketLogoUrl ||
            BRANDING.logoUrl
          }
          organizationId={currentUser?.organizationId}
          date={sale.created_at}
          revision={newRevision}
          editReason={reason.trim()}
        />
      )

      if (shouldPrint) {
        await printService.printReceipt(ticketHTML, {
          title: `Ticket_Corregido_${tableNum}_${shortFolio}_Rev${newRevision}`,
          width: selectedTicketWidth,
        })
      }

      const updatedSale: EditableSaleRecord = {
        ...sale,
        items: items.map(it => ({
          ...it,
          totalPrice: Math.round(Number(it.quantity) * Number(it.unitPrice) * 100) / 100,
        })),
        subtotal: newSubtotal,
        discounts: Number(discounts || 0),
        total: newTotal,
        paymentMethod,
        notes: composedNotes,
        revision: newRevision,
        editReason: reason.trim(),
        clientName: clientName.trim(),
        clientPhone: clientPhone.trim(),
      }

      onSaved({
        action: 'amended',
        saleId: sale.id,
        revision: newRevision,
        newTotal,
        updatedSale,
        ticketHtml: ticketHTML,
        stockDeltas: res?.stock_deltas || [],
      })
      onClose()
    } catch (err: any) {
      setErrorMsg(err?.message || 'No se pudo guardar la corrección del ticket.')
    } finally {
      setSaving(false)
    }
  }

  const handleVoid = async () => {
    setErrorMsg(null)
    if (!voidReason.trim()) {
      setErrorMsg('Debes escribir el motivo de anulación del ticket.')
      return
    }
    const ok = window.confirm(
      `¿Confirmas ANULAR el ticket #${shortFolio} por $${Number(sale.total || 0).toFixed(2)}?\n\nSe reintegrará automáticamente el 100% de las piezas al inventario y quedará registrado en Auditoría.`
    )
    if (!ok) return

    setSaving(true)
    try {
      const res = await supabaseService.voidRetailSale(sale.id, voidReason.trim())
      onSaved({
        action: 'voided',
        saleId: sale.id,
        stockDeltas: (res?.restored_stock || []).map((r: any) => ({
          product_id: r.product_id,
          stock_change: Number(r.pieces_restored || 0),
        })),
      })
      onClose()
    } catch (err: any) {
      setErrorMsg(err?.message || 'No se pudo anular el ticket.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 bg-slate-950/70 backdrop-blur-xs z-50 flex items-center justify-center p-3 sm:p-4">
      <div className="bg-white rounded-2xl shadow-2xl max-w-3xl w-full max-h-[92vh] flex flex-col overflow-hidden border border-slate-200">
        {/* Header */}
        <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between gap-3 shrink-0">
          <div>
            <div className="flex items-center gap-2">
              <ShieldCheck size={18} className="text-amber-400" />
              <h2 className="font-black text-base sm:text-lg tracking-tight">
                Corregir Ticket #{shortFolio}
              </h2>
              <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-full bg-amber-400/20 text-amber-300 border border-amber-400/30">
                Rev. {currentRevision} → {currentRevision + 1}
              </span>
            </div>
            <p className="text-xs text-slate-300 mt-0.5">
              Caja #{tableNum} · {new Date(sale.created_at).toLocaleString('es-MX')} · Inventario ajustado por delta exacto
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl hover:bg-white/10 text-slate-300 hover:text-white transition-colors"
            disabled={saving}
          >
            <X size={20} />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-bold flex items-start gap-2">
              <AlertTriangle size={16} className="shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Agregar producto del catálogo */}
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3">
            <label className="block text-[11px] font-black text-slate-600 uppercase tracking-wider mb-2">
              Agregar artículo del catálogo al ticket
            </label>
            <div className="relative">
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={productSearch}
                onChange={e => setProductSearch(e.target.value)}
                placeholder="Buscar por nombre, SKU o código de barras..."
                className="w-full pl-9 pr-3 py-2 bg-white border border-slate-300 rounded-lg text-sm outline-none focus:border-slate-900"
              />
            </div>
            {searchResults.length > 0 && (
              <div className="mt-2 divide-y divide-slate-200 bg-white border border-slate-200 rounded-lg overflow-hidden">
                {searchResults.map(prod => {
                  const pricing = resolveProductPackPricing(prod)
                  return (
                    <div
                      key={prod.id}
                      className="px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs hover:bg-slate-50"
                    >
                      <div className="min-w-0">
                        <p className="font-bold text-slate-900 truncate">{prod.name}</p>
                        <p className="text-[11px] text-slate-500">
                          Stock: {prod.currentStock ?? 0} pzas
                          {pricing.hasConfiguredPackQty
                            ? ` · Paquete: ${pricing.packQty} pzas ($${pricing.unitPiecePrice.toFixed(2)}/pz)`
                            : ` · $${Number(prod.price || 0).toFixed(2)} c/u`}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        {isModaMiel && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleAddProductToTicket(prod, 'pack')}
                              className="px-2.5 py-1 bg-amber-400 hover:bg-amber-500 text-slate-950 font-black rounded-lg text-[11px]"
                            >
                              +Paq {pricing.hasConfiguredPackQty ? `(${pricing.packQty})` : '(?)'}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleAddProductToTicket(prod, 'half')}
                              className="px-2 py-1 bg-amber-100 hover:bg-amber-200 text-amber-950 font-bold rounded-lg text-[11px]"
                            >
                              +½ Paq {pricing.hasConfiguredPackQty ? `(${pricing.halfPackQty})` : '(?)'}
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => handleAddProductToTicket(prod, 'piece')}
                          className="px-2.5 py-1 bg-slate-900 hover:bg-slate-800 text-white font-bold rounded-lg text-[11px]"
                        >
                          +1 pz
                        </button>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>

          {/* Lista de artículos editables */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-xs font-black text-slate-700 uppercase tracking-wider">
                Artículos del ticket ({items.length})
              </h3>
              <span className="text-[11px] text-slate-500">
                Edita cantidad exacta (piezas) o precio unitario
              </span>
            </div>

            <div className="border border-slate-200 rounded-xl divide-y divide-slate-200 overflow-hidden">
              {items.length === 0 ? (
                <div className="p-6 text-center text-sm text-slate-400">
                  No quedan artículos en el ticket.
                </div>
              ) : (
                items.map(it => {
                  const lineTotal = Math.round(Number(it.quantity || 0) * Number(it.unitPrice || 0) * 100) / 100
                  const piecesTotal = Number(it.quantity || 0) * Number(it.packQuantity || 1)
                  return (
                    <div key={it.key} className="p-3 bg-white flex flex-col sm:flex-row sm:items-center gap-3">
                      <div className="flex-1 min-w-0">
                        <p className="font-bold text-sm text-slate-900 truncate">{it.productName}</p>
                        <p className="text-[11px] text-slate-500">
                          {it.packQuantity > 1
                            ? `${it.quantity} × ${it.packQuantity} pzas/paq = ${piecesTotal} piezas en inventario`
                            : `${piecesTotal} ${piecesTotal === 1 ? 'pieza' : 'piezas'} en inventario`}
                          {!it.productId && ' · Artículo manual (no afecta inventario)'}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {/* Cantidad */}
                        <div className="flex items-center border border-slate-300 rounded-lg overflow-hidden bg-slate-50">
                          <button
                            type="button"
                            onClick={() =>
                              updateItem(it.key, { quantity: Math.max(1, Number(it.quantity || 1) - 1) })
                            }
                            className="px-2 py-1.5 hover:bg-slate-200 text-slate-700"
                            title="Restar 1"
                          >
                            <Minus size={13} />
                          </button>
                          <input
                            type="number"
                            min="1"
                            step="1"
                            value={it.quantity}
                            onChange={e =>
                              updateItem(it.key, {
                                quantity: Math.max(0, Number(e.target.value) || 0),
                              })
                            }
                            className="w-14 text-center font-black text-xs bg-white py-1.5 outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => updateItem(it.key, { quantity: Number(it.quantity || 0) + 1 })}
                            className="px-2 py-1.5 hover:bg-slate-200 text-slate-700"
                            title="Sumar 1"
                          >
                            <Plus size={13} />
                          </button>
                        </div>

                        {/* Precio unitario */}
                        <div className="relative w-24">
                          <span className="absolute left-2 top-1/2 -translate-y-1/2 text-xs text-slate-400 font-bold">
                            $
                          </span>
                          <input
                            type="number"
                            min="0"
                            step="0.5"
                            value={it.unitPrice}
                            onChange={e =>
                              updateItem(it.key, {
                                unitPrice: Math.max(0, parseFloat(e.target.value) || 0),
                              })
                            }
                            className="w-full pl-5 pr-2 py-1.5 border border-slate-300 rounded-lg text-xs font-bold text-right outline-none focus:border-slate-900"
                          />
                        </div>

                        {/* Subtotal línea */}
                        <div className="w-20 text-right font-black text-sm text-slate-900">
                          ${lineTotal.toFixed(2)}
                        </div>

                        <button
                          type="button"
                          onClick={() => removeItem(it.key)}
                          className="p-1.5 text-rose-500 hover:bg-rose-50 rounded-lg"
                          title="Quitar del ticket"
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </div>
                  )
                })
              )}
            </div>
          </div>

          {/* Método de pago, descuento y datos cliente */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-black text-slate-600 uppercase mb-1">
                Método de pago
              </label>
              <select
                value={paymentMethod}
                onChange={e => setPaymentMethod(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm font-bold bg-white outline-none focus:border-slate-900"
              >
                <option value="cash">💵 Efectivo</option>
                <option value="transferencia">📱 Transferencia</option>
                <option value="tarjeta">💳 Tarjeta</option>
                <option value="mixed">🔄 Mixto</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-black text-slate-600 uppercase mb-1">
                Descuento global ($)
              </label>
              <input
                type="number"
                min="0"
                step="1"
                value={discounts}
                onChange={e => setDiscounts(Math.max(0, parseFloat(e.target.value) || 0))}
                className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm font-bold outline-none focus:border-slate-900"
              />
            </div>
            <div>
              <label className="block text-[11px] font-black text-slate-600 uppercase mb-1">
                Cliente (opcional)
              </label>
              <input
                type="text"
                value={clientName}
                onChange={e => setClientName(e.target.value)}
                placeholder="Nombre del cliente"
                className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm outline-none focus:border-slate-900"
              />
            </div>
            <div>
              <label className="block text-[11px] font-black text-slate-600 uppercase mb-1">
                Teléfono cliente (opcional)
              </label>
              <input
                type="text"
                value={clientPhone}
                onChange={e => setClientPhone(e.target.value)}
                placeholder="Ej. 445 123 4567"
                className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm outline-none focus:border-slate-900"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-black text-slate-600 uppercase mb-1">
                Notas / Referencia de transferencia
              </label>
              <input
                type="text"
                value={notes}
                onChange={e => setNotes(e.target.value)}
                placeholder="Notas internas o referencia de pago"
                className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm outline-none focus:border-slate-900"
              />
            </div>
          </div>

          {/* Vista previa de impacto en Inventario y Total */}
          <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl p-3.5 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-black text-emerald-900 uppercase flex items-center gap-1.5">
                <Package size={15} /> Impacto exacto en Inventario y Caja
              </span>
              <div className="flex items-center gap-2 text-sm font-black">
                <span className="text-slate-500 line-through">${Number(sale.total || 0).toFixed(2)}</span>
                <ArrowRight size={14} className="text-slate-400" />
                <span className="text-emerald-700">${newTotal.toFixed(2)}</span>
                {totalDiff !== 0 && (
                  <span
                    className={`text-xs px-2 py-0.5 rounded-full ${
                      totalDiff > 0 ? 'bg-amber-100 text-amber-800' : 'bg-blue-100 text-blue-800'
                    }`}
                  >
                    {totalDiff > 0 ? `+$${totalDiff.toFixed(2)}` : `-$${Math.abs(totalDiff).toFixed(2)}`}
                  </span>
                )}
              </div>
            </div>

            {inventoryDeltas.length === 0 ? (
              <p className="text-xs text-emerald-800 font-medium">
                Sin cambios de inventario (solo se actualizará precio, pago o datos del ticket).
              </p>
            ) : (
              <div className="space-y-1">
                {inventoryDeltas.map(d => (
                  <div
                    key={d.productId}
                    className="flex items-center justify-between text-xs bg-white/80 px-2.5 py-1.5 rounded-lg border border-emerald-200/70"
                  >
                    <span className="font-bold text-slate-800 truncate pr-2">{d.name}</span>
                    <span
                      className={`font-black shrink-0 ${
                        d.stockChange > 0 ? 'text-emerald-700' : 'text-amber-700'
                      }`}
                    >
                      {d.stockChange > 0
                        ? `+${d.stockChange} pzas devueltas al stock`
                        : `${d.stockChange} pzas descontadas del stock`}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Motivo obligatorio de auditoría */}
          <div>
            <label className="block text-[11px] font-black text-slate-700 uppercase mb-1.5">
              Motivo de la corrección (Obligatorio · Auditoría) *
            </label>
            <div className="flex flex-wrap gap-1.5 mb-2">
              {QUICK_REASONS.map(q => (
                <button
                  key={q}
                  type="button"
                  onClick={() => setReason(q)}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-bold border transition-colors ${
                    reason === q
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-200'
                  }`}
                >
                  {q}
                </button>
              ))}
            </div>
            <input
              type="text"
              value={reason}
              onChange={e => setReason(e.target.value)}
              placeholder="Describe brevemente por qué se modifica este ticket..."
              className="w-full px-3 py-2.5 border border-slate-300 rounded-xl text-sm outline-none focus:border-slate-900"
            />
          </div>

          {/* Zona de peligro: Anulación completa */}
          <div className="border-t border-slate-200 pt-3">
            <button
              type="button"
              onClick={() => setShowVoidSection(!showVoidSection)}
              className="text-xs font-bold text-rose-600 hover:text-rose-700 flex items-center gap-1.5"
            >
              <Ban size={14} />
              {showVoidSection ? 'Ocultar opción de anulación' : '¿Necesitas anular el ticket completo?'}
            </button>

            {showVoidSection && (
              <div className="mt-2.5 p-3.5 bg-rose-50 border border-rose-200 rounded-xl space-y-2.5">
                <p className="text-xs text-rose-800 font-medium">
                  Anular marcará el ticket como <strong>CANCELADO</strong>, lo excluirá de reportes y corte de caja, y{' '}
                  <strong>reintegrará automáticamente el 100% de las piezas al inventario</strong>.
                </p>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={voidReason}
                    onChange={e => setVoidReason(e.target.value)}
                    placeholder="Motivo obligatorio de anulación..."
                    className="flex-1 px-3 py-2 bg-white border border-rose-300 rounded-lg text-xs outline-none"
                  />
                  <button
                    type="button"
                    disabled={saving}
                    onClick={handleVoid}
                    className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs font-black flex items-center justify-center gap-1.5 disabled:opacity-50"
                  >
                    <Ban size={14} />
                    Anular Ticket
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-end gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="px-4 py-2.5 bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 rounded-xl text-xs font-bold"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={() => handleSave(false)}
            disabled={saving}
            className="px-4 py-2.5 bg-slate-800 hover:bg-slate-900 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 disabled:opacity-50"
          >
            {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
            Solo Guardar
          </button>
          <button
            type="button"
            onClick={() => handleSave(true)}
            disabled={saving}
            className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-black flex items-center gap-1.5 shadow-sm disabled:opacity-50"
          >
            {saving ? <Loader2 size={14} className="animate-spin" /> : <Printer size={14} />}
            Guardar y Reimprimir Corregido
          </button>
        </div>
      </div>
    </div>
  )
}
