import { useEffect, useMemo, useState, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import logger from '@/utils/logger'
import { useAppStore } from '@/store/appStore'
import { BRANDING } from '@/config/branding'
import supabaseService from '@/services/supabaseService'
import imageCacheService from '@/services/imageCacheService'
import { supabase } from '@/config/supabase'
import DashboardLayout from '@/components/layout/DashboardLayout'
import ProductGrid from '@/components/pos/ProductGrid'
import OrderPanel from '@/components/pos/OrderPanel'
import PaymentPanel, { PaymentResult } from '@/components/pos/PaymentPanel'
import OrderNoteModal from '@/components/pos/OrderNoteModal'
import ManualItemModal from '@/components/pos/ManualItemModal'
import ReceiptTicket from '@/components/pos/ReceiptTicket'
import TicketShareModal from '@/components/pos/TicketShareModal'
import PendingOrdersModal from '@/components/pos/PendingOrdersModal'
import { renderToStaticMarkup } from 'react-dom/server'
import { Product, OrderItem, Order } from '@/types/index'
import { shiftService } from '@/services/shiftService'
import { syncService } from '@/services/syncService'
import { offlineStorage } from '@/services/offlineStorage'
import printService from '@/services/printService'
import { useBarcodeScanner } from '@/hooks/useBarcodeScanner'
import { tenantHasFeature } from '@/config/tenantFeatures'
import { sanitizeHTML } from '@/utils/sanitize'
import { playCashRegisterSound } from '@/utils/audioAlerts'
import { isEffectivelyOnline } from '@/utils/network'
import { PlusCircle, Search, Printer, DollarSign, LayoutGrid, AlertTriangle, Share2, Plus, Edit2, X, User, Users, Save, Loader2, SlidersHorizontal, ShoppingBag, ChevronUp, ChevronDown, RotateCcw, ArrowLeftRight, CreditCard, Pencil, Lock } from 'lucide-react'
import { Navigate, useNavigate } from 'react-router-dom'
import { useTerminalSession } from '@/hooks/useTerminalSession'
import { TerminalLockModal } from '@/components/pos/TerminalLockModal'
import { useInactivityLock } from '@/hooks/useInactivityLock'
import { InactivityLockModal } from '@/components/pos/InactivityLockModal'
import TicketEditModal, { EditableSaleRecord } from '@/components/pos/TicketEditModal'
import { isAdminOrManagement } from '@/config/roles'
import { resolveProductPackPricing, stripProductIdPostfix } from '@/utils/packPricing'
import { maskPhone } from '@/utils/piiMask'
import auditService from '@/services/auditService'

export default function POS() {
  const { t } = useTranslation()
  const {
    currentUser,
    isInitializing,
    products,
    setProducts,
    currentTicketNumber,  // Legacy: antes "currentTableNumber"
    setCurrentTicket,  // Legacy: antes "setCurrentTable"
    draftOrders,
    addItemToDraft,
    incrementDraftItem,
    decrementDraftItem,
    removeDraftItem,
    updateDraftItemPrice,
    updateDraftItemQuantity,
    clearDraftForTicket,
    organizationSettings,
    setOrganizationSettings,
    users,
    setUsers,
    logout,
  } = useAppStore()

  const {
    isLocked: isInactivityLocked,
    lockNow: handleLockTerminal,
    unlock: handleUnlockTerminal,
  } = useInactivityLock({
    enabled: Boolean(currentUser),
    userId: currentUser?.id,
    timeoutSeconds: Number(organizationSettings?.posInactivityTimeoutSeconds ?? 0),
  })

  const currentBusinessTitle = organizationSettings?.ticketBusinessName || organizationSettings?.businessName || organizationSettings?.name || currentUser?.businessName || BRANDING.appName

  // 🛡️ MECANISMO A: Monitoreo en tiempo real de terminales de cobro activas concurrentes
  const {
    isLocked: isTerminalLocked,
    planName: terminalPlanName,
    maxRegisters: terminalMaxRegisters,
    competingTerminal,
    claimControl: handleClaimTerminalControl
  } = useTerminalSession()

  const [loading, setLoading] = useState(true)
  const [editingItem, setEditingItem] = useState<OrderItem | null>(null)
  const [receiptModal, setReceiptModal] = useState<{
    isOpen: boolean;
    html: string;
    total: number;
    items: any[];
    orderId: string;
    paymentMethod: string;
    clientPhone?: string;
    clientName?: string;
  } | null>(null)

  const [paymentPanel, setPaymentPanel] = useState<{
    isOpen: boolean
    orderId: string | null
    orderTotal: number
    orderIds?: string[]
    initialMethod?: 'cash' | 'transfer' | 'card'
  }>({
    isOpen: false,
    orderId: null,
    orderTotal: 0,
    orderIds: [],
    initialMethod: 'cash'
  })

  const [lastSaleTicket, setLastSaleTicket] = useState<{
    id: string
    folio: string
    html: string
    total: number
    paymentMethod: string
    clientName?: string
  } | null>(null)
  const [lastCompletedSaleRecord, setLastCompletedSaleRecord] = useState<EditableSaleRecord | null>(null)
  const [editingTicketSale, setEditingTicketSale] = useState<EditableSaleRecord | null>(null)
  const [loadingLastTicket, setLoadingLastTicket] = useState(false)
  const navigate = useNavigate()
  const canEditPrintedTickets = isAdminOrManagement(currentUser?.role)
  const hasKds = tenantHasFeature(currentUser?.organizationId || organizationSettings?.id || null, 'kdsModule') || BRANDING.isCombosCafe

  const [searchTerm, setSearchTerm] = useState('')
  const [showManualItemModal, setShowManualItemModal] = useState(false)
  const [activeShift, setActiveShift] = useState<any>(null)
  const [stockWarning, setStockWarning] = useState<{ isOpen: boolean, items: any[] }>({ isOpen: false, items: [] })
  const [showShareModal, setShowShareModal] = useState(false)

  const [editingRegisterId, setEditingRegisterId] = useState<number | null>(null)
  const [editingRegisterName, setEditingRegisterName] = useState<string>('')
  const [showHardwareConfig] = useState(false)
  const [showManualAdjustModal, setShowManualAdjustModal] = useState(false)
  const [activeOrdersList, setActiveOrdersList] = useState<Order[]>([])
  const [showPendingOrdersModal, setShowPendingOrdersModal] = useState(false)
  const [showMobileCartDrawer, setShowMobileCartDrawer] = useState(false)

  const [selectedTicketWidth, setSelectedTicketWidth] = useState<number>(() => {
    return organizationSettings?.ticketPrinterWidth || (typeof window !== 'undefined' ? (parseInt(localStorage.getItem('preferred_ticket_width') || '80') || 80) : 80) || 80
  })

  useEffect(() => {
    if (organizationSettings?.ticketPrinterWidth) {
      setSelectedTicketWidth(organizationSettings.ticketPrinterWidth)
    }
  }, [organizationSettings?.ticketPrinterWidth])

  const handleSelectTicketWidth = (newWidth: number) => {
    setSelectedTicketWidth(newWidth)
    if (typeof window !== 'undefined') {
      localStorage.setItem('preferred_ticket_width', String(newWidth))
    }
    const updated = { ...(organizationSettings || {}), ticketPrinterWidth: newWidth }
    setOrganizationSettings(updated)
    if (currentUser?.organizationId && currentUser?.role === 'admin') {
      supabase.from('organizations').update({ settings: updated }).eq('id', currentUser.organizationId).then().catch(console.error)
    }
    if (receiptModal) {
      try {
        const reRendered = renderToStaticMarkup(
          <ReceiptTicket
            order={{ id: 'Venta', items: receiptModal.items, status: 'completed', total: receiptModal.total } as any}
            products={products}
            saleTotal={receiptModal.total}
            paymentMethod={receiptModal.paymentMethod}
            tableNumber={tableNumber}
            businessName={currentBusinessTitle || BRANDING.appName}
            address={organizationSettings?.ticketAddress || BRANDING.theme.locationBadge || ""}
            phone={organizationSettings?.ticketPhone || BRANDING.theme.receiptWhatsappPlaceholder || ""}
            secondaryPhone={organizationSettings?.ticketSecondaryPhone || BRANDING.theme.receiptWhatsappSecondary || ""}
            clientName={receiptModal.clientName}
            clientPhone={receiptModal.clientPhone}
            width={newWidth}
            logoUrl={organizationSettings?.ticketLogoUrl || organizationSettings?.logoUrl || BRANDING.ticketLogoUrl || BRANDING.logoUrl}
            organizationId={currentUser?.organizationId}
          />
        )
        setReceiptModal({
          ...receiptModal,
          html: reRendered
        })
      } catch (e) {
        console.warn('Error re-rendering ticket with new width:', e)
      }
    }
  }

  // CRM Clients state & loading
  const [clients, setClients] = useState<any[]>([])
  const [selectedClient, setSelectedClient] = useState<any>(null)
  const [showClientSelector, setShowClientSelector] = useState(false)
  const [clientSearchTerm, setClientSearchTerm] = useState('')
  const [showNewClientModal, setShowNewClientModal] = useState(false)
  const [newClientName, setNewClientName] = useState('')
  const [newClientPhone, setNewClientPhone] = useState('')
  const [newClientEmail, setNewClientEmail] = useState('')
  const [isSavingClient, setIsSavingClient] = useState(false)

  const loadClients = async () => {
    if (!currentUser?.organizationId) return
    try {
      // usando supabase importado estáticamente
      const { data, error } = await supabase
        .from('clients')
        .select('*')
        .eq('organization_id', currentUser.organizationId)
        .is('deleted_at', null)
        .order('name', { ascending: true })
      if (!error && data) {
        setClients(data)
      }
    } catch (e) {
      console.error('Error fetching clients in POS:', e)
    }
  }

  useEffect(() => {
    loadClients()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser?.organizationId])

  const handleCreateQuickClient = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!newClientName.trim() || !currentUser) return
    setIsSavingClient(true)
    try {
      const created = await supabaseService.createClientWithDuplicateCheck(
        {
          name: newClientName.trim(),
          phone: newClientPhone.trim() || undefined,
          email: newClientEmail.trim() || undefined
        },
        currentUser.id
      )

      await loadClients()
      setSelectedClient(created)
      setShowNewClientModal(false)
      setNewClientName('')
      setNewClientPhone('')
      setNewClientEmail('')
      alert(`✅ Cliente CRM "${created.name}" registrado e integrado con éxito (Audit Log).`)
    } catch (err: any) {
      alert(`⚠️ ${err.message}`)
    } finally {
      setIsSavingClient(false)
    }
  }

  // 1. Obtener cajas desde settings
  const registers = useMemo(() => {
    const stored = organizationSettings?.cashRegisters
    if (stored && typeof stored === 'object' && Object.keys(stored).length > 0) {
      return stored as Record<string, string>
    }
    return {
      "1": "Caja 1",
      "2": "Caja 2"
    }
  }, [organizationSettings])

  const registerAssignments = useMemo(() => {
    return (organizationSettings?.registerAssignments || {}) as Record<string, string>
  }, [organizationSettings])

  const tableButtons = useMemo(() => {
    const allNums = Object.keys(registers).map(Number).sort((a, b) => a - b)
    const isAdminOrManager = ['admin', 'manager', 'owner', 'superadmin'].includes(currentUser?.role?.toLowerCase() || '')

    if (isAdminOrManager) {
      return allNums
    }

    // Para Empleados / Cajeros (ej. Hilda): Mostrar únicamente su Caja Asignada + 1 Caja de Emergencia
    let assignedNum: number | null = null
    for (const num of allNums) {
      const assignedUserId = registerAssignments[num.toString()]
      if (assignedUserId === currentUser?.id) {
        assignedNum = num
        break
      }
    }

    const userRegister = assignedNum || 1
    const emergencyRegister = allNums.length > 1 ? allNums[allNums.length - 1] : (userRegister === 1 ? 2 : 1)

    const visible = [userRegister]
    if (emergencyRegister !== userRegister && !visible.includes(emergencyRegister)) {
      visible.push(emergencyRegister)
    }

    return visible.sort((a, b) => a - b)
  }, [registers, registerAssignments, currentUser])

  const handleAddRegister = async () => {
    if (currentUser?.role !== 'admin') return alert('Solo el administrador puede agregar cajas.')
    const nextNum = tableButtons.length > 0 ? Math.max(...tableButtons) + 1 : 1
    const newRegisters = {
      ...registers,
      [nextNum.toString()]: `Caja ${nextNum}`
    }

    const updatedSettings = {
      ...(organizationSettings || {}),
      cashRegisters: newRegisters
    }

    setOrganizationSettings(updatedSettings)
    setCurrentTicket(nextNum)

    if (currentUser?.organizationId && currentUser?.role === 'admin') {
      try {
        // usando supabase importado estáticamente
        await supabase
          .from('organizations')
          .update({ settings: updatedSettings })
          .eq('id', currentUser.organizationId)

        // Actualizar currentUser.organizationSettings
        useAppStore.setState({
          currentUser: {
            ...currentUser,
            organizationSettings: updatedSettings
          }
        })
      } catch (e) {
        console.error('Error saving register to Supabase:', e)
      }
    }
  }

  const handleSaveRegisterName = async (num: number) => {
    if (currentUser?.role !== 'admin') return alert('Solo el administrador puede renombrar cajas.')
    setEditingRegisterId(null)
    const trimmed = editingRegisterName.trim()
    if (!trimmed) return

    const newRegisters = {
      ...registers,
      [num.toString()]: trimmed
    }

    const updatedSettings = {
      ...(organizationSettings || {}),
      cashRegisters: newRegisters
    }

    setOrganizationSettings(updatedSettings)

    if (currentUser?.organizationId && currentUser?.role === 'admin') {
      try {
        // usando supabase importado estáticamente
        await supabase
          .from('organizations')
          .update({ settings: updatedSettings })
          .eq('id', currentUser.organizationId)

        // Actualizar currentUser.organizationSettings
        useAppStore.setState({
          currentUser: {
            ...currentUser,
            organizationSettings: updatedSettings
          }
        })
      } catch (e) {
        console.error('Error saving register name to Supabase:', e)
      }
    }
  }

  const handleDeleteRegister = async (num: number) => {
    if (currentUser?.role !== 'admin') return alert('Solo el administrador puede eliminar cajas.')
    if (tableButtons.length <= 1) {
      alert('Debe haber al menos 1 caja activa.')
      return
    }

    const nextRegisters = { ...registers }
    delete nextRegisters[num.toString()]

    const nextAssignments = { ...registerAssignments }
    delete nextAssignments[num.toString()]

    const updatedSettings = {
      ...(organizationSettings || {}),
      cashRegisters: nextRegisters,
      registerAssignments: nextAssignments
    }

    setOrganizationSettings(updatedSettings)

    const remainingButtons = Object.keys(nextRegisters).map(Number).sort((a, b) => a - b)
    if (tableNumber === num) {
      setCurrentTicket(remainingButtons[0])
    }

    // Limpiar borrador local
    const nextDrafts = { ...draftOrders }
    delete nextDrafts[num]
    useAppStore.setState({ draftOrders: nextDrafts })

    if (currentUser?.organizationId && currentUser?.role === 'admin') {
      try {
        // usando supabase importado estáticamente
        await supabase
          .from('organizations')
          .update({ settings: updatedSettings })
          .eq('id', currentUser.organizationId)

        // Actualizar currentUser.organizationSettings
        useAppStore.setState({
          currentUser: {
            ...currentUser,
            organizationSettings: updatedSettings
          }
        })
      } catch (e) {
        console.error('Error deleting register from Supabase:', e)
      }
    }
  }

  const tableNumber = currentTicketNumber || 1
  const items = draftOrders[tableNumber] || []
  const currentTotal = items.reduce((sum, i) => sum + (i.unitPrice * i.quantity), 0)
  const isReadOnly = currentUser?.role === 'supervisor'

  const usesPackByDefault = tenantHasFeature(currentUser?.organizationId || null, 'packLabel') || BRANDING.isModaMiel
  const hasCardTerminal = tenantHasFeature(currentUser?.organizationId || null, 'cardTerminal')
  const hasPriceAdjustmentFeature = tenantHasFeature(currentUser?.organizationId || null, 'ticketPriceAdjustment')
  const [priceMode, setPriceMode] = useState<'pieza' | 'mayoreo' | 'paquete' | 'bulto'>(() => usesPackByDefault ? 'paquete' : 'pieza')

  useEffect(() => {
    setPriceMode(usesPackByDefault ? 'paquete' : 'pieza')
  }, [usesPackByDefault])

  const [isHeaderExpanded, setIsHeaderExpanded] = useState(false)

  const priceModeRef = useRef(priceMode)
  useEffect(() => {
    priceModeRef.current = priceMode
  }, [priceMode])

  // ⛑️ FIX EGRESS: throttle del refetch del catálogo por Realtime.
  // El canal dispara un evento por cada fila actualizada (una venta de N
  // artículos = N eventos) y cada evento re-descargaba el catálogo
  // completo con getAllRetailProducts(). Igual que el throttle de 5 min
  // que ya tiene getAllProducts, aquí ignoramos refetches si el último
  // fue hace menos de 5 minutos: la pantalla ya muestra el caché local.
  const RETAIL_REFETCH_MIN_MS = 5 * 60 * 1000
  const lastRetailRefetchRef = useRef<number>(0)

  const filteredProducts = useMemo(() => {
    const result = products
    if (!searchTerm) return result
    const lower = searchTerm.toLowerCase()
    return result.filter(p =>
      p.name.toLowerCase().includes(lower) ||
      p.sku?.toLowerCase().includes(lower) ||
      p.barcode?.includes(lower)
    )
  }, [products, searchTerm])

  // PUSH local sync
  useEffect(() => {
    const localIp = organizationSettings?.localSyncServerIp || localStorage.getItem('local_sync_server_ip')
    if (!navigator.onLine && localIp && tableNumber) {
      const currentItems = draftOrders[tableNumber] || []
      const url = `${localIp.replace(/\/$/, '')}/api/drafts`
      fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ticketNumber: tableNumber, items: currentItems })
      }).catch(err => console.warn('⚠️ Falló sincronización local:', err))
    }
  }, [draftOrders, tableNumber, organizationSettings?.localSyncServerIp])

  // PULL local sync
  useEffect(() => {
    let interval: any
    const syncOfflineLocalDrafts = async () => {
      const localIp = organizationSettings?.localSyncServerIp || localStorage.getItem('local_sync_server_ip')
      if (!navigator.onLine && localIp) {
        try {
          const url = `${localIp.replace(/\/$/, '')}/api/drafts`
          const res = await fetch(url)
          if (res.ok) {
            const data = await res.json()
            const currentDrafts = useAppStore.getState().draftOrders
            let hasChanges = false
            const nextDrafts = { ...currentDrafts }

            Object.entries(data).forEach(([key, items]: [string, any]) => {
              const num = Number(key)
              if (JSON.stringify(currentDrafts[num]) !== JSON.stringify(items)) {
                nextDrafts[num] = items
                hasChanges = true
              }
            })

            if (hasChanges) {
              useAppStore.setState({ draftOrders: nextDrafts })
            }
          }
        } catch (e) {
          console.warn('Error fetching from local sync server:', e)
        }
      }
    }

    if (!navigator.onLine) {
      syncOfflineLocalDrafts()
      interval = setInterval(syncOfflineLocalDrafts, 5000)
    }

    return () => clearInterval(interval)
  }, [organizationSettings?.localSyncServerIp])

  useEffect(() => {
    loadProducts()
    checkShift()

    supabaseService.syncOfflineLocalOrdersToRemote().catch(console.error)
    supabaseService.getAllClients().then(setClients).catch(console.error)
    supabaseService.getActiveOrders().then(setActiveOrdersList).catch(console.error)

    const orgId = currentUser?.organizationId || supabaseService.getCurrentOrgId()
    const channelName = `pos-realtime-${orgId || 'public'}-${Date.now()}`
    let ordersDebounceTimer: ReturnType<typeof setTimeout> | null = null
    let clientsDebounceTimer: ReturnType<typeof setTimeout> | null = null
    const syncChannel = supabase
      .channel(channelName)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'orders',
          ...(orgId ? { filter: `organization_id=eq.${orgId}` } : {})
        },
        () => {
          if (ordersDebounceTimer) clearTimeout(ordersDebounceTimer)
          ordersDebounceTimer = setTimeout(async () => {
            logger.info('pos', '⚡ Realtime update: Refrescando lista de pedidos activos...')
            const updated = await supabaseService.getActiveOrders()
            setActiveOrdersList(updated || [])
          }, 2500)
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'retail_products',
          ...(orgId ? { filter: `organization_id=eq.${orgId}` } : {})
        },
        async () => {
          // ⛑️ FIX EGRESS: throttle de 5 min (igual que getAllProducts).
          // Sin esto, cada evento Realtime re-descarga el catálogo entero.
          const now = Date.now()
          if (now - lastRetailRefetchRef.current < RETAIL_REFETCH_MIN_MS) {
            logger.info('pos', '⏭️ Realtime retail_products: refetch omitido por throttle (< 5 min)')
            return
          }
          lastRetailRefetchRef.current = now
          logger.info('pos', '⚡ Realtime update: Refrescando catálogo de productos...')
          const prods = await supabaseService.getAllRetailProducts(orgId)
          if (prods && prods.length > 0) {
            setProducts(prods)
            imageCacheService.saveCachedProducts(prods).catch(console.error)
          }
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'clients',
          ...(orgId ? { filter: `organization_id=eq.${orgId}` } : {})
        },
        () => {
          if (clientsDebounceTimer) clearTimeout(clientsDebounceTimer)
          clientsDebounceTimer = setTimeout(async () => {
            const updated = await supabaseService.getAllClients()
            setClients(updated || [])
          }, 2500)
        }
      )
      .subscribe()

    return () => {
      if (ordersDebounceTimer) clearTimeout(ordersDebounceTimer)
      if (clientsDebounceTimer) clearTimeout(clientsDebounceTimer)
      supabase.removeChannel(syncChannel)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser?.organizationId])

  useEffect(() => {
    if (users.length === 0) {
      supabaseService.getAllUsers()
        .then(setUsers)
        .catch(e => console.error('Error loading users in POS:', e))
    }
  }, [users.length, setUsers])

  useBarcodeScanner((code, scannerNum) => {
    if (isReadOnly || !currentUser) return
    const targetTicket = (scannerNum && tableButtons.includes(scannerNum)) ? scannerNum : tableNumber
    const scanned = code.trim().toLowerCase()

    let isPackScan = false
    const matchedProduct = products.find(p => {
      const pPiece = (p.barcode || p.sku || '').trim().toLowerCase()
      const pPack = ((p as any).barcode_pack || (p as any).barcodePack || `${pPiece}-paq`).toLowerCase()
      
      if (scanned === pPack || scanned === `${pPiece}-paq` || (p.sku && scanned === `${p.sku.toLowerCase()}-paq`)) {
        isPackScan = true
        return true
      }
      return scanned === pPiece || scanned === (p.sku || '').toLowerCase()
    })

    if (!matchedProduct) return

    if (targetTicket !== currentTicketNumber) {
      setCurrentTicket(targetTicket)
    }
    const isPackModeActive = isPackScan || priceModeRef.current === 'paquete'
    handleAddProduct(matchedProduct, isPackModeActive)
  })

  async function checkShift() {
    if (!currentUser) return
    try {
      const shift = await shiftService.getActiveShift(currentUser.id)
      setActiveShift(shift)
    } catch (e) {
      logger.error('pos', 'Error checking shift', e as any)
    }
  }

  async function loadProducts() {
    // 0. Failsafe: nunca permitir que la pantalla de carga se quede congelada más de 2.5 segundos
    const failsafeTimeout = setTimeout(() => {
      setLoading(false)
    }, 2500)

    // 1. Cargar instantáneamente desde caché local (IndexedDB/localStorage) a 0ms
    try {
      const cached = await imageCacheService.getCachedProducts()
      if (cached && cached.length > 0) {
        setProducts(cached)
        setLoading(false)
      } else {
        // Fallback secundario directo a localStorage por si acaso
        const raw = localStorage.getItem('cached_retail_products')
        if (raw) {
          const parsed = JSON.parse(raw)
          if (parsed && parsed.length > 0) {
            setProducts(parsed)
            setLoading(false)
          }
        }
      }
    } catch (e) {
      // Ignorar error de lectura de caché
    }

    // 2. Sincronizar catálogo actualizado desde Supabase en segundo plano
    try {
      const orgId = currentUser?.organizationId || supabaseService.getCurrentOrgId()
      const prods = await supabaseService.getAllRetailProducts(orgId)
      if (prods && prods.length > 0) {
        setProducts(prods)
        // ⛑️ FIX EGRESS: el fetch inicial ya cuenta como refetch reciente
        lastRetailRefetchRef.current = Date.now()
        imageCacheService.saveCachedProducts(prods).catch(console.error)
      }
    } catch (error) {
      logger.error('pos', 'Error loading retail products', error as any)
    } finally {
      clearTimeout(failsafeTimeout)
      setLoading(false)
    }
  }

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && searchTerm) {
      const isPackModeActive = priceModeRef.current === 'paquete'
      const exactMatch = products.find(p => p.barcode === searchTerm || p.sku === searchTerm)
      if (exactMatch) {
        handleAddProduct(exactMatch, isPackModeActive)
        setSearchTerm('')
        return
      }
      if (filteredProducts.length === 1) {
        handleAddProduct(filteredProducts[0], isPackModeActive)
        setSearchTerm('')
        return
      }
    }
  }

  const handleUpdateItemNote = (itemId: string, note: string) => {
    useAppStore.setState(state => {
      const tableDraft = state.draftOrders[tableNumber] || [];
      const updatedDraft = tableDraft.map(item =>
        item.id === itemId ? { ...item, notes: note } : item
      );
      return {
        draftOrders: { ...state.draftOrders, [tableNumber]: updatedDraft }
      };
    });
  }

  function handleAddProduct(product: Product, isPackageMode: boolean = usesPackByDefault) {
    if (!currentUser || isReadOnly) return

    // Para clientes sin modo paquete (San Judas Tadeo, Los Chunches) o cuando se selecciona modo Pieza:
    if (!usesPackByDefault || !isPackageMode) {
      const pieceProduct = {
        ...product,
        price: Number(product.price || 0),
        packQuantity: 1
      }
      addItemToDraft(tableNumber, pieceProduct, currentUser.id)
      return
    }

    // 📦 MODO PAQUETE (Exclusivo Moda Miel): Usar el packQuantity REAL del producto (6, 10, 12, 15, etc.).
    // NUNCA inventar 10 ni dividir entre 10 si el producto no está configurado.
    const basePricing = resolveProductPackPricing(product)
    let packQty = basePricing.packQty
    let unitPackPrice = basePricing.unitPiecePrice

    if (!basePricing.hasConfiguredPackQty) {
      const rawInput = window.prompt(
        `⚠️ "${product.name}" no tiene configuradas sus piezas por paquete en inventario.\n\nIngresa el número EXACTO de piezas de este paquete (ej. 6, 10, 12, 15) para evitar cobros o desfases de stock:`,
        ''
      )
      if (rawInput === null) return
      const parsedQty = parseInt(rawInput.trim(), 10)
      if (!Number.isFinite(parsedQty) || parsedQty <= 0) {
        alert('Cantidad inválida. Ingresa un número entero mayor a 0.')
        return
      }
      packQty = parsedQty
      unitPackPrice = resolveProductPackPricing(product, packQty).unitPiecePrice
    }

    const computedProduct = {
      ...product,
      price: unitPackPrice,
      packQuantity: 1
    }

    for (let i = 0; i < packQty; i++) {
      addItemToDraft(tableNumber, computedProduct, currentUser.id)
    }
  }

  const handleAddManualItem = (description: string, price: number, packQty: number = 1) => {
    if (!currentUser || isReadOnly) return
    const virtualProduct: any = {
      id: `manual-${Date.now()}`,
      name: description,
      price: price,
      category: 'Manual',
      image: '',
      packQuantity: 1
    }

    const count = packQty > 1 ? packQty : 1
    for (let i = 0; i < count; i++) {
      addItemToDraft(tableNumber, virtualProduct, currentUser.id)
    }
    
    // Audit Log: Manual item added
    supabaseService.createAuditLog({
      userId: currentUser.id,
      action: 'POS_MANUAL_ITEM_ADDED',
      entityType: 'POS',
      entityId: `caja-${tableNumber}`,
      newValue: { description, price, packQty: count }
    }).catch(err => console.error('Error logging manual item:', err))
  }

  const handleCreatePendingOrder = async () => {
    if (items.length === 0 || !currentUser) return

    // 🔒 En retail normal solo Admin/Gerencia crea apartados sin cobrar; en F&B/KDS cualquier operador puede enviar pedidos a cocina
    const isAuthorized = hasKds || isAdminOrManagement(currentUser?.role) || (currentUser?.role || '').toLowerCase() === 'supervisor'
    
    if (!isAuthorized) {
      alert('🔒 Acceso Restringido:\nLa creación de pedidos y apartados sin cobrar está reservada únicamente para Gerencia y Administradores.')
      return
    }

    const clientInfo = selectedClient 
      ? `${selectedClient.name} ${selectedClient.phone ? `(Tel: ${selectedClient.phone})` : ''}`
      : prompt(hasKds ? 'Nombre del cliente / Pasillo o referencia para Cocina:' : 'Nombre / Datos del cliente para guardar este pedido/apartado:')

    if (!clientInfo || !clientInfo.trim()) return

    try {
      const orderPayload: any = {
        tableNumber,
        items: items.map(i => ({
          id: i.id,
          productId: i.productId,
          productName: i.productName,
          quantity: i.quantity,
          unitPrice: i.unitPrice
        })),
        total: currentTotal,
        notes: clientInfo,
        status: 'pending_surtir',
        createdBy: currentUser.id,
        organizationId: currentUser.organizationId,
        paidAmount: 0,
        pendingBalance: currentTotal,
        paymentStatus: 'unpaid',
        isPaid: false
      }

      const orderId = await supabaseService.createOrder(orderPayload)

      // 📝 LOG DE AUDITORÍA OBLIGATORIO DE CREACIÓN DE PEDIDO
      await supabaseService.createAuditLog({
        userId: currentUser.id,
        action: 'POS_PENDING_ORDER_CREATED',
        entityType: 'ORDER',
        entityId: orderId,
        newValue: {
          clientInfo,
          total: currentTotal,
          itemsCount: items.length,
          createdBy: currentUser.username || currentUser.email || currentUser.id,
          role: currentUser.role
        }
      })

      // Reservar inventario en DB (descontar de retail_products y products)
      const stockToDeduct = items
        .filter(i => i.productId && !i.productId.toLowerCase().startsWith('manual-'))
        .map(i => ({
          productId: i.productId,
          quantity: -(Number(i.quantity) || 1) * (i.packQuantity || 1)
        }))
      if (stockToDeduct.length > 0) {
        await supabaseService.updateRetailStockBatch(stockToDeduct)
      }

      // Actualizar existencias en la UI local inmediatamente (sumando todas las líneas del mismo producto)
      const updatedProds = products.map(p => {
        const totalDeducted = items
          .filter(i => stripProductIdPostfix(i.parentId || i.productId || i.id) === p.id)
          .reduce((sum, i) => sum + (Number(i.quantity) || 1) * (Number(i.packQuantity) || 1), 0)
        if (totalDeducted > 0 && p.hasInventory) {
          return {
            ...p,
            currentStock: Math.max(0, (Number(p.currentStock) || 0) - totalDeducted)
          }
        }
        return p
      })
      setProducts(updatedProds)
      imageCacheService.saveCachedProducts(updatedProds).catch(console.error)

      clearDraftForTicket(tableNumber)
      setSelectedClient(null)

      alert(
        hasKds
          ? `🍳 Pedido #${(orderId || '').slice(0, 8).toUpperCase()} enviado a Cocina (KDS) correctamente.`
          : `✅ Pedido/Apartado #${(orderId || '').slice(0, 8).toUpperCase()} creado por ${currentUser.username || 'Gerencia'} y registrado en Auditoría. Stock reservado.`
      )
      const updatedList = await supabaseService.getActiveOrders()
      setActiveOrdersList(updatedList || [])
    } catch (err: any) {
      console.warn('Error/RLS al guardar en Supabase, realizando respaldo local seguro:', err)
      const fallbackId = `ord-${Date.now()}`
      supabaseService.saveLocalPendingOrder({
        tableNumber,
        items,
        total: currentTotal,
        notes: clientInfo,
        status: 'pending_surtir',
        createdBy: currentUser.id,
        organizationId: currentUser.organizationId,
        paidAmount: 0,
        pendingBalance: currentTotal,
        paymentStatus: 'unpaid',
        isPaid: false,
        id: fallbackId,
        createdAt: new Date().toISOString()
      })

      clearDraftForTicket(tableNumber)
      setSelectedClient(null)

      alert(`✅ Pedido/Apartado #${fallbackId.slice(0, 8).toUpperCase()} creado y respaldado con éxito. Stock reservado.`)
      const updatedList = await supabaseService.getActiveOrders()
      setActiveOrdersList(updatedList || [])
    }
  }

  const handleCheckoutPendingOrder = async (order: Order) => {
    // 🔒 Concurrency check: Verificar en Supabase si este pedido ya fue cobrado o cancelado
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
    if (uuidRegex.test(order.id)) {
      try {
        const { data: remoteOrder, error } = await supabase
          .from('orders')
          .select('status, is_paid')
          .eq('id', order.id)
          .single()

        if (!error && remoteOrder) {
          if (remoteOrder.status === 'completed' || remoteOrder.is_paid) {
            alert('⚠️ Este pedido ya fue cobrado y finalizado por otro usuario en otra caja.')
            const updated = await supabaseService.getActiveOrders()
            setActiveOrdersList(updated || [])
            return
          }
          if (remoteOrder.status === 'cancelled') {
            alert('⚠️ Este pedido fue cancelado.')
            const updated = await supabaseService.getActiveOrders()
            setActiveOrdersList(updated || [])
            return
          }
        }
      } catch (e) {
        console.warn('Error checking order status before checkout:', e)
      }
    }

    const draftItems: OrderItem[] = order.items.map(item => {
      const prod = products.find(p => p.id === item.productId)
      return {
        id: item.id || `order-item-${Math.random()}`,
        productId: item.productId,
        productName: item.productName,
        unitPrice: item.unitPrice,
        quantity: item.quantity,
        packQuantity: 1,
        sku: (item as any).sku || prod?.sku || prod?.barcode || ''
      }
    })

    useAppStore.setState(state => ({
      draftOrders: {
        ...state.draftOrders,
        [tableNumber]: draftItems
      }
    }))

    const paid = Number((order as any).paidAmount ?? (order as any).paid_amount ?? 0)
    const pendingBal = (order as any).pendingBalance !== undefined && Number((order as any).pendingBalance) >= 0
      ? Number((order as any).pendingBalance)
      : ((order as any).pending_balance !== undefined && Number((order as any).pending_balance) >= 0
        ? Number((order as any).pending_balance)
        : Math.max(0, Number(order.total || 0) - paid))

    setPaymentPanel({
      isOpen: true,
      orderId: order.id,
      orderTotal: pendingBal > 0 ? pendingBal : Number(order.total || 0),
      orderIds: [order.id]
    })
  }

  const handleUpdatePrice = (itemId: string, newPrice: number) => {
    if (!currentUser || isReadOnly) return
    const item = items.find(i => i.id === itemId)
    if (item) {
      const isPriceReduction = newPrice < item.unitPrice
      const isAdmin = ['admin', 'owner', 'superadmin'].includes(currentUser.role?.toLowerCase() || '')

      if (isPriceReduction && !isAdmin && !hasPriceAdjustmentFeature) {
        alert(`⚠️ ALERTA DE EXCEPCIÓN DE PRECIO (ADMIN):
Se está aplicando un precio especial ($${newPrice.toFixed(2)}) por debajo del precio público a una sola pieza.
Esta excepción será registrada en el registro de auditoría y quedará notificada en las observaciones del Cierre de Caja.`)
      }

      updateDraftItemPrice(tableNumber, itemId, newPrice)
      
      // 📝 Registro de Auditoría Inmutable con hash SHA-256 (SOC 2)
      auditService.logDiscountApplied(currentUser.id, `caja-${tableNumber}`, {
        itemId,
        oldPrice: item.unitPrice,
        newPrice,
        productName: item.name || item.productName || 'Producto',
        isException: isPriceReduction,
        adjustedBy: currentUser.name || currentUser.username || currentUser.email,
        userRole: currentUser.role,
      }).catch(err => console.error('Error logging price adjustment:', err))

      // Registrar nota de ajuste en el turno de caja activo si aplica reducción
      if (isPriceReduction && activeShift?.id) {
        const noteMsg = `⚠️ Excepción de Precio Aplicada por ${currentUser.name || currentUser.username}: ${item.name} de $${item.unitPrice.toFixed(2)} a $${newPrice.toFixed(2)}`
        shiftService.appendShiftNote(activeShift.id, noteMsg)
      }
    }
  }

  const handlePrintAccount = async (tableNum: number) => {
    try {
      const draftItems = draftOrders[tableNum] || []
      const total = draftItems.reduce((sum, i) => sum + (i.unitPrice * i.quantity), 0)
      if (total === 0) return

      const ticketHTML = renderToStaticMarkup(
        <ReceiptTicket
          order={{ id: 'Pre-cuenta', items: draftItems, status: 'pending', total: total } as any}
          products={products}
          saleTotal={total}
          paymentMethod="Pendiente"
          tableNumber={tableNum}
          businessName={currentBusinessTitle || BRANDING.appName}
          address={organizationSettings?.ticketAddress || BRANDING.theme.locationBadge || ""}
          phone={organizationSettings?.ticketPhone || BRANDING.theme.receiptWhatsappPlaceholder || ""}
          secondaryPhone={organizationSettings?.ticketSecondaryPhone || BRANDING.theme.receiptWhatsappSecondary || ""}
          clientName={selectedClient?.name}
          clientPhone={selectedClient?.phone}
          width={selectedTicketWidth}
          logoUrl={organizationSettings?.ticketLogoUrl || organizationSettings?.logoUrl || BRANDING.ticketLogoUrl || BRANDING.logoUrl}
          organizationId={currentUser?.organizationId}
        />
      )
      await printService.printReceipt(ticketHTML, { title: 'Pre-cuenta', width: selectedTicketWidth })
    } catch (error) {
      logger.error('pos', 'Error printing account', error as any)
      alert('Error al imprimir cuenta')
    }
  }

  const checkStockAvailability = (orders: any[], currentDraft: any[]) => {
    // Combine all items to be sold
    const allItems = [...currentDraft, ...orders.flatMap(o => o.items || [])]

    // Agrupar por producto para sumar cantidades totales (Considerando Productos Mayoristas)
    const totals: Record<string, number> = {}
    allItems.forEach(item => {
      const targetId = item.parentId || item.productId
      if (targetId) {
        totals[targetId] = (totals[targetId] || 0) + (item.quantity * (item.packQuantity || 1))
      }
    })

    const warnings: any[] = []

    Object.keys(totals).forEach(prodId => {
      const product = products.find(p => p.id === prodId)
      if (product && product.hasInventory) {
        const currentStock = product.currentStock || 0
        if (currentStock < totals[prodId]) {
          warnings.push({
            name: product.name,
            current: currentStock,
            requested: totals[prodId],
            deficit: totals[prodId] - currentStock
          })
        }
      }
    })

    return warnings
  }

  const confirmCheckout = () => {
    const draftTotal = items.reduce((sum, item) => sum + (item.unitPrice * item.quantity), 0)

    if (draftTotal === 0) return

    setPaymentPanel({
      isOpen: true,
      orderId: 'retail-direct',
      orderTotal: draftTotal,
      orderIds: []
    })
  }

  // 💵 1-Click Cobro Directo en Efectivo: Venta instantánea sin popups, impresión directa y pantalla lista para el siguiente cliente
  const handleDirectCashCheckout = async () => {
    if (!currentUser || isReadOnly) return
    const draftTotal = items.reduce((sum, item) => sum + (item.unitPrice * item.quantity), 0)
    if (draftTotal === 0) return

    // 1. Stock Check 🛡️
    const formattedDraft = items.map(i => ({ ...i, productId: i.productId }))
    const stockIssues = checkStockAvailability([], formattedDraft)
    if (stockIssues.length > 0) {
      setStockWarning({ isOpen: true, items: stockIssues })
      return
    }

    // 2. Cobro Inmediato
    await handlePaymentComplete({
      transactionId: `cash-${Date.now()}`,
      paymentMethod: 'cash',
      currency: 'MXN',
      total: draftTotal
    })
  }

  // 🏦 Apertura directa de ventana de Transferencia para registrar referencia/banco
  const handleOpenTransferModal = () => {
    if (!currentUser || isReadOnly) return
    const draftTotal = items.reduce((sum, item) => sum + (item.unitPrice * item.quantity), 0)
    if (draftTotal === 0) return

    const formattedDraft = items.map(i => ({ ...i, productId: i.productId }))
    const stockIssues = checkStockAvailability([], formattedDraft)
    if (stockIssues.length > 0) {
      setStockWarning({ isOpen: true, items: stockIssues })
      return
    }

    setPaymentPanel({
      isOpen: true,
      orderId: 'retail-direct',
      orderTotal: draftTotal,
      orderIds: [],
      initialMethod: 'transfer'
    })
  }

  // 💳 Apertura de cobro con Tarjeta / Terminal TPV (BBVA)
  const handleOpenCardModal = () => {
    if (!currentUser || isReadOnly) return
    const draftTotal = items.reduce((sum, item) => sum + (item.unitPrice * item.quantity), 0)
    if (draftTotal === 0) return

    const formattedDraft = items.map(i => ({ ...i, productId: i.productId }))
    const stockIssues = checkStockAvailability([], formattedDraft)
    if (stockIssues.length > 0) {
      setStockWarning({ isOpen: true, items: stockIssues })
      return
    }

    setPaymentPanel({
      isOpen: true,
      orderId: 'retail-direct',
      orderTotal: draftTotal,
      orderIds: [],
      initialMethod: 'card'
    })
  }

    const handleBypassCrmClient = () => {
    if (!currentUser) return
    
    // Registrar Audit Log del Bypass de CRM por el cajero
    supabaseService.createAuditLog({
      userId: currentUser.id,
      action: 'POS_CRM_CLIENT_BYPASS',
      entityType: 'POS',
      entityId: `caja-${tableNumber}`,
      newValue: {
        total: currentTotal,
        reason: 'Venta realizada sin asociación de cliente CRM (Bypass autorizado por cajero)'
      }
    }).catch(err => console.error('Error logging CRM bypass:', err))

    setShowClientSelector(false)
    confirmCheckout()
  }

  const handlePaymentComplete = async (result: PaymentResult) => {
    if (!currentUser || isReadOnly) return

    try {
      const mappedMethod = (result.paymentMethod as any) === 'transfer' ? 'transferencia' :
        result.paymentMethod === 'card' ? 'tarjeta' : 
        (result.paymentMethod === 'card_mercadopago' ? 'transferencia' : result.paymentMethod)

      const { orderIds } = paymentPanel
      const isCheckingOutPendingOrder = Boolean(orderIds && orderIds.length > 0)
      const ordersToProcess = activeOrdersList.filter(o => (orderIds || []).includes(o.id))
      const allItems = items.length > 0 ? items : ordersToProcess.flatMap(o => o.items || [])

      let baseNotes = isCheckingOutPendingOrder ? 'Liquidación de Pedido/Apartado' : 'Venta Directa Retail'
      if (result.authCode) {
        baseNotes += ' | Aut: ' + result.authCode
      }
      if (result.last4) {
        baseNotes += ' | Tarjeta: ****' + result.last4
      }
      if (result.transferReference) {
        baseNotes += ' | Ref: ' + result.transferReference
      }
      if (result.transferBank) {
        baseNotes += ' (' + result.transferBank + ')'
      }
      if (result.notes) {
        baseNotes += ' - ' + result.notes
      }

      const salePayload: any = {
        tableNumber,
        subtotal: paymentPanel.orderTotal,
        total: result.total,
        paymentMethod: mappedMethod,
        saleBy: currentUser.id,
        notes: baseNotes,
        clientId: selectedClient?.id,
        clientName: selectedClient?.name,
        clientPhone: selectedClient?.phone
      }

      // Persist a single idempotency key before networking. The same intent is
      // retried after an ambiguous timeout, so it can be confirmed once only.
      const clientMutationId = crypto.randomUUID()
      salePayload.clientMutationId = clientMutationId
      const syncOperationId = await syncService.queueOperation('CREATE_RETAIL_SALE', {
        sale: salePayload,
        items: allItems,
        options: {
          skipStockDeduction: isCheckingOutPendingOrder,
          reservedOrderIds: isCheckingOutPendingOrder ? orderIds : []
        }
      }, { processImmediately: false })

      let syncedSaleId: string | null = null
      if (isEffectivelyOnline()) {
        await syncService.processQueue()
        const syncRes = syncService.consumeOperationResult(syncOperationId)
        if (syncRes?.saleId) {
          syncedSaleId = String(syncRes.saleId)
        }
      }

      const pendingSaleOperation = await offlineStorage.getSyncOperation(syncOperationId)
      const salePendingSync = Boolean(pendingSaleOperation)
      if (salePendingSync) {
        logger.warn('pos', 'Venta confirmada localmente y pendiente de sincronización', { clientMutationId })
        alert('Venta registrada de forma segura en este dispositivo. Queda pendiente de sincronización y no debes cobrarla nuevamente.')
      }

      // Si proviene de órdenes pendientes, marcarlas como completadas y remover de caché local
      if (!salePendingSync && orderIds && orderIds.length > 0) {
        for (const oId of orderIds) {
          // The RPC closes the reserved order in the same transaction as the sale.
          supabaseService.removeLocalPendingOrder(oId)
        }
        const refreshed = await supabaseService.getActiveOrders()
        setActiveOrdersList(refreshed || [])
      } else if (salePendingSync && orderIds && orderIds.length > 0) {
        logger.info('pos', 'Pedido pendiente se conserva abierto hasta confirmar la venta sincronizada.')
      }

      // Descontar inventario en memoria para actualización visual instantánea (sumando todas las líneas del mismo producto)
      if (!isCheckingOutPendingOrder) {
        const updatedProds = products.map(p => {
          const totalDeducted = allItems
            .filter(i => stripProductIdPostfix(i.parentId || i.productId || i.id) === p.id)
            .reduce((sum, i) => sum + (Number(i.quantity) || 1) * (Number(i.packQuantity) || 1), 0)
          if (totalDeducted > 0 && p.hasInventory) {
            return {
              ...p,
              currentStock: Math.max(0, (Number(p.currentStock) || 0) - totalDeducted)
            }
          }
          return p
        })
        setProducts(updatedProds)
        imageCacheService.saveCachedProducts(updatedProds).catch(console.error)
      }

      // Usar el UUID real de retail_sales cuando se sincronizó en línea para que el folio y la edición rápida coincidan 100%
      const saleId = syncedSaleId || `sale-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
      const shortFolio = saleId.replace(/^ticket-/, '').replace(/^sale-/, '').slice(0, 8).toUpperCase()
      const saleCreatedAt = new Date().toISOString()

      try {
        const ticketHTML = renderToStaticMarkup(
          <ReceiptTicket
            order={{ id: saleId, items: allItems, status: 'completed', total: result.total } as any}
            products={products}
            saleTotal={result.total}
            paymentMethod={mappedMethod}
            authCode={result.authCode}
            last4={result.last4}
            tableNumber={tableNumber}
            businessName={currentBusinessTitle || BRANDING.appName}
            address={organizationSettings?.ticketAddress || BRANDING.theme.locationBadge || ""}
            phone={organizationSettings?.ticketPhone || BRANDING.theme.receiptWhatsappPlaceholder || ""}
            secondaryPhone={organizationSettings?.ticketSecondaryPhone || BRANDING.theme.receiptWhatsappSecondary || ""}
            clientName={selectedClient?.name}
            clientPhone={selectedClient?.phone}
            width={selectedTicketWidth}
            logoUrl={organizationSettings?.ticketLogoUrl || organizationSettings?.logoUrl || BRANDING.ticketLogoUrl || BRANDING.logoUrl}
            organizationId={currentUser?.organizationId}
          />
        )

        // Guardar para reimpresión y edición rápida desde POS
        setLastSaleTicket({
          id: saleId,
          folio: shortFolio,
          html: ticketHTML,
          total: result.total,
          paymentMethod: mappedMethod,
          clientName: selectedClient?.name
        })

        if (syncedSaleId) {
          const composedSaleNotes = selectedClient?.name
            ? `${baseNotes}\n[Cliente: ${selectedClient.name}${selectedClient.phone ? ` (Tel: ${selectedClient.phone})` : ''}]`.trim()
            : baseNotes
          setLastCompletedSaleRecord({
            id: syncedSaleId,
            tableNumber,
            items: allItems.map(it => ({
              productId: stripProductIdPostfix(it.productId || it.id) || null,
              parentId: stripProductIdPostfix(it.parentId || '') || null,
              productName: it.productName || (it as any).name || 'Artículo',
              quantity: Number(it.quantity || 1),
              packQuantity: Number(it.packQuantity || 1),
              unitMode: (it as any).unitMode || 'piece',
              unitPrice: Number(it.unitPrice || 0),
              totalPrice: Math.round(Number(it.quantity || 1) * Number(it.unitPrice || 0) * 100) / 100,
              sku: (it as any).sku || ''
            })),
            subtotal: paymentPanel.orderTotal || result.total,
            discounts: 0,
            tax: 0,
            total: result.total,
            paymentMethod: mappedMethod,
            saleBy: currentUser.id,
            notes: composedSaleNotes,
            status: 'completed',
            revision: 1,
            created_at: saleCreatedAt,
            clientName: selectedClient?.name,
            clientPhone: selectedClient?.phone
          })
        } else {
          setLastCompletedSaleRecord(null)
        }

        // Lanzar impresión térmica de inmediato
        printService.printReceipt(ticketHTML, {
          title: `Ticket_${tableNumber}_${shortFolio}`,
          width: selectedTicketWidth
        }).catch(err => logger.warn('pos', 'Auto-print error', err))
      } catch (printErr) {
        logger.error('pos', 'No se pudo generar ticket', printErr as any)
      }

      // 🍳 En tenants F&B con KDS (ej. Combos + Café): al cobrar directo en mostrador,
      // enviar automáticamente la comanda pagada al Monitor de Cocina (/kitchen)
      if (hasKds && !isCheckingOutPendingOrder && allItems.length > 0) {
        const kdsLabel = selectedClient?.name
          ? `[Mostrador · PAGADO] ${selectedClient.name}${selectedClient.phone ? ` (${selectedClient.phone})` : ''}`
          : `[Mostrador · PAGADO] Folio #${shortFolio} · Caja ${tableNumber}`
        supabaseService.createOrder({
          tableNumber,
          items: allItems.map(i => ({
            id: i.id,
            productId: i.productId,
            productName: i.productName || (i as any).name || 'Producto',
            quantity: i.quantity,
            unitPrice: i.unitPrice,
            notes: (i as any).notes || ''
          })),
          total: result.total,
          notes: kdsLabel,
          status: 'pending_surtir',
          createdBy: currentUser.id,
          organizationId: currentUser.organizationId,
          paidAmount: result.total,
          pendingBalance: 0,
          paymentStatus: 'paid',
          isPaid: true
        } as any).catch(err => logger.warn('pos', 'No se pudo enviar comanda automática al KDS:', err))
      }

      // Dejar la pantalla lista para el siguiente cliente de inmediato (cero fricción)
      setSelectedClient(null)
      clearDraftForTicket(tableNumber)
      setPaymentPanel({ isOpen: false, orderId: null, orderTotal: 0, orderIds: [] })
      setReceiptModal(null)
      setShowMobileCartDrawer(false)
      playCashRegisterSound()
    } catch (error: any) {
      logger.error('pos', 'Error recording sale', error)
      alert(`Error: ${error.message}`)
    }
  }

  // ✏️ Botón rápido en POS para corregir el último ticket impreso (Solo Admin y Gerencia)
  const handleOpenEditLastTicket = async () => {
    if (!canEditPrintedTickets) {
      alert('🔒 Acceso Restringido: Solo Administración y Gerencia pueden modificar o anular tickets impresos.')
      return
    }
    if (lastCompletedSaleRecord && lastCompletedSaleRecord.status !== 'cancelled') {
      setEditingTicketSale(lastCompletedSaleRecord)
      return
    }
    setLoadingLastTicket(true)
    try {
      const latest = await supabaseService.getLatestCompletedRetailSale()
      if (!latest) {
        alert('No se encontró ningún ticket reciente activo para corregir.')
        return
      }
      setLastCompletedSaleRecord(latest as EditableSaleRecord)
      setEditingTicketSale(latest as EditableSaleRecord)
    } catch (err: any) {
      alert('Error al cargar el último ticket: ' + (err?.message || err))
    } finally {
      setLoadingLastTicket(false)
    }
  }

  if (isInitializing || (loading && !currentUser)) {
    return (
      <div className="min-h-screen bg-slate-900 flex flex-col items-center justify-center">
        <Loader2 className="w-10 h-10 text-emerald-500 animate-spin mb-4" />
        <p className="text-white font-mono text-sm tracking-widest uppercase">Cargando Punto de Venta...</p>
      </div>
    )
  }

  if (!currentUser) {
    return <Navigate to="/login" replace />
  }

  if (loading && products.length === 0) {
    return (
      <DashboardLayout>
        <div className="flex flex-col items-center justify-center min-h-[60vh] gap-3">
          <Loader2 className="w-8 h-8 text-teal-500 animate-spin mb-1" />
          <p className="text-slate-500 font-bold text-sm">Cargando catálogo de productos...</p>
          <button
            type="button"
            onClick={() => setLoading(false)}
            className="mt-2 text-xs text-slate-600 hover:text-slate-600 underline font-medium cursor-pointer"
          >
            Continuar a caja sin esperar
          </button>
        </div>
      </DashboardLayout>
    )
  }

  return (
    <DashboardLayout>
      <div className="min-h-full md:h-[calc(100vh-5rem)] flex flex-col gap-4">
        {/* Mobile Sticky Header Bar */}
        <div className="flex md:hidden flex-col gap-2 bg-white p-2.5 rounded-xl border border-gray-200 shadow-xs shrink-0">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
              <span className="text-xs font-black text-slate-800 uppercase tracking-tight">
                {registers[tableNumber.toString()] || `Caja ${tableNumber}`}
              </span>
              {usesPackByDefault && (
                <span className="text-[11px] bg-slate-100 text-slate-600 px-2 py-0.5 rounded font-black uppercase">
                  {priceMode}
                </span>
              )}
            </div>
            <div className="flex items-center gap-1.5">
              <button
                onClick={() => setShowManualItemModal(true)}
                className="p-1.5 bg-slate-900 text-white rounded-lg hover:bg-slate-800 transition-all active:scale-95"
                title="Agregar item manual"
              >
                <Plus size={14} />
              </button>
              <button
                onClick={() => setIsHeaderExpanded(!isHeaderExpanded)}
                className="px-2 py-1 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg text-[11px] font-black uppercase flex items-center gap-1 transition-all border border-slate-200"
              >
                {isHeaderExpanded ? 'Ocultar Cajas 🔼' : 'Cajas / Más 🔽'}
              </button>
            </div>
          </div>

          {/* Buscador móvil siempre accesible */}
          <div className="relative w-full">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-600" />
            <input
              type="text"
              className="w-full pl-8 pr-7 py-1.5 border border-slate-200 rounded-lg bg-slate-50 text-xs font-bold text-slate-900 focus:bg-white focus:border-[var(--primary)] focus:ring-2 focus:ring-[var(--primary)]/20 transition-all outline-none placeholder:text-slate-600"
              placeholder="🔍 Escanear código o buscar..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              onKeyDown={handleSearchKeyDown}
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 text-slate-600 hover:text-slate-700 rounded-full"
              >
                <X size={13} />
              </button>
            )}
          </div>
        </div>

        {/* Unified Header with Search and Accounts */}
        {/* Unified Header with Search and Accounts - 2 Tier Optimized for 4:3 & 16:9 */}
        <div className={`bg-white p-3 sm:p-4 rounded-2xl shadow-xs border border-slate-200 flex flex-col gap-3 shrink-0 ${isHeaderExpanded ? 'flex animate-scaleIn' : 'hidden md:flex'}`}>
          {/* Fila 1: Control de Cajas & Acciones Rápidas */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 w-full">
            {/* Selector de Cajas */}
            <div className="flex items-center gap-1.5 bg-slate-100/90 p-1.5 rounded-xl border border-slate-200/80 flex-wrap">
              <div className="flex items-center gap-1.5 pl-1.5 pr-2 text-slate-500">
                <LayoutGrid size={16} className="text-slate-600" />
                <span className="text-[11px] font-black uppercase tracking-wider hidden sm:inline text-slate-600">Cajas:</span>
              </div>
              {tableButtons.map(num => {
                const isEditing = editingRegisterId === num
                const isSelected = tableNumber === num
                const registerName = registers[num.toString()] || `Caja ${num}`
                const assignedUserId = registerAssignments[num.toString()]
                const assignedUser = users.find(u => u.id === assignedUserId)
                const assignedName = assignedUser ? (assignedUser.username || assignedUser.email?.split('@')[0]) : ''

                return (
                  <div key={num} className="flex items-center">
                    {isEditing ? (
                      <div className="flex items-center gap-1 bg-white p-1 rounded-lg border border-slate-300 shadow-xs">
                        <input
                          type="text"
                          value={editingRegisterName}
                          onChange={(e) => setEditingRegisterName(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') handleSaveRegisterName(num)
                            else if (e.key === 'Escape') setEditingRegisterId(null)
                          }}
                          className="px-1.5 py-0.5 text-xs font-bold outline-none text-slate-900 w-20 sm:w-24 border-r border-slate-200"
                          placeholder="Nombre caja"
                          autoFocus
                        />
                        <select
                          value={assignedUserId || ''}
                          onChange={async (e) => {
                            const val = e.target.value
                            const newAssignments = {
                              ...registerAssignments,
                              [num.toString()]: val
                            }
                            const updatedSettings = {
                              ...(organizationSettings || {}),
                              registerAssignments: newAssignments
                            }
                            setOrganizationSettings(updatedSettings)
                            if (currentUser?.organizationId) {
                              try {
                                await supabase
                                  .from('organizations')
                                  .update({ settings: updatedSettings })
                                  .eq('id', currentUser.organizationId)

                                useAppStore.setState({
                                  currentUser: {
                                    ...currentUser,
                                    organizationSettings: updatedSettings
                                  }
                                })
                              } catch (err) {
                                console.error('Error saving assignments:', err)
                              }
                            }
                          }}
                          className="text-[11px] font-bold bg-transparent outline-none text-slate-700 max-w-20 sm:max-w-24 cursor-pointer"
                        >
                          <option value="">-- Libre --</option>
                          {users.map(u => (
                            <option key={u.id} value={u.id}>{u.username || u.email?.split('@')[0]}</option>
                          ))}
                        </select>
                        <button 
                          onClick={() => handleSaveRegisterName(num)}
                          className="text-[11px] bg-slate-900 text-white px-1.5 py-0.5 rounded font-bold hover:bg-slate-800 shrink-0"
                        >
                          OK
                        </button>
                      </div>
                    ) : (
                      <button
                        onClick={() => setCurrentTicket(num)}
                        onDoubleClick={() => {
                          if (currentUser?.role === 'admin') {
                            setEditingRegisterId(num)
                            setEditingRegisterName(registerName)
                          }
                        }}
                        className={`px-3 py-1.5 rounded-lg text-xs font-black uppercase transition-all flex items-center gap-1.5 ${
                          isSelected 
                            ? 'bg-white text-slate-950 shadow-xs border border-slate-200 ring-2 ring-emerald-500/20' 
                            : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/60'
                        }`}
                        title={currentUser?.role === 'admin' ? "Doble clic para editar caja/cajero" : undefined}
                      >
                        {isSelected && <span aria-hidden="true" className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />}
                        <span>
                          {registerName}
                          {assignedName ? ` (${assignedName})` : ''}
                        </span>
                        {isSelected && currentUser?.role === 'admin' && (
                          <div className="flex items-center gap-1 ml-1 shrink-0">
                            <span 
                              onClick={(e) => {
                                e.stopPropagation()
                                setEditingRegisterId(num)
                                setEditingRegisterName(registerName)
                              }}
                              className="opacity-50 hover:opacity-100 cursor-pointer p-0.5 hover:bg-slate-100 rounded"
                              title="Editar Caja"
                            >
                              <Edit2 size={11} />
                            </span>
                            <span 
                              onClick={async (e) => {
                                e.stopPropagation()
                                if (confirm(`¿Estás seguro de que deseas eliminar la ${registerName}? Se perderán los borradores de esta caja.`)) {
                                  await handleDeleteRegister(num)
                                }
                              }}
                              className="opacity-50 hover:opacity-100 text-red-500 cursor-pointer font-bold p-0.5 hover:bg-red-50 rounded"
                              title="Eliminar Caja"
                            >
                              <X size={11} />
                            </span>
                          </div>
                        )}
                      </button>
                    )}
                  </div>
                )
              })}
              {currentUser?.role === 'admin' && (
                <button
                  onClick={handleAddRegister}
                  className="p-1.5 hover:bg-white text-slate-600 hover:text-slate-900 rounded-lg transition-all flex items-center justify-center border border-dashed border-slate-300 hover:border-slate-400"
                  title="Agregar Nueva Caja"
                >
                  <Plus size={13} />
                </button>
              )}
            </div>

            {/* Acciones Rápidas & Offline */}
            <div className="flex items-center gap-2 shrink-0">
              {!navigator.onLine && (
                <div className="flex items-center gap-1.5 bg-amber-50 border border-amber-200 px-2.5 py-1.5 rounded-xl text-amber-800 text-[11px] font-bold">
                  <AlertTriangle size={14} className="text-amber-700 shrink-0" />
                  <span className="hidden sm:inline">{t('pos.localWifi')}</span>
                  <input
                    type="text"
                    placeholder={t('pos.serverIpPlaceholder')}
                    value={organizationSettings?.localSyncServerIp || localStorage.getItem('local_sync_server_ip') || ''}
                    onChange={(e) => {
                      const val = e.target.value
                      localStorage.setItem('local_sync_server_ip', val)
                      setOrganizationSettings({
                        ...(organizationSettings || {}),
                        localSyncServerIp: val
                      })
                    }}
                    className="px-1.5 py-0.5 bg-white border border-amber-300 rounded text-slate-900 w-32 font-normal text-xs"
                  />
                </div>
              )}

              <button
                type="button"
                onClick={() => setShowManualItemModal(true)}
                className="flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] text-white rounded-xl font-semibold text-xs shadow-xs transition-opacity hover:opacity-90 active:scale-95"
                style={{ backgroundColor: 'var(--primary)' }}
                title={t('pos.manualItemTitle')}
              >
                <PlusCircle size={15} />
                <span className="hidden sm:inline">{t('pos.manualItem')}</span>
              </button>

              <button
                type="button"
                onClick={() => setShowManualAdjustModal(true)}
                className="p-2 min-h-[36px] min-w-[36px] flex items-center justify-center bg-white hover:bg-[var(--surface-muted)] border rounded-xl transition-colors active:scale-95"
                style={{ borderColor: 'var(--border-light)', color: 'var(--text-secondary)' }}
                title={t('pos.adjustTicketTitle')}
                aria-label={t('pos.adjustTicketTitle')}
              >
                <SlidersHorizontal size={16} />
              </button>

              <button
                type="button"
                onClick={handleLockTerminal}
                className="p-2 min-h-[36px] min-w-[36px] flex items-center justify-center bg-white hover:bg-[var(--surface-muted)] border rounded-xl transition-colors active:scale-95"
                style={{ borderColor: 'var(--border-light)', color: 'var(--text-secondary)' }}
                title={t('pos.lockTerminalTitle')}
                aria-label={t('pos.lockTerminalTitle')}
              >
                <Lock size={16} />
              </button>

              <button
                type="button"
                onClick={() => setShowPendingOrdersModal(true)}
                className="flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] bg-amber-50 hover:bg-amber-100 text-amber-900 rounded-xl font-semibold text-xs transition-colors active:scale-95 border border-amber-200/90"
                title={t('pos.pendingOrdersTitle')}
              >
                <ShoppingBag size={15} className="text-amber-700" />
                <span className="text-xs hidden sm:inline">{t('pos.pendingOrders')}</span>
                <span className="bg-amber-600 text-white font-bold tabular-nums text-[11px] px-1.5 py-0.5 rounded-full leading-none">
                  {activeOrdersList.length}
                </span>
              </button>
            </div>
          </div>

          {/* Fila 2: Barra de Búsqueda Principal 100% Full-Width */}
          <div className="relative w-full">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 sm:h-5 sm:w-5" style={{ color: 'var(--primary)' }} />
            <input
              type="text"
              className="w-full pl-11 pr-11 py-2.5 sm:py-3 border rounded-2xl bg-white text-sm sm:text-[15px] font-semibold transition-all outline-none"
              style={{
                borderColor: 'var(--border-light)',
                color: 'var(--text-main)',
                boxShadow: 'var(--shadow-card)'
              }}
              placeholder={t('pos.searchPlaceholder')}
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              onKeyDown={handleSearchKeyDown}
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 p-1 rounded-full hover:bg-[var(--surface-muted)] transition-colors"
                style={{ color: 'var(--text-secondary)' }}
                title={t('pos.clearSearch')}
                aria-label={t('pos.clearSearch')}
              >
                <X size={17} />
              </button>
            )}
          </div>
        </div>

        {showHardwareConfig && (
          <div className="bg-white p-4 rounded-xl shadow-sm border border-gray-200 flex flex-wrap gap-6 items-center animate-scaleIn text-xs font-bold text-slate-700 shrink-0">
            <div className="flex items-center gap-2">
              <span>🎟️ Ancho Ticket (SUM187443):</span>
              <input
                type="number"
                value={organizationSettings?.ticketPrinterWidth || 80}
                onChange={async (e) => {
                  const val = parseInt(e.target.value) || 80
                  const updatedSettings = { ...(organizationSettings || {}), ticketPrinterWidth: val }

                  setOrganizationSettings(updatedSettings)
                  if (currentUser?.organizationId && currentUser?.role === 'admin') {
                    // usando supabase importado estáticamente
                    await supabase.from('organizations').update({ settings: updatedSettings }).eq('id', currentUser.organizationId)
                    useAppStore.setState({ currentUser: { ...currentUser, organizationSettings: updatedSettings } })
                  }
                }}
                className="w-16 px-2 py-1 bg-slate-50 border border-slate-200 rounded text-center outline-none text-slate-900 font-bold"
                min="10"
              />
              <span>mm</span>
            </div>

            <div className="flex items-center gap-2">
              <span>🏷️ Ancho Etiqueta (NIMBOT B1):</span>
              <input
                type="number"
                value={organizationSettings?.labelPrinterWidth || 50}
                onChange={async (e) => {
                  const val = parseInt(e.target.value) || 50
                  const updatedSettings = { ...(organizationSettings || {}), labelPrinterWidth: val }
                  setOrganizationSettings(updatedSettings)
                  if (currentUser?.organizationId && currentUser?.role === 'admin') {
                    // usando supabase importado estáticamente
                    await supabase.from('organizations').update({ settings: updatedSettings }).eq('id', currentUser.organizationId)
                    useAppStore.setState({ currentUser: { ...currentUser, organizationSettings: updatedSettings } })
                  }
                }}
                className="w-16 px-2 py-1 bg-slate-50 border border-slate-200 rounded text-center outline-none text-slate-900 font-bold"
                min="10"
              />
              <span>mm</span>
            </div>

            <div className="flex items-center gap-2">
              <span>📶 Servidor Sincronización Local:</span>
              <input
                type="text"
                placeholder="http://192.168.1.100:3001"
                value={organizationSettings?.localSyncServerIp || localStorage.getItem('local_sync_server_ip') || ''}
                onChange={async (e) => {
                  const val = e.target.value
                  localStorage.setItem('local_sync_server_ip', val)
                  const updatedSettings = { ...(organizationSettings || {}), localSyncServerIp: val }
                  setOrganizationSettings(updatedSettings)
                  if (currentUser?.organizationId && currentUser?.role === 'admin') {
                    // usando supabase importado estáticamente
                    await supabase.from('organizations').update({ settings: updatedSettings }).eq('id', currentUser.organizationId)
                    useAppStore.setState({ currentUser: { ...currentUser, organizationSettings: updatedSettings } })
                  }
                }}
                className="w-48 px-2 py-1 bg-slate-50 border border-slate-200 rounded outline-none text-slate-900 font-normal"
              />
            </div>
          </div>
        )}

        {/* Main Workspace: Combined Grid and Cart */}
        <div className="flex-1 flex flex-col lg:flex-row gap-3.5 min-h-0">
          {/* Catalog Panel (Left - Maximized) */}
          <div className="flex-[7.5] flex flex-col min-h-0 rb-surface rounded-2xl overflow-hidden">
            <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
              <ProductGrid
                products={filteredProducts}
                onAdd={handleAddProduct}
                disableAdd={isReadOnly || !!activeShift?.end_time}
                isPackageMode={usesPackByDefault && priceMode === 'paquete'}
                showPackageOption={usesPackByDefault}
                onTogglePackageMode={usesPackByDefault ? (isPack) => setPriceMode(isPack ? 'paquete' : 'pieza') : undefined}
              />

            </div>
          </div>

          {/* Cart Panel (Right - Pinned on Desktop, Hidden on Mobile/Tablet) */}
          <div
            className="hidden lg:flex flex-[2.5] flex-col min-h-0 rounded-2xl border overflow-hidden"
            style={{
              backgroundColor: 'var(--bg-canvas)',
              borderColor: 'var(--border-light)',
              boxShadow: 'var(--shadow-card)'
            }}
          >
            <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar p-1">
              <OrderPanel
                tableNumber={tableNumber}
                items={items}
                activeOrders={[]} // Hide restaurant statuses in Retail Pivot
                onIncrement={(id) => incrementDraftItem(tableNumber, id)}
                onDecrement={(id) => decrementDraftItem(tableNumber, id)}
                onUpdateQuantity={(id, qty) => updateDraftItemQuantity(tableNumber, id, qty)}
                onRemove={(id) => removeDraftItem(tableNumber, id)}
                onClear={() => clearDraftForTicket(tableNumber)}
                onEditNote={(item) => setEditingItem(item)}
                onUpdatePrice={(id, price) => handleUpdatePrice(id, price)}
              />
            </div>

            {/* Checkout Region - Compact Desktop */}
            <div
              className="p-3 bg-white border-t space-y-2.5 shrink-0"
              style={{
                borderTopColor: 'var(--border-light)',
                boxShadow: '0 -4px 12px rgba(15, 23, 42, 0.04)'
              }}
            >
              {/* CRM Client Association */}
              <div className="animate-fadeIn">
                {selectedClient ? (
                  <div className="w-full flex items-center justify-between px-3 py-2 bg-emerald-50 border border-emerald-200 rounded-xl shadow-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <div className="w-6 h-6 bg-emerald-500 text-slate-950 font-black rounded-md flex items-center justify-center text-[11px] shrink-0">
                        {selectedClient.name[0].toUpperCase()}
                      </div>
                      <div className="text-left min-w-0">
                        <p className="text-[11px] font-black text-emerald-700 uppercase tracking-widest leading-none mb-0.5">{t('pos.crmClient')}</p>
                        <p className="text-xs font-black text-slate-800 leading-none truncate">{selectedClient.name}</p>
                      </div>
                    </div>
                    <button
                      onClick={() => setSelectedClient(null)}
                      className="p-1 hover:bg-red-50 text-slate-600 hover:text-red-500 rounded-lg transition-colors shrink-0"
                      title={t('pos.removeClient')}
                    >
                      <X size={14} />
                    </button>
                  </div>
                ) : (
                  <button
                    onClick={() => {
                      setClientSearchTerm('')
                      setShowClientSelector(true)
                    }}
                    className="w-full flex items-center justify-between px-3 py-2 bg-slate-50 border border-slate-200 hover:bg-slate-100 rounded-xl transition-all group"
                  >
                    <div className="flex items-center gap-2 text-slate-600">
                      <User size={14} className="text-slate-600 group-hover:text-slate-600 transition-colors" />
                      <span className="text-[11px] font-black uppercase tracking-wider">{t('pos.associateClient')}</span>
                    </div>
                    <Plus size={13} className="text-slate-600" />
                  </button>
                )}
              </div>

              {/* Total Display */}
              <div
                className="flex justify-between items-center px-3.5 py-2.5 rounded-xl border"
                style={{
                  backgroundColor: 'var(--bg-canvas)',
                  borderColor: 'var(--border-light)'
                }}
              >
                <span className="font-bold text-xs uppercase tracking-wider" style={{ color: 'var(--text-secondary)' }}>{t('pos.total')}</span>
                <span className="font-extrabold text-2xl tabular-nums tracking-tight" style={{ color: 'var(--text-main)' }}>
                  ${currentTotal.toFixed(2)}
                </span>
              </div>

              {/* Botón Ajustar Precios del Ticket (habilitado para Los Chunches y administradores) */}
              {(hasPriceAdjustmentFeature || currentUser?.role === 'admin') && items.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowManualAdjustModal(true)}
                  className="w-full py-2 px-3 bg-amber-50 hover:bg-amber-100/90 text-amber-900 border border-amber-200/90 rounded-xl font-black text-xs uppercase tracking-wide flex items-center justify-center gap-1.5 transition-all shadow-2xs active:scale-[0.98]"
                  title="Ajustar precio de los productos antes de cobrar el ticket"
                >
                  <SlidersHorizontal size={14} className="text-amber-700" />
                  <span>{t('pos.adjustPricesButton')}</span>
                </button>
              )}

              {/* Action Buttons: 1-Click Fluido sin ventanas emergentes */}
              <div className="flex flex-col gap-2">
                {/* Botón Principal: Cobro Directo en Efectivo */}
                <button
                  type="button"
                  onClick={handleDirectCashCheckout}
                  disabled={currentTotal === 0}
                  className="w-full py-3 bg-emerald-600 hover:bg-emerald-500 active:scale-[0.98] text-white font-black rounded-xl flex items-center justify-center gap-2 shadow-lg shadow-emerald-900/20 transition-all disabled:opacity-40 uppercase text-xs tracking-wider cursor-pointer"
                >
                  <DollarSign size={18} strokeWidth={2.5} />
                  <span>{t('pos.payCash')} (${currentTotal.toFixed(2)})</span>
                </button>

                {/* Botones Secundarios: Tarjeta TPV (solo con feature flag), Transferencia y Apartado */}
                <div className={`grid ${hasCardTerminal ? 'grid-cols-3' : 'grid-cols-2'} gap-2`}>
                  {hasCardTerminal && (
                    <button
                      type="button"
                      onClick={handleOpenCardModal}
                      disabled={currentTotal === 0}
                      className="py-2.5 bg-blue-600 hover:bg-blue-500 active:scale-[0.98] text-white font-black rounded-xl flex items-center justify-center gap-1 shadow-md shadow-blue-900/20 transition-all disabled:opacity-40 uppercase text-[11px] tracking-wide cursor-pointer"
                    >
                      <CreditCard size={15} />
                      <span>{t('pos.payCard')}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleOpenTransferModal}
                    disabled={currentTotal === 0}
                    className="py-2.5 bg-indigo-600 hover:bg-indigo-500 active:scale-[0.98] text-white font-black rounded-xl flex items-center justify-center gap-1 shadow-md shadow-indigo-900/20 transition-all disabled:opacity-40 uppercase text-[11px] tracking-wide cursor-pointer"
                  >
                    <ArrowLeftRight size={15} />
                    <span>{hasCardTerminal ? t('pos.payTransferShort') : t('pos.payTransfer')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleCreatePendingOrder}
                    disabled={currentTotal === 0}
                    className="py-2.5 bg-amber-400 hover:bg-amber-500 active:scale-[0.98] text-slate-950 font-black rounded-xl flex items-center justify-center gap-1 border border-amber-300 shadow-xs transition-all disabled:opacity-40 uppercase text-[11px] tracking-wide cursor-pointer"
                    title={hasKds ? 'Enviar pedido a Cocina (KDS)' : 'Guardar como apartado pendiente'}
                  >
                    <ShoppingBag size={15} />
                    <span>{hasKds ? t('pos.order') : t('pos.layaway')}</span>
                  </button>
                </div>

                {/* Fila Auxiliar: Pre-cuenta (o acceso directo a Cocina en F&B) y Reimpresión rápida */}
                <div className="grid grid-cols-2 gap-2">
                  {hasKds ? (
                    <button
                      type="button"
                      onClick={() => navigate('/kitchen')}
                      className="py-2 bg-[#4A2511] hover:bg-[#361A0B] text-amber-200 font-black rounded-xl flex items-center justify-center gap-1.5 border border-[#C87D1E]/40 text-xs transition-all cursor-pointer"
                      title="Abrir Monitor de Cocina (KDS)"
                    >
                      <span>🍳 Ver Cocina</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handlePrintAccount(tableNumber)}
                      disabled={currentTotal === 0}
                      className="py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold rounded-xl flex items-center justify-center gap-1.5 border border-slate-300 text-xs transition-all disabled:opacity-40 cursor-pointer"
                    >
                      <Printer size={15} />
                      <span>Pre-cuenta</span>
                    </button>
                  )}
                  {lastSaleTicket ? (
                    <button
                      type="button"
                      onClick={() => printService.printReceipt(lastSaleTicket.html, { title: `Ticket_${lastSaleTicket.folio}`, width: selectedTicketWidth })}
                      className="py-2 bg-slate-800 hover:bg-slate-700 text-amber-400 font-bold rounded-xl flex items-center justify-center gap-1.5 text-xs transition-all cursor-pointer shadow-xs"
                      title={`Reimprimir ticket #${lastSaleTicket.folio}`}
                    >
                      <RotateCcw size={14} />
                      <span>Reimprimir #{lastSaleTicket.folio}</span>
                    </button>
                  ) : (
                    <div />
                  )}
                </div>
                {canEditPrintedTickets && (
                  <button
                    type="button"
                    onClick={handleOpenEditLastTicket}
                    disabled={loadingLastTicket}
                    className="w-full mt-1.5 py-2 bg-amber-50 hover:bg-amber-100 text-amber-900 font-black rounded-xl flex items-center justify-center gap-1.5 border border-amber-300 text-xs transition-all disabled:opacity-50 cursor-pointer"
                    title="Corregir o anular el último ticket impreso sin duplicar ventas ni afectar el inventario (Solo Admin y Gerencia)"
                  >
                    {loadingLastTicket ? <Loader2 size={14} className="animate-spin" /> : <Pencil size={13} />}
                    <span>
                      {lastCompletedSaleRecord
                        ? `Corregir último ticket (#${lastCompletedSaleRecord.id.slice(0, 8).toUpperCase()})`
                        : 'Corregir último ticket'}
                    </span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* 📱 Mobile & Tablet Floating Ticket Bar (< lg screens) */}
        <div className="lg:hidden fixed bottom-[calc(0.75rem+env(safe-area-inset-bottom,0px))] left-3 right-3 z-50 bg-slate-900 text-white rounded-2xl shadow-2xl p-3 border border-slate-800 flex items-center justify-between animate-fadeIn">
          <div className="flex items-center gap-3">
            <div className="relative">
              <div className="w-10 h-10 bg-indigo-600 rounded-xl flex items-center justify-center text-white font-bold">
                <ShoppingBag size={20} />
              </div>
              {items.length > 0 && (
                <span className="absolute -top-1.5 -right-1.5 bg-amber-400 text-slate-950 font-black text-[11px] w-5 h-5 rounded-full flex items-center justify-center shadow-sm">
                  {items.reduce((acc, i) => acc + i.quantity, 0)}
                </span>
              )}
            </div>
            <div>
              <p className="text-[11px] font-black text-amber-400 uppercase tracking-widest leading-none">Ticket #{tableNumber}</p>
              <p className="text-base font-black text-white leading-tight">
                ${currentTotal.toFixed(2)} <span className="text-xs text-slate-300 font-medium">({items.length} items)</span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setShowMobileCartDrawer(true)}
              className="px-3 py-2.5 bg-slate-800 hover:bg-slate-700 text-white font-bold text-xs uppercase rounded-xl transition-all flex items-center gap-1"
            >
              <span>Ver Ticket</span>
              <ChevronUp size={15} />
            </button>
            <button
              onClick={handleDirectCashCheckout}
              disabled={currentTotal === 0}
              className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-500 active:scale-95 text-white font-black text-xs uppercase rounded-xl shadow-lg shadow-emerald-900/40 transition-all flex items-center gap-1.5 disabled:opacity-40"
            >
              <DollarSign size={16} strokeWidth={2.5} />
              <span>Cobrar</span>
            </button>
          </div>
        </div>

        {/* 📱 Mobile & Tablet Slide-Up Ticket Drawer Sheet (< lg screens) */}
        {showMobileCartDrawer && (
          <div className="fixed inset-0 z-[9999] lg:hidden bg-slate-900/60 backdrop-blur-sm flex flex-col justify-end p-0 sm:p-4">
            <div className="bg-slate-50 rounded-t-3xl sm:rounded-3xl shadow-2xl w-full max-h-[92dvh] flex flex-col overflow-hidden animate-slideUp border border-slate-200">
              {/* Header Drawer */}
              <div className="bg-slate-900 text-white p-4 flex justify-between items-center shrink-0">
                <div className="flex items-center gap-2">
                  <ShoppingBag size={20} className="text-amber-400" />
                  <h3 className="font-black text-base uppercase">Detalle de Ticket #{tableNumber}</h3>
                </div>
                <button
                  onClick={() => setShowMobileCartDrawer(false)}
                  className="p-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white rounded-xl transition-all flex items-center gap-1 text-xs font-bold"
                >
                  <span>Ocultar</span>
                  <ChevronDown size={16} />
                </button>
              </div>

              {/* Order Panel Body */}
              <div className="flex-1 overflow-y-auto p-3 custom-scrollbar">
                <OrderPanel
                  tableNumber={tableNumber}
                  items={items}
                  activeOrders={[]}
                  onIncrement={(id) => incrementDraftItem(tableNumber, id)}
                  onDecrement={(id) => decrementDraftItem(tableNumber, id)}
                onUpdateQuantity={(id, qty) => updateDraftItemQuantity(tableNumber, id, qty)}
                  onRemove={(id) => removeDraftItem(tableNumber, id)}
                  onClear={() => clearDraftForTicket(tableNumber)}
                  onEditNote={(item) => setEditingItem(item)}
                  onUpdatePrice={(id, price) => handleUpdatePrice(id, price)}
                />
              </div>

              {/* Checkout Region in Drawer */}
              <div className="p-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] bg-white border-t border-slate-200 space-y-3 shrink-0">
                {/* CRM Client */}
                <div>
                  {selectedClient ? (
                    <div className="w-full flex items-center justify-between px-3 py-2 bg-emerald-50 border border-emerald-200 rounded-xl">
                      <span className="text-xs font-black text-slate-800 truncate">👤 {selectedClient.name}</span>
                      <button onClick={() => setSelectedClient(null)} className="text-slate-600 hover:text-red-500">
                        <X size={14} />
                      </button>
                    </div>
                  ) : (
                    <button
                      onClick={() => {
                        setShowMobileCartDrawer(false)
                        setShowClientSelector(true)
                      }}
                      className="w-full py-2 bg-slate-50 border border-slate-200 text-slate-600 rounded-xl text-xs font-black uppercase"
                    >
                      + Asociar Cliente CRM
                    </button>
                  )}
                </div>

                {/* Total */}
                <div className="flex justify-between items-center bg-slate-50 px-4 py-2.5 rounded-xl">
                  <span className="font-black text-slate-500 text-xs uppercase">TOTAL A COBRAR</span>
                  <span className="font-black text-2xl text-slate-900">${currentTotal.toFixed(2)}</span>
                </div>

                {/* Botón Ajustar Precios del Ticket */}
                {(hasPriceAdjustmentFeature || currentUser?.role === 'admin') && items.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowMobileCartDrawer(false)
                      setShowManualAdjustModal(true)
                    }}
                    className="w-full py-2.5 px-3 bg-amber-50 hover:bg-amber-100/90 text-amber-900 border border-amber-200/90 rounded-xl font-black text-xs uppercase tracking-wide flex items-center justify-center gap-1.5 transition-all shadow-2xs active:scale-[0.98]"
                    title="Ajustar precio de los productos antes de cobrar el ticket"
                  >
                    <SlidersHorizontal size={14} className="text-amber-700" />
                    <span>Ajustar Precios del Ticket</span>
                  </button>
                )}

                {/* Actions: 1-Click Fluido sin ventanas emergentes */}
                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={() => {
                      setShowMobileCartDrawer(false)
                      handleDirectCashCheckout()
                    }}
                    disabled={currentTotal === 0}
                    className="w-full py-3.5 bg-emerald-600 hover:bg-emerald-500 active:scale-[0.98] text-white font-black rounded-xl text-xs uppercase tracking-wider flex items-center justify-center gap-2 shadow-lg shadow-emerald-900/30 disabled:opacity-40"
                  >
                    <DollarSign size={18} strokeWidth={2.5} />
                    <span>Cobrar Efectivo (${currentTotal.toFixed(2)})</span>
                  </button>

                  <div className={`grid ${hasCardTerminal ? 'grid-cols-3' : 'grid-cols-2'} gap-2`}>
                    {hasCardTerminal && (
                      <button
                        type="button"
                        onClick={() => {
                          setShowMobileCartDrawer(false)
                          handleOpenCardModal()
                        }}
                        disabled={currentTotal === 0}
                        className="py-3 bg-blue-600 hover:bg-blue-500 text-white font-black rounded-xl text-xs uppercase flex items-center justify-center gap-1 shadow-md disabled:opacity-40"
                      >
                        <CreditCard size={15} />
                        <span>Tarjeta</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        setShowMobileCartDrawer(false)
                        handleOpenTransferModal()
                      }}
                      disabled={currentTotal === 0}
                      className="py-3 bg-indigo-600 hover:bg-indigo-500 text-white font-black rounded-xl text-xs uppercase flex items-center justify-center gap-1 shadow-md disabled:opacity-40"
                    >
                      <ArrowLeftRight size={15} />
                      <span>{hasCardTerminal ? 'Transf' : 'Transferencia'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setShowMobileCartDrawer(false)
                        handleCreatePendingOrder()
                      }}
                      disabled={currentTotal === 0}
                      className="py-3 bg-amber-400 hover:bg-amber-500 text-slate-950 font-black rounded-xl text-xs uppercase flex items-center justify-center gap-1 shadow-xs disabled:opacity-40"
                    >
                      <ShoppingBag size={15} />
                      <span>{hasKds ? 'Pedido' : 'Apartado'}</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    {hasKds ? (
                      <button
                        type="button"
                        onClick={() => {
                          setShowMobileCartDrawer(false)
                          navigate('/kitchen')
                        }}
                        className="py-2.5 bg-[#4A2511] hover:bg-[#361A0B] text-amber-200 font-black rounded-xl text-xs flex items-center justify-center gap-1.5 border border-[#C87D1E]/40"
                      >
                        <span>🍳 Ver Cocina</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setShowMobileCartDrawer(false)
                          handlePrintAccount(tableNumber)
                        }}
                        disabled={currentTotal === 0}
                        className="py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-900 font-bold rounded-xl text-xs flex items-center justify-center gap-1.5 border border-slate-300 disabled:opacity-40"
                      >
                        <Printer size={16} />
                        <span>Pre-cuenta</span>
                      </button>
                    )}

                    {lastSaleTicket ? (
                      <button
                        type="button"
                        onClick={() => printService.printReceipt(lastSaleTicket.html, { title: `Ticket_${lastSaleTicket.folio}`, width: selectedTicketWidth })}
                        className="py-2.5 bg-slate-800 hover:bg-slate-700 text-amber-400 font-bold rounded-xl text-xs flex items-center justify-center gap-1.5"
                      >
                        <RotateCcw size={15} />
                        <span>Reimprimir #{lastSaleTicket.folio}</span>
                      </button>
                    ) : (
                      <div />
                    )}
                  </div>
                  {canEditPrintedTickets && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowMobileCartDrawer(false)
                        handleOpenEditLastTicket()
                      }}
                      disabled={loadingLastTicket}
                      className="w-full mt-2 py-2.5 bg-amber-50 hover:bg-amber-100 text-amber-900 font-black rounded-xl text-xs flex items-center justify-center gap-1.5 border border-amber-300 disabled:opacity-50"
                    >
                      {loadingLastTicket ? <Loader2 size={14} className="animate-spin" /> : <Pencil size={14} />}
                      <span>Corregir último ticket</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Modals */}
        {receiptModal?.isOpen && (
          <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl shadow-2xl max-w-sm w-full p-6 flex flex-col gap-4">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-black text-slate-900">✅ Venta Completada</h2>
                <span className="text-2xl font-black text-emerald-700">${receiptModal.total.toFixed(2)}</span>
              </div>

              <div className="flex items-center justify-between bg-slate-100 p-2 rounded-xl text-xs font-bold">
                <span className="text-slate-600">Formato Papel:</span>
                <div className="flex gap-1">
                  <button
                    type="button"
                    onClick={() => handleSelectTicketWidth(58)}
                    className={`px-3 py-1 rounded-lg text-xs font-black transition-all ${selectedTicketWidth < 70 ? 'bg-slate-900 text-white shadow-xs' : 'bg-white text-slate-700 hover:bg-slate-200'}`}
                  >
                    58mm (Estándar)
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSelectTicketWidth(80)}
                    className={`px-3 py-1 rounded-lg text-xs font-black transition-all ${selectedTicketWidth >= 70 ? 'bg-slate-900 text-white shadow-xs' : 'bg-white text-slate-700 hover:bg-slate-200'}`}
                  >
                    80mm (Grande)
                  </button>
                </div>
              </div>

              <div
                className="bg-slate-50 rounded-xl p-3 max-h-64 overflow-y-auto text-xs font-mono border border-slate-200"
                dangerouslySetInnerHTML={{ __html: sanitizeHTML(receiptModal.html) }}
              />

              <div className="flex gap-3">
                <button
                  onClick={() => {
                    printService.printReceipt(receiptModal.html, { title: 'Ticket', width: selectedTicketWidth })
                  }}
                  className="flex-1 py-3 bg-slate-900 text-white font-black rounded-xl hover:bg-slate-700 transition-all flex items-center justify-center gap-2 shadow-lg hover:scale-102"
                >
                  <Printer size={18} />
                  Imprimir
                </button>
                <button
                  onClick={() => setShowShareModal(true)}
                  className="flex-1 py-3 bg-green-500 text-white font-black rounded-xl hover:bg-green-600 transition-all flex items-center justify-center gap-2"
                >
                  <Share2 size={18} />
                  Compartir
                </button>
              </div>
              <button
                onClick={() => setReceiptModal(null)}
                className="w-full py-2.5 text-slate-600 font-medium hover:bg-slate-100 rounded-xl transition-all"
              >
                Cerrar
              </button>
            </div>
          </div>
        )}

        {receiptModal?.isOpen && showShareModal && (
          <TicketShareModal
            isOpen={showShareModal}
            onClose={() => setShowShareModal(false)}
            ticketHtml={receiptModal.html}
            ticketData={{
              orderId: receiptModal.orderId,
              items: receiptModal.items.map((item: any) => {
                const prod = products.find(p => p.id === item.productId)
                return {
                  name: item.productName || item.name || 'Producto',
                  quantity: item.quantity,
                  price: item.unitPrice || item.price,
                  sku: item.sku || prod?.sku || prod?.barcode || ''
                }
              }),
              subtotal: receiptModal.total / 1.16,
              tax: receiptModal.total - (receiptModal.total / 1.16),
              total: receiptModal.total,
              paymentMethod: receiptModal.paymentMethod,
              ticketNumber: tableNumber,  // Legacy: tableNumber → ticketNumber
              businessName: currentBusinessTitle,
              cashier: currentUser?.username,
              clientName: receiptModal.clientName || selectedClient?.name,
              clientPhone: receiptModal.clientPhone || selectedClient?.phone
            }}
          />
        )}

        {paymentPanel.isOpen && (
          <PaymentPanel
            orderId={paymentPanel.orderId || ''}
            orderIds={paymentPanel.orderIds}
            orderTotal={paymentPanel.orderTotal}
            tableNumber={tableNumber}
            initialMethod={paymentPanel.initialMethod}
            hasCardTerminal={hasCardTerminal}
            onPaymentComplete={handlePaymentComplete}
            onCancel={() => setPaymentPanel({ isOpen: false, orderId: null, orderTotal: 0, orderIds: [] })}
          />
        )}

        {editingItem && (
          <OrderNoteModal
            isOpen={!!editingItem}
            onClose={() => setEditingItem(null)}
            onSave={(note) => { handleUpdateItemNote(editingItem.id, note); setEditingItem(null); }}
            initialNote={editingItem.notes || ''}
            itemName={editingItem.productName}
          />
        )}

        {showManualItemModal && (
          <ManualItemModal
            isOpen={showManualItemModal}
            onClose={() => setShowManualItemModal(false)}
            onAdd={handleAddManualItem}
          />
        )}

        {showManualAdjustModal && (
          <ManualAdjustModal
            isOpen={showManualAdjustModal}
            onClose={() => setShowManualAdjustModal(false)}
            items={items}
            tableNumber={tableNumber}
            currentUser={currentUser}
          />
        )}

        {stockWarning.isOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-sm p-4 animate-fadeIn">
            <div className="bg-white rounded-3xl shadow-2xl max-w-md w-full overflow-hidden border border-red-100">
              <div className="bg-red-50 p-6 border-b border-red-100 flex items-center gap-4">
                <div className="p-3 bg-red-100 text-red-600 rounded-full shrink-0">
                  <AlertTriangle size={24} />
                </div>
                <div>
                  <h3 className="text-xl font-black text-red-900 leading-none mb-1">Stock Insuficiente</h3>
                  <p className="text-red-700/80 text-sm font-medium">Algunos productos exceden las existencias.</p>
                </div>
              </div>

              <div className="p-6">
                <p className="text-slate-600 font-medium mb-4 text-sm">Los siguientes productos quedarán con inventario negativo si procedes:</p>
                <div className="bg-slate-50 rounded-xl border border-slate-200 overflow-hidden mb-6">
                  <div className="max-h-48 overflow-y-auto custom-scrollbar">
                    {stockWarning.items.map((item, idx) => (
                      <div key={idx} className="p-3 border-b border-slate-100 last:border-0 flex justify-between items-center text-sm">
                        <span className="font-bold text-slate-800 line-clamp-1">{item.name}</span>
                        <div className="text-right shrink-0 ml-4">
                          <div className="text-red-600 font-black">-{item.deficit}</div>
                          <div className="text-[11px] text-slate-600">Stock actual: {item.current}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="flex gap-3">
                  <button
                    onClick={() => setStockWarning({ isOpen: false, items: [] })}
                    className="flex-1 py-3 bg-white border border-slate-200 text-slate-700 font-bold rounded-xl hover:bg-slate-50 transition-colors"
                  >
                    Cancelar
                  </button>
                  <button
                    onClick={() => {
                      // 📝 Audit Log: Forced Sale
                      supabaseService.createAuditLog({
                        userId: currentUser?.id || 'system',
                        action: 'SALE_FORCE_STOCK',
                        entityType: 'retail_sale',
                        entityId: 'pre-check',
                        oldValue: { warnings: stockWarning.items },
                        details: 'User forced sale with insufficient stock'
                      }).catch(console.error)

                      setStockWarning({ isOpen: false, items: [] })
                      confirmCheckout() // Proceder
                    }}
                    className="flex-1 py-3 bg-red-600 text-white font-bold rounded-xl hover:bg-red-700 transition-colors shadow-lg shadow-red-200"
                  >
                    Forzar Venta
                  </button>
                </div>
            </div>
          </div>
        </div>
      )}
        {/* Client Selector Modal */}
        {showClientSelector && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-fadeIn">
            <div className="bg-white rounded-3xl shadow-2xl w-full max-w-md overflow-hidden animate-scaleIn border border-slate-200 flex flex-col max-h-[85vh]">
              <div className="bg-slate-900 p-5 text-white flex justify-between items-center shrink-0">
                <div>
                  <h2 className="text-lg font-black uppercase tracking-tighter">Asociar Cliente CRM</h2>
                  <p className="text-[11px] text-slate-300 font-bold uppercase tracking-widest">Reisbloc Loyalty & CRM</p>
                </div>
                <button
                  onClick={() => setShowClientSelector(false)}
                  className="p-2 hover:bg-white/20 rounded-xl transition-colors"
                >
                  <X size={20} />
                </button>
              </div>

              <div className="p-6 flex flex-col gap-4 overflow-hidden flex-1">
                {/* Search Bar */}
                <div className="relative shrink-0">
                  <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-600" size={16} />
                  <input
                    type="text"
                    placeholder="Buscar por Nombre o Teléfono..."
                    value={clientSearchTerm}
                    onChange={(e) => setClientSearchTerm(e.target.value)}
                    className="w-full pl-11 pr-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-slate-900 outline-none font-bold text-sm"
                  />
                </div>

                {/* Clients List */}
                <div className="flex-1 overflow-y-auto custom-scrollbar space-y-2 pr-1">
                  {clients.filter(c =>
                    c.name.toLowerCase().includes(clientSearchTerm.toLowerCase()) ||
                    c.phone?.includes(clientSearchTerm)
                  ).length === 0 ? (
                    <div className="text-center py-12 flex flex-col items-center">
                      <Users className="text-slate-200 mb-2" size={40} />
                      <p className="text-xs text-slate-600 font-bold">No se encontraron clientes</p>
                    </div>
                  ) : (
                    clients
                      .filter(c =>
                        c.name.toLowerCase().includes(clientSearchTerm.toLowerCase()) ||
                        c.phone?.includes(clientSearchTerm)
                      )
                      .map(client => {
                        const clientDebt = activeOrdersList
                          .filter(o => (o.notes || '').toLowerCase().includes(client.name.toLowerCase()) && ((o.pendingBalance || 0) > 0 || !o.isPaid))
                          .reduce((sum, o) => sum + (o.pendingBalance ?? o.total ?? 0), 0)

                        return (
                          <button
                            key={client.id}
                            onClick={() => {
                              setSelectedClient(client)
                              setShowClientSelector(false)
                              setClientSearchTerm('')
                              if (clientDebt > 0) {
                                alert(`⚠️ ALERTA CRM DE ADEUDO PENDIENTE:\nEl cliente ${client.name} tiene un saldo restante por pagar de $${clientDebt.toFixed(2)}.`)
                              }
                            }}
                            className="w-full text-left p-3.5 bg-slate-50 hover:bg-slate-100/80 rounded-xl border border-slate-200/50 transition-all flex items-center justify-between group active:scale-[0.98]"
                          >
                            <div>
                              <p className="text-sm font-black text-slate-800">{client.name}</p>
                              {client.phone && <p className="text-[11px] text-slate-600 font-bold">{maskPhone(client.phone)}</p>}
                            </div>

                            <div className="text-right shrink-0">
                              {clientDebt > 0 ? (
                                <span className="text-[11px] bg-red-100 text-red-700 border border-red-300 px-2.5 py-1 rounded-md font-black uppercase tracking-wider block">
                                  🔴 Adeudo: ${clientDebt.toFixed(2)}
                                </span>
                              ) : (
                                <span className="text-[11px] bg-slate-200/60 group-hover:bg-slate-900 group-hover:text-white px-2.5 py-1 rounded-md font-black uppercase tracking-wider transition-all">
                                  Seleccionar
                                </span>
                              )}
                            </div>
                          </button>
                        )
                      })
                  )}
                </div>

                {/* Quick Register Trigger */}
                <div className="space-y-2 shrink-0 pt-2 border-t border-slate-100">
                  <button
                    onClick={() => {
                      setShowClientSelector(false)
                      setShowNewClientModal(true)
                    }}
                    className="w-full py-3.5 bg-slate-900 text-white hover:bg-slate-850 rounded-xl font-black text-xs uppercase tracking-tight flex items-center justify-center gap-2 transition-all active:scale-95 shadow-md"
                  >
                    <Plus size={16} />
                    + Crear Nuevo Cliente en CRM
                  </button>

                  <button
                    onClick={handleBypassCrmClient}
                    className="w-full py-2.5 bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 rounded-xl font-black text-[11px] uppercase tracking-wider flex items-center justify-center gap-1.5 transition-all"
                    title="Registra esta omisión en los Audit Logs de Configuración"
                  >
                    <span>⚠️ Omitir Registro CRM y Continuar Cobro (Bitácora Log)</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Quick New Client Modal */}
        {showNewClientModal && (
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-fadeIn">
            <div className="bg-white rounded-3xl shadow-2xl w-full max-w-md overflow-hidden animate-scaleIn border border-slate-200">
              <div className="bg-slate-900 p-5 text-white flex justify-between items-center">
                <div>
                  <h2 className="text-lg font-black uppercase tracking-tighter">Registrar Cliente</h2>
                  <p className="text-[11px] text-slate-300 font-bold uppercase tracking-widest">Alta rápida desde Caja</p>
                </div>
                <button
                  onClick={() => setShowNewClientModal(false)}
                  className="p-2 hover:bg-white/20 rounded-xl transition-colors"
                >
                  <X size={20} />
                </button>
              </div>

              <form onSubmit={handleCreateQuickClient} className="p-6 space-y-4">
                <div className="space-y-1">
                  <label className="text-[11px] font-black text-slate-600 uppercase tracking-widest">Nombre Completo *</label>
                  <input
                    required
                    type="text"
                    value={newClientName}
                    onChange={(e) => setNewClientName(e.target.value)}
                    placeholder="Ej. Juan Pérez"
                    className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-slate-900 outline-none font-bold text-slate-700 text-sm"
                  />
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-1">
                    <label className="text-[11px] font-black text-slate-600 uppercase tracking-widest">Teléfono móvil (10 dígitos)</label>
                    <input
                      type="tel"
                      value={newClientPhone}
                      onChange={(e) => setNewClientPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                      maxLength={10}
                      placeholder="9981234567"
                      className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-slate-900 outline-none font-bold text-slate-700 text-sm"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-black text-slate-600 uppercase tracking-widest">Correo Electrónico</label>
                    <input
                      type="email"
                      value={newClientEmail}
                      onChange={(e) => setNewClientEmail(e.target.value)}
                      placeholder="juan@gmail.com"
                      className="w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-slate-900 outline-none font-bold text-slate-700 text-sm"
                    />
                  </div>
                </div>

                <div className="flex gap-3 pt-3 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => {
                      setShowNewClientModal(false)
                      setShowClientSelector(true)
                    }}
                    className="flex-1 py-3.5 bg-slate-100 text-slate-600 rounded-xl font-black text-xs hover:bg-slate-200 transition-all uppercase tracking-tight"
                  >
                    Volver
                  </button>
                  <button
                    type="submit"
                    disabled={isSavingClient}
                    className="flex-1 py-3.5 bg-slate-900 text-white rounded-xl font-black text-xs shadow-lg hover:brightness-110 transition-all flex items-center justify-center gap-2 disabled:opacity-50 uppercase tracking-tight"
                  >
                    {isSavingClient ? <Loader2 className="animate-spin" size={16} /> : <Save size={16} />}
                    REGISTRAR
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {showPendingOrdersModal && (
          <PendingOrdersModal
            isOpen={showPendingOrdersModal}
            onClose={() => setShowPendingOrdersModal(false)}
            orders={activeOrdersList}
            products={products}
            onCheckoutOrder={handleCheckoutPendingOrder}
            onRefresh={async () => {
              const active = await supabaseService.getActiveOrders()
              setActiveOrdersList(active || [])
              try {
                const orgId = currentUser?.organizationId || supabaseService.getCurrentOrgId()
                const prods = await supabaseService.getAllRetailProducts(orgId)
                if (prods && prods.length > 0) {
                  setProducts(prods)
                }
              } catch (e) {
                console.warn('Error refreshing products:', e)
              }
            }}
          />
        )}

        {/* 🛡️ MECANISMO A: Modal de bloqueo por concurrencia de terminales */}
        <TerminalLockModal
          isOpen={isTerminalLocked}
          planName={terminalPlanName}
          maxRegisters={terminalMaxRegisters}
          competingTerminal={competingTerminal}
          onClaimControl={handleClaimTerminalControl}
        />

        {/* 🔒 CAPA 1: Bloqueo de terminal POS por PIN por inactividad */}
        <InactivityLockModal
          isOpen={isInactivityLocked}
          currentUser={currentUser}
          onUnlock={handleUnlockTerminal}
          onLogout={async () => {
            handleUnlockTerminal()
            try {
              await supabase.auth.signOut()
            } catch {
              // Ignore signOut network errors
            }
            logout()
            navigate('/login', { replace: true })
          }}
        />

        {editingTicketSale && (
          <TicketEditModal
            sale={editingTicketSale}
            products={products}
            onClose={() => setEditingTicketSale(null)}
            onSaved={async (result) => {
              if (result.action === 'amended' && result.updatedSale) {
                if (currentUser?.id) {
                  auditService.logSaleAmendment(currentUser.id, result.saleId, {
                    previousTotal: editingTicketSale?.total,
                    newTotal: result.newTotal ?? result.updatedSale.total,
                    stockDeltasCount: result.stockDeltas?.length || 0,
                    amendedBy: currentUser.username || currentUser.email,
                  }).catch(() => {})
                }
                setLastCompletedSaleRecord(result.updatedSale)
                if (result.ticketHtml) {
                  const folio = result.saleId.slice(0, 8).toUpperCase()
                  setLastSaleTicket({
                    id: result.saleId,
                    folio,
                    html: result.ticketHtml,
                    total: result.newTotal ?? result.updatedSale.total,
                    paymentMethod: result.updatedSale.paymentMethod || 'cash',
                    clientName: result.updatedSale.clientName
                  })
                }
              } else if (result.action === 'voided') {
                if (currentUser?.id) {
                  auditService.logSaleCancellation(currentUser.id, result.saleId, {
                    previousTotal: editingTicketSale?.total,
                    cancelledBy: currentUser.username || currentUser.email,
                  }).catch(() => {})
                }
                setLastCompletedSaleRecord(null)
                if (lastSaleTicket?.id === result.saleId) {
                  setLastSaleTicket(null)
                }
              }

              // Aplicar delta de inventario en memoria inmediatamente y refrescar catálogo desde servidor
              if (result.stockDeltas && result.stockDeltas.length > 0) {
                const deltaMap = new Map<string, number>()
                result.stockDeltas.forEach(d => {
                  deltaMap.set(d.product_id, (deltaMap.get(d.product_id) || 0) + Number(d.stock_change || 0))
                })
                const adjusted = products.map(p => {
                  const change = deltaMap.get(p.id)
                  if (change && p.hasInventory) {
                    return { ...p, currentStock: Math.max(0, Number(p.currentStock || 0) + change) }
                  }
                  return p
                })
                setProducts(adjusted)
                imageCacheService.saveCachedProducts(adjusted).catch(console.error)
              }

              try {
                const freshProds = await supabaseService.getAllRetailProducts(undefined, { forceRefresh: true })
                if (freshProds && freshProds.length > 0) {
                  setProducts(freshProds)
                  imageCacheService.saveCachedProducts(freshProds).catch(console.error)
                }
              } catch { /* ignore */ }
            }}
          />
        )}

      </div>
    </DashboardLayout>
  )
}

// Modal de Ajuste Manual de Ticket (Para todos los usuarios con Log de Auditoría obligatorio)
function ManualAdjustModal({
  isOpen,
  onClose,
  items,
  tableNumber,
  currentUser
}: {
  isOpen: boolean
  onClose: () => void
  items: OrderItem[]
  tableNumber: number
  currentUser: any
}) {
  const [adjustedItems, setAdjustedItems] = useState<OrderItem[]>([])
  const [reason, setReason] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (isOpen) {
      setAdjustedItems(JSON.parse(JSON.stringify(items)))
      setReason('')
    }
  }, [isOpen, items])

  if (!isOpen) return null

  const handleQtyChange = (id: string, newQty: number) => {
    setAdjustedItems(prev => prev.map(item => item.id === id ? { ...item, quantity: Math.max(1, newQty) } : item))
  }

  const handlePriceChange = (id: string, newPrice: number) => {
    setAdjustedItems(prev => prev.map(item => item.id === id ? { ...item, unitPrice: Math.max(0, newPrice) } : item))
  }

  const totalBefore = items.reduce((acc, i) => acc + (i.unitPrice * i.quantity), 0)
  const totalAfter = adjustedItems.reduce((acc, i) => acc + (i.unitPrice * i.quantity), 0)

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!reason.trim()) {
      alert('Por favor especifica un motivo o nota breve para el registro de auditoría de este ajuste.')
      return
    }

    setSaving(true)
    try {
      // 📝 LOG DE AUDITORÍA OBLIGATORIO PARA TODOS LOS USUARIOS
      await supabaseService.createAuditLog({
        userId: currentUser?.id || 'unknown',
        action: 'POS_MANUAL_TICKET_ADJUSTMENT',
        entityType: 'POS_TICKET',
        entityId: `caja-${tableNumber}`,
        oldValue: { totalBefore, itemsCountBefore: items.length },
        newValue: {
          totalAfter,
          reason,
          adjustedBy: currentUser?.username || currentUser?.email || currentUser?.id,
          role: currentUser?.role,
          itemsAfter: adjustedItems.map(i => ({ name: i.productName, qty: i.quantity, price: i.unitPrice }))
        }
      })

      // Actualizar borrador en el store
      useAppStore.setState(state => ({
        draftOrders: {
          ...state.draftOrders,
          [tableNumber]: adjustedItems
        }
      }))

      alert('✅ Ajuste manual registrado y auditado correctamente.')
      onClose()
    } catch (err: any) {
      console.error('Error saving manual adjustment:', err)
      alert('Error al aplicar ajuste manual: ' + err.message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-[9999] flex items-center justify-center p-4">
      <div className="bg-white rounded-3xl shadow-2xl max-w-lg w-full p-6 animate-scaleIn border border-slate-100 max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3 mb-4">
          <div className="flex items-center gap-2 text-slate-900">
            <SlidersHorizontal size={20} className="text-indigo-600" />
            <h2 className="text-base font-black uppercase">Ajuste Manual de Ticket (Caja {tableNumber})</h2>
          </div>
          <button onClick={onClose} className="text-slate-600 hover:text-slate-600 font-bold">✕</button>
        </div>

        {adjustedItems.length === 0 ? (
          <div className="py-8 text-center text-slate-500 font-medium text-xs">
            No hay productos cargados en esta caja para ajustar.
          </div>
        ) : (
          <form onSubmit={handleSave} className="space-y-4 flex-1 overflow-y-auto pr-1">
            <div className="space-y-2">
              {adjustedItems.map(item => (
                <div key={item.id} className="p-3 bg-slate-50 border border-slate-200 rounded-2xl space-y-2">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {((item as any).sku || (item as any).barcode) && (
                      <span className="bg-amber-200 text-slate-900 font-mono font-black text-[11px] px-1.5 py-0.5 rounded border border-amber-300 shrink-0">
                        SKU: {(item as any).sku || (item as any).barcode}
                      </span>
                    )}
                    <p className="font-extrabold text-xs text-slate-900 truncate">{item.productName}</p>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-[11px] font-black text-slate-600 uppercase block mb-1">Piezas (Cantidad):</label>
                      <input
                        type="number"
                        min="1"
                        value={item.quantity}
                        onChange={(e) => handleQtyChange(item.id, parseInt(e.target.value) || 1)}
                        className="w-full bg-white border border-slate-300 p-2 rounded-xl text-xs font-black text-slate-900 text-center outline-none focus:border-indigo-500"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-black text-slate-600 uppercase block mb-1">Precio Unitario ($):</label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={item.unitPrice}
                        onChange={(e) => handlePriceChange(item.id, parseFloat(e.target.value) || 0)}
                        className="w-full bg-white border border-slate-300 p-2 rounded-xl text-xs font-black text-slate-900 text-center outline-none focus:border-indigo-500"
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <div className="p-3 bg-indigo-50 border border-indigo-100 rounded-2xl flex justify-between items-center text-xs font-black">
              <span className="text-slate-600">Nuevo Total Calculado:</span>
              <span className="text-indigo-600 text-base">${totalAfter.toFixed(2)}</span>
            </div>

            <div>
              <label className="block text-[11px] font-black text-slate-600 uppercase tracking-widest mb-1.5">
                Motivo del Ajuste (Log Obligatorio para Auditoría)
              </label>

              {/* Sugerencias Rápidas de Motivo */}
              <div className="flex flex-wrap gap-1.5 mb-2.5">
                {[
                  'Descuento en mostrador',
                  'Precio especial cliente frecuente',
                  'Ajuste por volumen / mayoreo',
                  'Promoción autorizada',
                  'Detalle en producto'
                ].map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => setReason(chip)}
                    className={`px-2.5 py-1 rounded-xl text-[11px] font-bold border transition-all ${
                      reason === chip
                        ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {chip}
                  </button>
                ))}
              </div>

              <input
                type="text"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="ej: Descuento autorizado en mostrador / Corrección de piezas"
                className="w-full bg-slate-50 border border-slate-200 p-3 rounded-2xl font-bold text-xs text-slate-900 outline-none focus:border-indigo-500"
                required
              />
            </div>

            <div className="flex gap-3 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="flex-1 py-3 bg-slate-100 text-slate-600 rounded-2xl font-bold text-xs hover:bg-slate-200 transition-all"
                disabled={saving}
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="flex-1 py-3 bg-indigo-600 text-white rounded-2xl font-black text-xs uppercase shadow-lg shadow-indigo-200 hover:bg-indigo-700 transition-all disabled:opacity-50"
                disabled={saving}
              >
                {saving ? 'Guardando...' : 'Aplicar Ajuste'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}
