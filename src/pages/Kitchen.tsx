import { useEffect, useMemo, useRef, useState } from 'react'
import { Navigate } from 'react-router-dom'
import {
  ChefHat,
  Clock,
  CheckCircle2,
  Flame,
  Bot,
  Globe,
  Store,
  Printer,
  Volume2,
  VolumeX,
  RefreshCw,
  MapPin,
  Coffee,
} from 'lucide-react'
import DashboardLayout from '@/components/layout/DashboardLayout'
import { useAppStore } from '@/store/appStore'
import { supabase } from '@/config/supabase'
import supabaseService from '@/services/supabaseService'
import printService from '@/services/printService'
import { tenantHasFeature } from '@/config/tenantFeatures'
import { BRANDING } from '@/config/branding'
import { Order } from '@/types/index'

type KdsStatus = 'pending_surtir' | 'pending' | 'preparing' | 'ready' | 'entregado'

function formatElapsed(iso?: string | Date): string {
  if (!iso) return '0m'
  const diffMs = Math.max(0, Date.now() - new Date(iso).getTime())
  const mins = Math.floor(diffMs / 60000)
  if (mins < 60) return `${mins}m`
  const hrs = Math.floor(mins / 60)
  return `${hrs}h ${mins % 60}m`
}

function getChannelBadge(order: any) {
  const ch = String(order.channel || '').toLowerCase()
  const notes = String(order.notes || '').toLowerCase()
  if (ch.includes('agent') || ch.includes('whatsapp') || notes.includes('[agente')) {
    return { label: 'Agente WA', icon: Bot, cls: 'bg-emerald-100 text-emerald-800 border-emerald-200' }
  }
  if (ch.includes('web') || ch.includes('store') || notes.includes('[web')) {
    return { label: 'Menú Web', icon: Globe, cls: 'bg-blue-100 text-blue-800 border-blue-200' }
  }
  return { label: 'Mostrador', icon: Store, cls: 'bg-amber-100 text-amber-900 border-amber-200' }
}

function playNewOrderChime() {
  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext
    if (!AudioCtx) return
    const ctx = new AudioCtx()
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'triangle'
    osc.frequency.setValueAtTime(660, ctx.currentTime)
    osc.frequency.setValueAtTime(880, ctx.currentTime + 0.12)
    gain.gain.setValueAtTime(0.18, ctx.currentTime)
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35)
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start()
    osc.stop(ctx.currentTime + 0.35)
  } catch {
    // ignore autoplay restriction
  }
}

export default function Kitchen() {
  const { currentUser, organizationSettings } = useAppStore()
  const activeOrgId = currentUser?.organizationId || organizationSettings?.id || null
  const hasKds = tenantHasFeature(activeOrgId, 'kdsModule') || BRANDING.isCombosCafe

  const [orders, setOrders] = useState<Order[]>([])
  const [loading, setLoading] = useState(true)
  const [soundEnabled, setSoundEnabled] = useState(true)
  const [filterTab, setFilterTab] = useState<'active' | 'ready' | 'all'>('active')
  const prevCountRef = useRef<number>(0)

  const loadOrders = async (isRealtime = false) => {
    try {
      const list = await supabaseService.getActiveOrders()
      const sorted = (list || []).sort(
        (a: any, b: any) => new Date(a.createdAt || a.created_at || 0).getTime() - new Date(b.createdAt || b.created_at || 0).getTime()
      )
      if (isRealtime && soundEnabled && sorted.length > prevCountRef.current) {
        playNewOrderChime()
      }
      prevCountRef.current = sorted.length
      setOrders(sorted)
    } catch (e) {
      console.error('Error loading KDS orders:', e)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (!currentUser || !hasKds) return
    loadOrders(false)

    const orgId = currentUser.organizationId || supabaseService.getCurrentOrgId()
    const channel = supabase
      .channel(`kds-orders-${orgId || 'public'}-${Date.now()}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'orders',
          ...(orgId ? { filter: `organization_id=eq.${orgId}` } : {}),
        },
        () => {
          void loadOrders(true)
        }
      )
      .subscribe()

    const tick = setInterval(() => {
      setOrders(prev => [...prev])
    }, 30000)

    return () => {
      clearInterval(tick)
      supabase.removeChannel(channel)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser?.id, activeOrgId, hasKds, soundEnabled])

  if (!currentUser) return <Navigate to="/login" replace />
  if (!hasKds) return <Navigate to="/pos" replace />

  const filteredOrders = useMemo(() => {
    return orders.filter((o: any) => {
      const st = String(o.status || 'pending').toLowerCase()
      if (st === 'completed' || st === 'cancelled' || st === 'entregado') return false
      if (filterTab === 'active') return ['pending', 'pending_surtir', 'preparing', 'apartado'].includes(st)
      if (filterTab === 'ready') return ['ready', 'listo_entrega', 'pendiente_entrega'].includes(st)
      return true
    })
  }, [orders, filterTab])

  const handleStatusChange = async (order: any, nextStatus: KdsStatus | 'completed') => {
    const isAlreadyPaid = Boolean(order.isPaid || order.is_paid || order.payment_status === 'paid')
    const finalStatus = nextStatus === 'entregado' && isAlreadyPaid ? 'completed' : nextStatus
    try {
      setOrders(prev => prev.map(o => (o.id === order.id ? { ...o, status: finalStatus as any } : o)))
      await supabaseService.updateOrder(order.id, { status: finalStatus as any })
    } catch (err: any) {
      alert('No se pudo actualizar estado de comanda: ' + (err?.message || err))
      void loadOrders(false)
    }
  }

  const handlePrintKitchenTicket = async (order: any) => {
    const shortId = String(order.id || '').slice(0, 6).toUpperCase()
    const itemsHtml = (order.items || [])
      .map(
        (it: any) => `
        <div style="display:flex;justify-content:space-between;margin:4px 0;font-size:13px;font-weight:900;">
          <span>${it.quantity || 1}x ${it.productName || it.name || 'Producto'}</span>
        </div>
        ${it.notes ? `<div style="font-size:11px;margin-left:10px;">* ${it.notes}</div>` : ''}
      `
      )
      .join('')

    const html = `
      <div style="font-family:monospace;width:100%;max-width:72mm;padding:2mm;color:#000;">
        <div style="text-align:center;border-bottom:2px dashed #000;padding-bottom:4px;margin-bottom:6px;">
          <div style="font-size:15px;font-weight:900;">COMANDA COCINA</div>
          <div style="font-size:12px;font-weight:900;">FOLIO #${shortId} · ${new Date().toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' })}</div>
        </div>
        ${order.notes ? `<div style="font-size:11px;font-weight:800;margin-bottom:6px;border-bottom:1px solid #000;padding-bottom:4px;">${order.notes}</div>` : ''}
        ${itemsHtml}
        <div style="border-top:2px dashed #000;margin-top:8px;padding-top:4px;font-size:11px;text-align:center;">
          TOTAL: $${Number(order.total || 0).toFixed(2)}
        </div>
      </div>
    `
    await printService.printReceipt(html, { title: `Comanda_${shortId}`, width: 80 })
  }

  return (
    <DashboardLayout>
      <div className="space-y-5">
        {/* Header KDS */}
        <div className="bg-[#4A2511] text-white rounded-2xl p-5 shadow-lg border border-[#C87D1E]/30 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="p-3 rounded-xl bg-[#C87D1E]/20 border border-[#C87D1E]/40 text-amber-300">
              <ChefHat size={26} />
            </div>
            <div>
              <p className="text-[10px] font-black uppercase tracking-[0.2em] text-amber-300">
                Kitchen Display System · Tiempo Real
              </p>
              <h1 className="text-2xl font-black tracking-tight flex items-center gap-2">
                Monitor de Cocina <Coffee size={20} className="text-amber-300" />
              </h1>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="bg-black/25 p-1 rounded-xl flex items-center gap-1">
              {(['active', 'ready', 'all'] as const).map(tab => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setFilterTab(tab)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-black transition-colors ${
                    filterTab === tab ? 'bg-[#C87D1E] text-white' : 'text-amber-100/80 hover:text-white'
                  }`}
                >
                  {tab === 'active' ? 'En Cocina' : tab === 'ready' ? 'Listos / Entrega' : 'Todos'}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setSoundEnabled(!soundEnabled)}
              className={`p-2.5 rounded-xl border text-xs font-bold flex items-center gap-1.5 ${
                soundEnabled
                  ? 'bg-emerald-500/20 border-emerald-400/40 text-emerald-200'
                  : 'bg-white/10 border-white/20 text-slate-300'
              }`}
              title="Alerta sonora de nuevas comandas"
            >
              {soundEnabled ? <Volume2 size={16} /> : <VolumeX size={16} />}
            </button>

            <button
              type="button"
              onClick={() => loadOrders(false)}
              className="p-2.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-white"
              title="Actualizar"
            >
              <RefreshCw size={16} />
            </button>
          </div>
        </div>

        {/* Grid de Comandas */}
        {loading ? (
          <div className="py-16 text-center text-slate-500 font-bold">Cargando comandas...</div>
        ) : filteredOrders.length === 0 ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center shadow-xs">
            <ChefHat size={44} className="mx-auto text-slate-300 mb-3" />
            <h3 className="text-lg font-black text-slate-800">Sin comandas pendientes</h3>
            <p className="text-sm text-slate-500 mt-1">
              Los pedidos de mostrador, menú web y agente de WhatsApp aparecerán aquí automáticamente.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {filteredOrders.map((order: any) => {
              const st = String(order.status || 'pending').toLowerCase()
              const isPreparing = st === 'preparing'
              const isReady = st === 'ready' || st === 'listo_entrega'
              const channel = getChannelBadge(order)
              const ChannelIcon = channel.icon
              const shortId = String(order.id || '').slice(0, 6).toUpperCase()

              return (
                <div
                  key={order.id}
                  className={`bg-white rounded-2xl border-2 shadow-sm overflow-hidden flex flex-col ${
                    isReady
                      ? 'border-emerald-400'
                      : isPreparing
                      ? 'border-amber-400'
                      : 'border-rose-400'
                  }`}
                >
                  {/* Card Header */}
                  <div
                    className={`px-4 py-3 flex items-center justify-between gap-2 ${
                      isReady ? 'bg-emerald-50' : isPreparing ? 'bg-amber-50' : 'bg-rose-50'
                    }`}
                  >
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-black text-base text-slate-900">#{shortId}</span>
                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black border ${channel.cls}`}>
                          <ChannelIcon size={11} />
                          {channel.label}
                        </span>
                        {(order.isPaid || order.is_paid || order.payment_status === 'paid') && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-600 text-white">
                            ✓ PAGADO
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-600 font-semibold flex items-center gap-1 mt-0.5">
                        <Clock size={11} /> Hace {formatElapsed(order.createdAt || order.created_at)}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => handlePrintKitchenTicket(order)}
                      className="p-2 bg-white hover:bg-slate-100 rounded-xl border border-slate-200 text-slate-700"
                      title="Imprimir comanda de cocina"
                    >
                      <Printer size={15} />
                    </button>
                  </div>

                  {/* Notas / Entrega */}
                  {(order.notes || order.delivery_address) && (
                    <div className="px-4 py-2 bg-slate-50 border-b border-slate-100 text-xs text-slate-700 font-semibold flex items-start gap-1.5">
                      <MapPin size={13} className="shrink-0 mt-0.5 text-[#C87D1E]" />
                      <span className="break-words">{order.delivery_address || order.notes}</span>
                    </div>
                  )}

                  {/* Items */}
                  <div className="p-4 flex-1 space-y-2">
                    {(order.items || []).map((it: any, idx: number) => (
                      <div
                        key={it.id || idx}
                        className="flex items-start justify-between gap-2 pb-2 border-b border-slate-100 last:border-0 last:pb-0"
                      >
                        <div className="flex items-start gap-2">
                          <span className="px-2 py-0.5 bg-slate-900 text-white rounded-lg text-xs font-black shrink-0">
                            {it.quantity || 1}x
                          </span>
                          <div>
                            <p className="text-sm font-black text-slate-900 leading-tight">
                              {it.productName || it.name || 'Producto'}
                            </p>
                            {it.notes && (
                              <p className="text-[11px] font-bold text-amber-700 mt-0.5">* {it.notes}</p>
                            )}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Footer Actions */}
                  <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex items-center gap-2">
                    {!isPreparing && !isReady && (
                      <button
                        type="button"
                        onClick={() => handleStatusChange(order, 'preparing')}
                        className="flex-1 py-2.5 bg-amber-500 hover:bg-amber-600 text-slate-950 font-black text-xs rounded-xl flex items-center justify-center gap-1.5"
                      >
                        <Flame size={14} /> Preparar
                      </button>
                    )}
                    {isPreparing && (
                      <button
                        type="button"
                        onClick={() => handleStatusChange(order, 'ready')}
                        className="flex-1 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs rounded-xl flex items-center justify-center gap-1.5"
                      >
                        <CheckCircle2 size={14} /> Marcar Listo
                      </button>
                    )}
                    {isReady && (
                      <button
                        type="button"
                        onClick={() => handleStatusChange(order, 'entregado')}
                        className="flex-1 py-2.5 bg-slate-900 hover:bg-slate-800 text-white font-black text-xs rounded-xl flex items-center justify-center gap-1.5"
                      >
                        <CheckCircle2 size={14} /> Entregado y Cerrar
                      </button>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>
    </DashboardLayout>
  )
}
