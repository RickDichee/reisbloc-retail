import { useState, useEffect, useCallback, useMemo } from 'react'
import {
  ShoppingBag,
  Plus,
  Pencil,
  Trash2,
  TrendingUp,
  TrendingDown,
  DollarSign,
  Calendar,
  Save,
  X,
  Loader2,
  Receipt,
  Scale,
} from 'lucide-react'
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts'
import supabaseService from '@/services/supabaseService'
import { useAppStore } from '@/store/appStore'
import { Sale, Supplier } from '@/types'
import logger from '@/utils/logger'

interface GeneralPurchasesComparisonProps {
  externalDateRange?: { from: string; to: string }
  readOnly?: boolean
}

interface PurchaseRecord {
  id: string
  folio?: string | null
  date: Date
  dateRaw: string
  total: number
  subtotal?: number
  tax?: number
  status?: string
  notes?: string | null
  supplier_id?: string | null
  supplier?: { id: string; name: string } | null
}

const formatCurrency = (val: number) =>
  new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(val)

export default function GeneralPurchasesComparison({
  externalDateRange,
  readOnly = false,
}: GeneralPurchasesComparisonProps) {
  const { currentUser } = useAppStore()
  const todayStr = new Date().toLocaleDateString('en-CA')
  const thirtyDaysAgoStr = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toLocaleDateString('en-CA')

  const [localRange, setLocalRange] = useState({
    from: thirtyDaysAgoStr,
    to: todayStr,
  })

  const activeRange = externalDateRange || localRange

  const [loading, setLoading] = useState(true)
  const [purchases, setPurchases] = useState<PurchaseRecord[]>([])
  const [sales, setSales] = useState<Sale[]>([])
  const [suppliers, setSuppliers] = useState<Supplier[]>([])

  const [modalOpen, setModalOpen] = useState(false)
  const [editingOrder, setEditingOrder] = useState<PurchaseRecord | null>(null)
  const [isSaving, setIsSaving] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)

  const [form, setForm] = useState({
    date: todayStr,
    total: '',
    notes: '',
    folio: '',
    supplierId: '',
  })

  const loadData = useCallback(async () => {
    setLoading(true)
    try {
      const startDate = new Date(`${activeRange.from}T00:00:00`)
      const endDate = new Date(`${activeRange.to}T23:59:59.999`)

      const [allOrders, rangeSales, supplierList] = await Promise.all([
        supabaseService.getPurchaseOrders(),
        supabaseService.getSalesByDateRange(startDate, endDate),
        supabaseService.getSuppliers(),
      ])

      const normalizedOrders: PurchaseRecord[] = (allOrders || []).map((o: any) => {
        const raw = o.dateRaw || (o.date instanceof Date ? o.date.toLocaleDateString('en-CA') : String(o.date || todayStr).slice(0, 10))
        return {
          ...o,
          dateRaw: raw,
          total: Number(o.total || 0),
        }
      })

      setPurchases(normalizedOrders)
      setSales(rangeSales || [])
      setSuppliers(supplierList || [])
    } catch (err) {
      logger.error('purchases', 'Error loading general purchases comparison', err as any)
    } finally {
      setLoading(false)
    }
  }, [activeRange.from, activeRange.to, todayStr])

  useEffect(() => {
    if (activeRange.from && activeRange.to) {
      loadData()
    }
  }, [loadData, activeRange.from, activeRange.to])

  const filteredPurchases = useMemo(() => {
    return purchases.filter(p => p.dateRaw >= activeRange.from && p.dateRaw <= activeRange.to)
  }, [purchases, activeRange.from, activeRange.to])

  const totals = useMemo(() => {
    const totalSales = sales.reduce((sum, s: any) => sum + Number(s.total || 0), 0)
    const totalPurchases = filteredPurchases.reduce((sum, p) => sum + Number(p.total || 0), 0)
    const balance = totalSales - totalPurchases
    const purchaseRatio = totalSales > 0 ? (totalPurchases / totalSales) * 100 : 0
    const marginPct = totalSales > 0 ? (balance / totalSales) * 100 : 0
    return {
      totalSales,
      salesCount: sales.length,
      totalPurchases,
      purchasesCount: filteredPurchases.length,
      balance,
      purchaseRatio,
      marginPct,
    }
  }, [sales, filteredPurchases])

  const dailyChartData = useMemo(() => {
    const map: Record<string, { rawDate: string; label: string; ventas: number; compras: number }> = {}

    const ensureDay = (dayKey: string) => {
      if (!map[dayKey]) {
        const dt = new Date(`${dayKey}T12:00:00`)
        map[dayKey] = {
          rawDate: dayKey,
          label: dt.toLocaleDateString('es-MX', { month: 'short', day: 'numeric' }),
          ventas: 0,
          compras: 0,
        }
      }
      return map[dayKey]
    }

    sales.forEach((s: any) => {
      const dt = s.created_at ? new Date(s.created_at) : new Date()
      const dayKey = dt.toLocaleDateString('en-CA')
      ensureDay(dayKey).ventas += Number(s.total || 0)
    })

    filteredPurchases.forEach((p) => {
      ensureDay(p.dateRaw).compras += Number(p.total || 0)
    })

    return Object.values(map).sort((a, b) => a.rawDate.localeCompare(b.rawDate))
  }, [sales, filteredPurchases])

  const openCreateModal = () => {
    setEditingOrder(null)
    setFormError(null)
    setForm({
      date: todayStr,
      total: '',
      notes: '',
      folio: '',
      supplierId: '',
    })
    setModalOpen(true)
  }

  const openEditModal = (order: PurchaseRecord) => {
    setEditingOrder(order)
    setFormError(null)
    setForm({
      date: order.dateRaw || todayStr,
      total: Number(order.total || 0).toFixed(2),
      notes: order.notes || '',
      folio: order.folio || '',
      supplierId: order.supplier_id || '',
    })
    setModalOpen(true)
  }

  const handleSavePurchase = async (e: React.FormEvent) => {
    e.preventDefault()
    setFormError(null)
    const parsedTotal = parseFloat(form.total)
    if (Number.isNaN(parsedTotal) || parsedTotal <= 0) {
      setFormError('Ingresa el monto exacto del ticket mayor a $0.00')
      return
    }

    setIsSaving(true)
    try {
      const autoFolio = form.folio.trim() || `COMP-${form.date.replace(/-/g, '').slice(4)}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`
      const cleanNotes = form.notes.trim() || 'Compra general de insumos/productos'

      if (editingOrder) {
        await supabaseService.updatePurchaseOrder(editingOrder.id, {
          supplierId: form.supplierId || null,
          folio: form.folio.trim() || editingOrder.folio || autoFolio,
          date: form.date,
          total: parsedTotal,
          subtotal: parsedTotal,
          tax: 0,
          notes: cleanNotes,
        })

        if (currentUser?.id) {
          supabaseService.createAuditLog({
            userId: currentUser.id,
            action: 'purchase_adjusted',
            entityType: 'purchase_order',
            entityId: editingOrder.id,
            oldValue: { total: editingOrder.total, date: editingOrder.dateRaw, notes: editingOrder.notes },
            newValue: { total: parsedTotal, date: form.date, notes: cleanNotes },
          }).catch(() => { /* audit log non-blocking */ })
        }
      } else {
        const created = await supabaseService.createPurchaseOrder({
          supplierId: form.supplierId || null,
          folio: autoFolio,
          date: form.date,
          total: parsedTotal,
          subtotal: parsedTotal,
          tax: 0,
          status: 'received',
          notes: cleanNotes,
        }, [])

        if (currentUser?.id && created?.id) {
          supabaseService.createAuditLog({
            userId: currentUser.id,
            action: 'purchase_created',
            entityType: 'purchase_order',
            entityId: created.id,
            newValue: { total: parsedTotal, date: form.date, folio: autoFolio, notes: cleanNotes },
          }).catch(() => { /* audit log non-blocking */ })
        }
      }

      setModalOpen(false)
      await loadData()
    } catch (err: any) {
      logger.error('purchases', 'Error saving general purchase', err)
      setFormError(err?.message || 'No se pudo guardar la compra. Verifica los datos.')
    } finally {
      setIsSaving(false)
    }
  }

  const handleDeletePurchase = async (order: PurchaseRecord) => {
    if (!confirm(`¿Eliminar la compra ${order.folio || ''} por ${formatCurrency(order.total)}?`)) return
    try {
      await supabaseService.deletePurchaseOrder(order.id)
      if (currentUser?.id) {
        supabaseService.createAuditLog({
          userId: currentUser.id,
          action: 'purchase_deleted',
          entityType: 'purchase_order',
          entityId: order.id,
          oldValue: { total: order.total, date: order.dateRaw, notes: order.notes },
        }).catch(() => { /* non-blocking */ })
      }
      await loadData()
    } catch (err) {
      logger.error('purchases', 'Error deleting general purchase', err as any)
      alert('No se pudo eliminar el registro de compra.')
    }
  }

  const applyPreset = (days: number | 'month' | 'today') => {
    if (days === 'today') {
      setLocalRange({ from: todayStr, to: todayStr })
      return
    }
    if (days === 'month') {
      const now = new Date()
      const firstDay = new Date(now.getFullYear(), now.getMonth(), 1).toLocaleDateString('en-CA')
      setLocalRange({ from: firstDay, to: todayStr })
      return
    }
    const start = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toLocaleDateString('en-CA')
    setLocalRange({ from: start, to: todayStr })
  }

  return (
    <div className="space-y-6 animate-fadeIn">
      {/* Header & Actions */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-50 text-amber-800 border border-amber-200 text-[11px] font-black uppercase tracking-wider mb-2">
            <Scale size={14} /> Cotejo General · Ventas vs Compras
          </div>
          <h2 className="text-2xl font-black text-slate-900 tracking-tight">
            Compras Generales y Balance
          </h2>
          <p className="text-sm text-slate-500 font-medium">
            Registra el monto exacto de tus tickets de compra (ej. súper, mercado, abarrotes) y compáralo contra tus ventas del periodo.
          </p>
        </div>

        {!readOnly && (
          <button
            onClick={openCreateModal}
            className="bg-[var(--primary,#4A2511)] hover:opacity-95 text-white px-5 py-3 rounded-2xl font-black flex items-center justify-center gap-2 transition-all active:scale-95 shadow-lg text-sm shrink-0"
          >
            <Plus size={18} />
            <span>Registrar Compra / Ticket</span>
          </button>
        )}
      </div>

      {/* Period selector (only when not driven by Reports) */}
      {!externalDateRange && (
        <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-2 text-slate-700 font-bold text-sm mr-1">
              <Calendar size={16} className="text-amber-700" />
              <span>Periodo:</span>
            </div>
            <input
              type="date"
              value={localRange.from}
              onChange={(e) => setLocalRange({ ...localRange, from: e.target.value })}
              className="px-3 py-1.5 bg-white border border-slate-200 rounded-xl text-sm font-bold text-slate-800"
            />
            <span className="text-slate-400 text-xs font-bold">a</span>
            <input
              type="date"
              value={localRange.to}
              onChange={(e) => setLocalRange({ ...localRange, to: e.target.value })}
              className="px-3 py-1.5 bg-white border border-slate-200 rounded-xl text-sm font-bold text-slate-800"
            />
          </div>
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => applyPreset('today')}
              className="px-3 py-1.5 rounded-xl text-xs font-bold bg-white border border-slate-200 text-slate-700 hover:bg-slate-100"
            >
              Hoy
            </button>
            <button
              type="button"
              onClick={() => applyPreset(7)}
              className="px-3 py-1.5 rounded-xl text-xs font-bold bg-white border border-slate-200 text-slate-700 hover:bg-slate-100"
            >
              7 días
            </button>
            <button
              type="button"
              onClick={() => applyPreset('month')}
              className="px-3 py-1.5 rounded-xl text-xs font-bold bg-white border border-slate-200 text-slate-700 hover:bg-slate-100"
            >
              Este mes
            </button>
            <button
              type="button"
              onClick={() => applyPreset(30)}
              className="px-3 py-1.5 rounded-xl text-xs font-bold bg-white border border-slate-200 text-slate-700 hover:bg-slate-100"
            >
              30 días
            </button>
          </div>
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center py-20">
          <Loader2 className="w-10 h-10 text-amber-800 animate-spin" />
        </div>
      ) : (
        <>
          {/* KPIs Cotejo General */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-sm">
              <div className="flex items-center justify-between mb-3">
                <span className="text-[11px] font-black uppercase tracking-widest text-slate-400">
                  Total Vendido
                </span>
                <div className="p-2.5 rounded-xl bg-emerald-50 text-emerald-600">
                  <DollarSign size={20} />
                </div>
              </div>
              <p className="text-3xl font-black text-slate-900 tracking-tight">
                {formatCurrency(totals.totalSales)}
              </p>
              <p className="text-xs font-bold text-slate-500 mt-1">
                {totals.salesCount} {totals.salesCount === 1 ? 'venta registrada' : 'ventas registradas'}
              </p>
            </div>

            <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-sm">
              <div className="flex items-center justify-between mb-3">
                <span className="text-[11px] font-black uppercase tracking-widest text-slate-400">
                  Total Comprado
                </span>
                <div className="p-2.5 rounded-xl bg-amber-50 text-amber-700">
                  <ShoppingBag size={20} />
                </div>
              </div>
              <p className="text-3xl font-black text-slate-900 tracking-tight">
                {formatCurrency(totals.totalPurchases)}
              </p>
              <p className="text-xs font-bold text-slate-500 mt-1">
                {totals.purchasesCount} {totals.purchasesCount === 1 ? 'ticket de compra' : 'tickets de compra'}
                {totals.totalSales > 0 ? ` · ${totals.purchaseRatio.toFixed(1)}% de las ventas` : ''}
              </p>
            </div>

            <div
              className={`rounded-3xl border p-6 shadow-sm ${
                totals.balance >= 0
                  ? 'bg-emerald-50/70 border-emerald-200'
                  : 'bg-rose-50/70 border-rose-200'
              }`}
            >
              <div className="flex items-center justify-between mb-3">
                <span className="text-[11px] font-black uppercase tracking-widest text-slate-600">
                  Balance General (Ventas − Compras)
                </span>
                <div
                  className={`p-2.5 rounded-xl ${
                    totals.balance >= 0
                      ? 'bg-emerald-100 text-emerald-700'
                      : 'bg-rose-100 text-rose-700'
                  }`}
                >
                  {totals.balance >= 0 ? <TrendingUp size={20} /> : <TrendingDown size={20} />}
                </div>
              </div>
              <p
                className={`text-3xl font-black tracking-tight ${
                  totals.balance >= 0 ? 'text-emerald-800' : 'text-rose-800'
                }`}
              >
                {formatCurrency(totals.balance)}
              </p>
              <p
                className={`text-xs font-bold mt-1 ${
                  totals.balance >= 0 ? 'text-emerald-700' : 'text-rose-700'
                }`}
              >
                {totals.balance >= 0
                  ? `Flujo positivo${totals.totalSales > 0 ? ` · Margen ${totals.marginPct.toFixed(1)}%` : ''}`
                  : 'Compras superiores a las ventas del periodo'}
              </p>
            </div>
          </div>

          {/* Gráfica Comparativa Ventas vs Compras */}
          {dailyChartData.length > 0 && (
            <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-sm">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
                <h3 className="text-lg font-black text-slate-900">Comparativa Diaria: Ventas vs Compras</h3>
                <span className="text-xs font-bold text-slate-400">
                  {activeRange.from} al {activeRange.to}
                </span>
              </div>
              <ResponsiveContainer width="100%" height={260}>
                <BarChart data={dailyChartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis dataKey="label" stroke="#64748b" fontSize={12} tickLine={false} axisLine={false} />
                  <YAxis stroke="#64748b" fontSize={12} tickLine={false} axisLine={false} tickFormatter={(v) => `$${v}`} />
                  <Tooltip
                    cursor={{ fill: '#f8fafc' }}
                    contentStyle={{ backgroundColor: '#fff', borderRadius: '14px', border: '1px solid #e2e8f0' }}
                    formatter={(value: any) => formatCurrency(Number(value || 0))}
                  />
                  <Legend />
                  <Bar dataKey="ventas" name="Ventas" fill="#10b981" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="compras" name="Compras" fill="#b45309" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}

          {/* Listado de Compras / Tickets con Ajustes */}
          <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="px-6 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Receipt size={18} className="text-amber-800" />
                <h3 className="font-black text-slate-900 text-sm uppercase tracking-wider">
                  Tickets de Compra Registrados ({filteredPurchases.length})
                </h3>
              </div>
              {!readOnly && (
                <button
                  onClick={openCreateModal}
                  className="text-xs font-black text-amber-800 hover:underline flex items-center gap-1"
                >
                  <Plus size={14} /> Agregar compra
                </button>
              )}
            </div>

            {filteredPurchases.length === 0 ? (
              <div className="p-12 text-center space-y-3">
                <ShoppingBag className="w-10 h-10 text-slate-300 mx-auto" />
                <p className="text-slate-600 font-bold">No hay compras registradas en este periodo</p>
                <p className="text-xs text-slate-400 max-w-md mx-auto">
                  Registra el total exacto de tu ticket del súper o proveedor (por ejemplo, $900.00) para compararlo contra tus ventas.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {filteredPurchases.map((order) => (
                  <div
                    key={order.id}
                    className="p-4 sm:px-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50 transition-colors"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-black text-amber-800 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-md">
                          {order.folio || order.id.slice(0, 8)}
                        </span>
                        <span className="text-xs font-bold text-slate-500">
                          {order.date.toLocaleDateString('es-MX', { dateStyle: 'medium' })}
                        </span>
                        {order.supplier?.name && (
                          <span className="text-xs font-bold text-slate-600 bg-slate-100 px-2 py-0.5 rounded-md">
                            {order.supplier.name}
                          </span>
                        )}
                      </div>
                      <p className="font-bold text-slate-900 text-sm break-words">
                        {order.notes || 'Compra general'}
                      </p>
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                      <span className="text-lg font-black text-slate-900 font-mono">
                        {formatCurrency(order.total)}
                      </span>
                      {!readOnly && (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditModal(order)}
                            title="Ajustar / editar compra"
                            className="p-2 rounded-xl text-slate-500 hover:text-amber-800 hover:bg-amber-50 transition-colors"
                          >
                            <Pencil size={16} />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeletePurchase(order)}
                            title="Eliminar compra"
                            className="p-2 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                          >
                            <Trash2 size={16} />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}

      {/* Modal Alta / Ajuste de Compra */}
      {modalOpen && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-[2rem] shadow-2xl w-full max-w-lg overflow-hidden border border-slate-200">
            <div className="bg-slate-900 px-6 py-5 text-white flex justify-between items-center">
              <div>
                <p className="text-[10px] font-black uppercase tracking-widest text-amber-400">
                  {editingOrder ? 'Ajuste de Compra' : 'Nueva Compra General'}
                </p>
                <h3 className="text-lg font-black">
                  {editingOrder ? 'Editar / Ajustar Ticket de Compra' : 'Registrar Ticket de Compra'}
                </h3>
              </div>
              <button type="button" onClick={() => setModalOpen(false)} className="p-1 text-slate-400 hover:text-white">
                <X size={22} />
              </button>
            </div>

            <form onSubmit={handleSavePurchase} className="p-6 space-y-4">
              {formError && (
                <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs font-bold text-rose-700">
                  {formError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[11px] font-black text-slate-500 uppercase tracking-wider mb-1">
                    Monto Exacto del Ticket ($) *
                  </label>
                  <input
                    required
                    type="number"
                    step="0.01"
                    min="0.01"
                    value={form.total}
                    onChange={(e) => setForm({ ...form, total: e.target.value })}
                    placeholder="900.00"
                    className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl font-black text-slate-900 text-lg focus:outline-none focus:border-amber-700"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-black text-slate-500 uppercase tracking-wider mb-1">
                    Fecha de Compra *
                  </label>
                  <input
                    required
                    type="date"
                    value={form.date}
                    onChange={(e) => setForm({ ...form, date: e.target.value })}
                    className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-900 focus:outline-none focus:border-amber-700"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-black text-slate-500 uppercase tracking-wider mb-1">
                  Concepto / Qué se compró *
                </label>
                <textarea
                  required
                  rows={2}
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  placeholder="Ej. Súper: jamón, queso, pan baguette, refrescos, café..."
                  className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl font-medium text-slate-900 focus:outline-none focus:border-amber-700"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[11px] font-black text-slate-500 uppercase tracking-wider mb-1">
                    Folio / No. Ticket (Opcional)
                  </label>
                  <input
                    type="text"
                    value={form.folio}
                    onChange={(e) => setForm({ ...form, folio: e.target.value })}
                    placeholder="Auto si queda vacío"
                    className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-bold text-sm text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-black text-slate-500 uppercase tracking-wider mb-1">
                    Proveedor / Tienda (Opcional)
                  </label>
                  <select
                    value={form.supplierId}
                    onChange={(e) => setForm({ ...form, supplierId: e.target.value })}
                    className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl font-bold text-sm text-slate-900"
                  >
                    <option value="">Compra General / Súper</option>
                    {suppliers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="flex-1 py-3 rounded-xl font-black text-slate-500 hover:bg-slate-100 text-sm"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="flex-1 py-3 bg-[var(--primary,#4A2511)] text-white rounded-xl font-black shadow-lg flex items-center justify-center gap-2 text-sm disabled:opacity-50"
                >
                  {isSaving ? <Loader2 size={18} className="animate-spin" /> : <Save size={18} />}
                  <span>{editingOrder ? 'Guardar Ajuste' : 'Registrar Compra'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
