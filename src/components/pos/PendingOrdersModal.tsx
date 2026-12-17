import React, { useState } from 'react'
import { Order, OrderItem, Product } from '@/types/index'
import { 
  X, Clock, User, DollarSign, Printer, Trash2, Package, ShoppingBag, 
  AlertTriangle, Truck, CheckCircle2, CreditCard, Pencil, Plus, Minus, 
  Search, ArrowLeft, Save, Check, Tag
} from 'lucide-react'
import printService from '@/services/printService'
import supabaseService from '@/services/supabaseService'
import { useAppStore } from '@/store/appStore'
import { resolveProductPackPricing } from '@/utils/packPricing'
import { tenantHasFeature } from '@/config/tenantFeatures'
import {
  BRANDING,
  checkIsModaMiel,
  checkIsLosChunches,
  checkIsJuguetes,
  MODA_MIEL_THEME,
  LOS_CHUNCHES_THEME,
  JUGUETES_THEME,
  DEFAULT_THEME
} from '@/config/branding'

interface PendingOrdersModalProps {
  isOpen: boolean
  onClose: () => void
  orders: Order[]
  products?: Product[]
  onCheckoutOrder: (order: Order) => void
  onRefresh: () => void
}

const statusWorkflow: { id: Order['status']; label: string; icon: any; color: string }[] = [
  { id: 'pending_surtir', label: '1. Pendiente Surtir', icon: Package, color: 'bg-amber-100 text-amber-900 border-amber-300' },
  { id: 'listo_entrega', label: '2. Listo p/ Entrega', icon: CheckCircle2, color: 'bg-blue-100 text-blue-900 border-blue-300' },
  { id: 'pendiente_entrega', label: '3. En Tránsito', icon: Truck, color: 'bg-purple-100 text-purple-900 border-purple-300' },
  { id: 'entregado', label: '4. Entregado', icon: CheckCircle2, color: 'bg-emerald-100 text-emerald-900 border-emerald-300' }
]

/**
 * 🏷️ Extrae la información de precios de Moda Miel / Retail:
 * Prioriza el Precio por Paquete Completo (el que más se utiliza en Moda Miel MX),
 * el precio por pieza en paquete y la cantidad de piezas por lote.
 */
function getProductPricing(product: Product) {
  const pricing = resolveProductPackPricing(product)
  return {
    unitPiecePrice: pricing.unitPiecePrice,
    fullPackagePrice: pricing.fullPackagePrice,
    packQty: pricing.packQty,
    hasExplicitPack: pricing.hasConfiguredPackQty
  }
}

export default function PendingOrdersModal({
  isOpen,
  onClose,
  orders,
  products: propProducts,
  onCheckoutOrder,
  onRefresh
}: PendingOrdersModalProps) {
  const { organizationSettings, currentUser, products: storeProducts } = useAppStore()
  const availableProducts = (propProducts && propProducts.length > 0) ? propProducts : (storeProducts || [])
  const activeOrgHint = [
    currentUser?.organizationId,
    organizationSettings?.id,
    organizationSettings?.slug,
    organizationSettings?.name,
    currentUser?.businessName
  ].filter(Boolean).join(' ')

  const isJuguetesTenant = activeOrgHint ? checkIsJuguetes('', '', '', activeOrgHint) : BRANDING.isJuguetes
  const isLosChunchesTenant = !isJuguetesTenant && (activeOrgHint ? checkIsLosChunches('', '', '', activeOrgHint) : BRANDING.isLosChunches)
  const isModaMielTenant = !isJuguetesTenant && !isLosChunchesTenant && (activeOrgHint ? checkIsModaMiel('', '', '', activeOrgHint) : BRANDING.isModaMiel)
  const usesPackPricing = tenantHasFeature(currentUser?.organizationId || null, 'packLabel') || isModaMielTenant

  const resolvedTheme = isModaMielTenant
    ? MODA_MIEL_THEME
    : isJuguetesTenant
    ? JUGUETES_THEME
    : isLosChunchesTenant
    ? LOS_CHUNCHES_THEME
    : DEFAULT_THEME

  const storeTitle = organizationSettings?.ticketBusinessName || organizationSettings?.businessName || organizationSettings?.name || currentUser?.businessName || resolvedTheme.name || BRANDING.appName

  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [updatingId, setUpdatingId] = useState<string | null>(null)
  const [isSaving, setIsSaving] = useState(false)

  // Subvistas: Edición y Creación
  const [editingOrder, setEditingOrder] = useState<Order | null>(null)
  const [editItems, setEditItems] = useState<OrderItem[]>([])
  const [editNotes, setEditNotes] = useState('')
  const [editProductSearch, setEditProductSearch] = useState('')

  const [isCreatingOrder, setIsCreatingOrder] = useState(false)
  const [newOrderClient, setNewOrderClient] = useState('')
  const [newOrderItems, setNewOrderItems] = useState<OrderItem[]>([])
  const [newOrderInitialAbono, setNewOrderInitialAbono] = useState<string>('')
  const [newOrderProductSearch, setNewOrderProductSearch] = useState('')
  const [orderSearch, setOrderSearch] = useState('')

  // ➕ Prenda Fuera de Catálogo / Prenda Manual
  const [manualModal, setManualModal] = useState<{
    isOpen: boolean
    target: 'edit' | 'new'
    name: string
    price: string
    quantity: number
    packQty: number
    saveToCatalog: boolean
    category: string
    barcode: string
  }>({
    isOpen: false,
    target: 'edit',
    name: '',
    price: '',
    quantity: 1,
    packQty: 1,
    saveToCatalog: false,
    category: 'General',
    barcode: ''
  })

  const openManualModal = (target: 'edit' | 'new', initialName: string = '') => {
    setManualModal({
      isOpen: true,
      target,
      name: initialName.trim(),
      price: '',
      quantity: 1,
      packQty: 1,
      saveToCatalog: false,
      category: 'General',
      barcode: ''
    })
  }

  const handleAddManualItemSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!manualModal.name.trim()) {
      alert('⚠️ Ingresa el nombre de la prenda.')
      return
    }
    const price = parseFloat(manualModal.price)
    if (isNaN(price) || price <= 0) {
      alert('⚠️ Ingresa un precio válido mayor a 0.')
      return
    }
    const qty = Math.max(1, Number(manualModal.quantity) || 1)
    const packQty = Math.max(1, Number(manualModal.packQty) || 1)

    let finalProductId = `manual-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`
    let finalSku = `MAN-${Date.now().toString().slice(-4)}`

    if (manualModal.saveToCatalog) {
      try {
        const createdId = await supabaseService.createRetailProduct({
          name: manualModal.name.trim(),
          price: price,
          currentStock: 0,
          category: manualModal.category || 'General',
          packQuantity: packQty,
          active: true,
          hasInventory: true,
          barcode: manualModal.barcode?.trim() || undefined
        })
        if (createdId) {
          finalProductId = createdId
          finalSku = manualModal.barcode?.trim() || `CAT-${Date.now().toString().slice(-4)}`
        }
      } catch (err: any) {
        console.warn('Could not save product to catalog:', err)
        alert('Nota: No se pudo registrar en el catálogo en la nube, pero la prenda fue agregada al pedido como artículo manual.')
      }
    }

    const newItem: OrderItem = {
      id: `item-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      productId: finalProductId,
      productName: manualModal.name.trim(),
      quantity: qty,
      unitPrice: price,
      addedAt: new Date(),
      addedBy: currentUser?.id || 'system',
      canBeDeleted: true,
      packQuantity: packQty,
      sku: finalSku
    }

    if (manualModal.target === 'edit') {
      setEditItems(prev => [...prev, newItem])
      setEditProductSearch('')
    } else {
      setNewOrderItems(prev => [...prev, newItem])
      setNewOrderProductSearch('')
    }

    setManualModal(prev => ({
      ...prev,
      isOpen: false,
      name: '',
      price: '',
      quantity: 1,
      packQty: 1,
      saveToCatalog: false,
      barcode: ''
    }))
  }

  if (!isOpen) return null

  // 🛡️ Filtro estricto: Solo mostrar órdenes que no estén canceladas, pagadas o completadas
  const activeOrders = orders.filter(o => 
    o.status !== 'cancelled' && 
    o.status !== 'completed' && 
    o.status !== 'paid' && 
    (o as any).status !== 'deleted' &&
    // Pedidos ya pagados al 100% y entregados se archivan automáticamente
    !(o.status === 'entregado' && (Boolean((o as any).isPaid) || Number((o as any).pendingBalance ?? 1) <= 0))
  )

  const orderSearchTerm = orderSearch.trim().toLowerCase()
  const visibleOrders = orderSearchTerm
    ? activeOrders.filter(o => {
        const folio = (o.id || '').replace('ticket-', '').slice(0, 8).toLowerCase()
        const haystack = [
          folio,
          o.notes,
          (o as any).customer_name,
          (o as any).customerName,
          (o as any).customer_phone,
          (o as any).customerPhone,
          (o as any).clientName,
          ...(o.items || []).map(i => `${i.productName || ''} ${(i as any).sku || ''}`)
        ].filter(Boolean).join(' ').toLowerCase()
        return haystack.includes(orderSearchTerm)
      })
    : activeOrders

  const handleUpdateStatus = async (orderId: string, newStatus: Order['status']) => {
    setUpdatingId(orderId)
    try {
      await supabaseService.updateOrderStatus(orderId, newStatus)
      onRefresh()
    } catch (err: any) {
      alert('Error al actualizar estado del pedido: ' + err.message)
    } finally {
      setUpdatingId(null)
    }
  }

  const handleRegisterAbono = async (order: Order) => {
    const total = Number(order.total || 0)
    const currentPaid = Number((order as any).paidAmount ?? (order as any).paid_amount ?? 0)
    const currentBalance = (order as any).pendingBalance !== undefined
      ? Number((order as any).pendingBalance)
      : ((order as any).pending_balance !== undefined
        ? Number((order as any).pending_balance)
        : Math.max(0, total - currentPaid))

    const input = prompt(`Monto del Abono / Pago Parcial para el cliente:\n(Saldo Restante Pendiente: $${currentBalance.toFixed(2)})`)
    if (!input) return

    const abonoNum = parseFloat(input)
    if (isNaN(abonoNum) || abonoNum <= 0) {
      alert('⚠️ Ingresa un monto válido mayor a 0.')
      return
    }

    const newPaid = currentPaid + abonoNum
    const newBalance = Math.max(0, total - newPaid)
    const isFullyPaid = newBalance === 0

    setUpdatingId(order.id)
    try {
      await supabaseService.updateOrder(order.id, {
        paidAmount: newPaid,
        pendingBalance: newBalance,
        paymentStatus: isFullyPaid ? 'paid' : 'partial',
        isPaid: isFullyPaid
      })

      // Auditoría obligatoria
      await supabaseService.createAuditLog({
        userId: currentUser?.id || 'system',
        action: 'ORDER_PARTIAL_PAYMENT',
        entityType: 'ORDER',
        entityId: order.id,
        newValue: { abono: abonoNum, totalPaid: newPaid, pendingBalance: newBalance, isFullyPaid }
      })

      alert(`✅ Abono de $${abonoNum.toFixed(2)} registrado. Saldo pendiente: $${newBalance.toFixed(2)}`)
      onRefresh()
    } catch (err: any) {
      alert('Error al registrar abono: ' + err.message)
    } finally {
      setUpdatingId(null)
    }
  }

  // 🗑️ ELIMINAR PEDIDO DEFINITIVAMENTE (Con devolución de inventario)
  const handleDeleteOrder = async (order: Order) => {
    const folio = (order.id || '').replace('ticket-', '').slice(0, 8).toUpperCase()
    if (!confirm(`⚠️ ¿Estás seguro de ELIMINAR permanentemente el pedido #${folio}?\n\nLas existencias apartadas se regresarán automáticamente al inventario.`)) {
      return
    }

    setDeletingId(order.id)
    try {
      // 1. Restaurar stock al inventario
      if (order.items && order.items.length > 0) {
        const stockToRestore = order.items
          .filter(i => i.productId && !i.productId.toLowerCase().startsWith('manual-'))
          .map(item => ({
            productId: item.productId,
            quantity: (Number(item.quantity) || 1) * (Number(item.packQuantity) || 1)
          }))
        if (stockToRestore.length > 0) {
          await supabaseService.updateRetailStockBatch(stockToRestore)
        }
      }

      // 2. Eliminar de Supabase y de la memoria local
      await supabaseService.deleteOrder(order.id)

      // 3. Auditoría
      await supabaseService.createAuditLog({
        userId: currentUser?.id || 'system',
        action: 'ORDER_DELETED',
        entityType: 'ORDER',
        entityId: order.id,
        newValue: { folio, deletedBy: currentUser?.username || 'user' },
        ipAddress: 'pos-terminal'
      }).catch(console.error)

      alert(`✅ Pedido #${folio} eliminado permanentemente y existencias devueltas al inventario.`)
      onRefresh()
    } catch (err: any) {
      console.error('Error deleting order:', err)
      alert('Error al eliminar pedido: ' + (err.message || 'Error desconocido'))
    } finally {
      setDeletingId(null)
    }
  }

  // ✏️ INICIAR EDICIÓN DE UN PEDIDO EXISTENTE
  const startEditOrder = (order: Order) => {
    setEditingOrder(order)
    setEditItems((order.items || []).map(i => ({ ...i })))
    setEditNotes(order.notes || '')
    setEditProductSearch('')
  }

  const cancelEditOrder = () => {
    setEditingOrder(null)
    setEditItems([])
    setEditNotes('')
    setEditProductSearch('')
  }

  const updateEditItemQty = (itemId: string, delta: number) => {
    setEditItems(prev => prev.map(item => {
      if (item.id === itemId) {
        const newQty = Math.max(1, (Number(item.quantity) || 1) + delta)
        return { ...item, quantity: newQty }
      }
      return item
    }))
  }

  const updateEditItemPrice = (itemId: string, newPrice: number) => {
    setEditItems(prev => prev.map(item => {
      if (item.id === itemId) {
        return { ...item, unitPrice: Math.max(0, newPrice) }
      }
      return item
    }))
  }

  const removeEditItem = (itemId: string) => {
    setEditItems(prev => prev.filter(item => item.id !== itemId))
  }

  // 📦 Agregar producto a pedido existente: por defecto con PRECIO POR PAQUETE
  const addProductToEdit = (product: Product, useFullPackage: boolean = usesPackPricing) => {
    const pricing = getProductPricing(product)
    const assignedPrice = useFullPackage ? pricing.fullPackagePrice : pricing.unitPiecePrice
    const itemLabel = useFullPackage ? `${product.name} (Paquete ${pricing.packQty} pzs)` : product.name

    const existing = editItems.find(i => i.productId === product.id && i.unitPrice === assignedPrice)
    if (existing) {
      updateEditItemQty(existing.id, 1)
    } else {
      const newItem: OrderItem = {
        id: `item-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
        productId: product.id,
        productName: itemLabel,
        quantity: 1,
        unitPrice: assignedPrice,
        addedAt: new Date(),
        addedBy: currentUser?.id || 'system',
        canBeDeleted: true,
        packQuantity: useFullPackage ? pricing.packQty : 1,
        sku: product.sku || product.barcode || ''
      }
      setEditItems(prev => [...prev, newItem])
    }
    setEditProductSearch('')
  }

  const saveEditOrder = async () => {
    if (!editingOrder) return
    if (editItems.length === 0) {
      alert('⚠️ El pedido debe contener al menos un producto. Si deseas anularlo por completo, usa la opción de Eliminar.')
      return
    }

    setIsSaving(true)
    try {
      // 1. Calcular delta de inventario entre original y modificado
      const origMap = new Map<string, number>()
      for (const item of (editingOrder.items || [])) {
        if (item.productId && !item.productId.toLowerCase().startsWith('manual-')) {
          const qty = (Number(item.quantity) || 1) * (Number(item.packQuantity) || 1)
          origMap.set(item.productId, (origMap.get(item.productId) || 0) + qty)
        }
      }

      const updatedMap = new Map<string, number>()
      for (const item of editItems) {
        if (item.productId && !item.productId.toLowerCase().startsWith('manual-')) {
          const qty = (Number(item.quantity) || 1) * (Number(item.packQuantity) || 1)
          updatedMap.set(item.productId, (updatedMap.get(item.productId) || 0) + qty)
        }
      }

      const stockAdjustments: { productId: string; quantity: number }[] = []
      const allProductIds = new Set([...origMap.keys(), ...updatedMap.keys()])
      for (const prodId of allProductIds) {
        const origQty = origMap.get(prodId) || 0
        const newQty = updatedMap.get(prodId) || 0
        const diff = origQty - newQty // Si antes era 2 y ahora 3, diff es -1 (descuenta 1)
        if (diff !== 0) {
          stockAdjustments.push({ productId: prodId, quantity: diff })
        }
      }

      if (stockAdjustments.length > 0) {
        await supabaseService.updateRetailStockBatch(stockAdjustments)
      }

      // 2. Calcular nuevos totales y balance
      const newTotal = editItems.reduce((sum, i) => sum + (Number(i.quantity || 1) * Number(i.unitPrice || 0)), 0)
      const paidAmount = Number(editingOrder.paidAmount || 0)
      const newBalance = Math.max(0, newTotal - paidAmount)
      const isFullyPaid = newBalance === 0

      // 3. Guardar cambios en el pedido
      await supabaseService.updateOrder(editingOrder.id, {
        items: editItems,
        total: newTotal,
        notes: editNotes.trim(),
        pendingBalance: newBalance,
        isPaid: isFullyPaid,
        paymentStatus: isFullyPaid ? 'paid' : (paidAmount > 0 ? 'partial' : 'unpaid')
      })

      // 4. Log de auditoría
      await supabaseService.createAuditLog({
        userId: currentUser?.id || 'system',
        action: 'ORDER_MODIFIED',
        entityType: 'ORDER',
        entityId: editingOrder.id,
        newValue: {
          itemsCount: editItems.length,
          newTotal,
          newBalance,
          notes: editNotes,
          modifiedBy: currentUser?.username || 'user'
        }
      }).catch(console.error)

      alert('✅ Pedido modificado con éxito e inventario actualizado.')
      cancelEditOrder()
      onRefresh()
    } catch (err: any) {
      console.error('Error saving order edit:', err)
      alert('Error al guardar cambios: ' + (err.message || 'Error desconocido'))
    } finally {
      setIsSaving(false)
    }
  }

  // 🛍️ INICIAR CREACIÓN DE NUEVO PEDIDO
  const startCreateOrder = () => {
    setIsCreatingOrder(true)
    setNewOrderClient('')
    setNewOrderItems([])
    setNewOrderInitialAbono('')
    setNewOrderProductSearch('')
  }

  const cancelCreateOrder = () => {
    setIsCreatingOrder(false)
    setNewOrderClient('')
    setNewOrderItems([])
    setNewOrderInitialAbono('')
    setNewOrderProductSearch('')
  }

  const addProductToNewOrder = (product: Product, useFullPackage: boolean = usesPackPricing) => {
    const pricing = getProductPricing(product)
    const assignedPrice = useFullPackage ? pricing.fullPackagePrice : pricing.unitPiecePrice
    const itemLabel = useFullPackage ? `${product.name} (Paquete ${pricing.packQty} pzs)` : product.name

    const existing = newOrderItems.find(i => i.productId === product.id && i.unitPrice === assignedPrice)
    if (existing) {
      setNewOrderItems(prev => prev.map(item => {
        if (item.id === existing.id) {
          return { ...item, quantity: (Number(item.quantity) || 1) + 1 }
        }
        return item
      }))
    } else {
      const newItem: OrderItem = {
        id: `item-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
        productId: product.id,
        productName: itemLabel,
        quantity: 1,
        unitPrice: assignedPrice,
        addedAt: new Date(),
        addedBy: currentUser?.id || 'system',
        canBeDeleted: true,
        packQuantity: useFullPackage ? pricing.packQty : 1,
        sku: product.sku || product.barcode || ''
      }
      setNewOrderItems(prev => [...prev, newItem])
    }
    setNewOrderProductSearch('')
  }

  const updateNewOrderItemQty = (itemId: string, delta: number) => {
    setNewOrderItems(prev => prev.map(item => {
      if (item.id === itemId) {
        const newQty = Math.max(1, (Number(item.quantity) || 1) + delta)
        return { ...item, quantity: newQty }
      }
      return item
    }))
  }

  const updateNewOrderItemPrice = (itemId: string, newPrice: number) => {
    setNewOrderItems(prev => prev.map(item => {
      if (item.id === itemId) {
        return { ...item, unitPrice: Math.max(0, newPrice) }
      }
      return item
    }))
  }

  const removeNewOrderItem = (itemId: string) => {
    setNewOrderItems(prev => prev.filter(item => item.id !== itemId))
  }

  const saveNewOrder = async () => {
    if (!newOrderClient.trim()) {
      alert('⚠️ Ingresa el nombre o teléfono del cliente para este pedido.')
      return
    }
    if (newOrderItems.length === 0) {
      alert('⚠️ Agrega al menos un producto al pedido.')
      return
    }

    const total = newOrderItems.reduce((sum, i) => sum + (Number(i.quantity || 1) * Number(i.unitPrice || 0)), 0)
    const initialAbono = parseFloat(newOrderInitialAbono) || 0
    if (initialAbono < 0 || initialAbono > total) {
      alert(`⚠️ El abono debe ser entre $0 y el total ($${total.toFixed(2)}).`)
      return
    }

    const pendingBalance = Math.max(0, total - initialAbono)
    const isFullyPaid = pendingBalance === 0

    setIsSaving(true)
    try {
      // 1. Descontar existencias del inventario
      const stockToDeduct = newOrderItems
        .filter(i => i.productId && !i.productId.toLowerCase().startsWith('manual-'))
        .map(i => ({
          productId: i.productId,
          quantity: -(Number(i.quantity) || 1) * (Number(i.packQuantity) || 1)
        }))
      if (stockToDeduct.length > 0) {
        await supabaseService.updateRetailStockBatch(stockToDeduct)
      }

      // 2. Crear pedido
      const orderPayload: any = {
        tableNumber: 1,
        items: newOrderItems,
        total,
        notes: newOrderClient.trim(),
        status: 'pending_surtir',
        createdBy: currentUser?.id || 'system',
        organizationId: currentUser?.organizationId,
        paidAmount: initialAbono,
        pendingBalance,
        paymentStatus: isFullyPaid ? 'paid' : (initialAbono > 0 ? 'partial' : 'unpaid'),
        isPaid: isFullyPaid
      }

      const orderId = await supabaseService.createOrder(orderPayload)

      // 3. Log de auditoría
      await supabaseService.createAuditLog({
        userId: currentUser?.id || 'system',
        action: 'POS_PENDING_ORDER_CREATED',
        entityType: 'ORDER',
        entityId: orderId,
        newValue: {
          client: newOrderClient,
          total,
          paidAmount: initialAbono,
          itemsCount: newOrderItems.length,
          createdBy: currentUser?.username || 'user'
        }
      }).catch(console.error)

      alert(`✅ Pedido #${(orderId || '').slice(0, 8).toUpperCase()} creado con éxito. Stock apartado.`)
      cancelCreateOrder()
      onRefresh()
    } catch (err: any) {
      console.error('Error creating new order:', err)
      alert('Error al crear pedido: ' + (err.message || 'Error desconocido'))
    } finally {
      setIsSaving(false)
    }
  }

  const handlePrintOrderTicket = (order: Order) => {
    const ticketId = (order.id || '').replace('ticket-', '').slice(0, 10).toUpperCase()
    const paid = Number((order as any).paidAmount ?? (order as any).paid_amount ?? 0)
    const total = Number(order.total || 0)
    const balance = Math.max(0, total - paid)
    const ticketShowLogo = organizationSettings?.ticketShowLogo ?? true

    const candidateLogo = organizationSettings?.ticketLogoUrl || organizationSettings?.logoUrl || ''
    const resolvedTicketLogo = (() => {
      if (isJuguetesTenant) {
        if (candidateLogo && !candidateLogo.includes('chunches') && !candidateLogo.includes('juguetes-san-judas-logo')) {
          return candidateLogo
        }
        return '/images/sanjudas-ticket-logo.png'
      }
      if (isLosChunchesTenant) {
        if (candidateLogo && !candidateLogo.includes('sanjudas') && !candidateLogo.includes('juguetes')) {
          return candidateLogo
        }
        return '/images/los_chunches.jpeg'
      }
      if (isModaMielTenant) {
        return candidateLogo || '/images/moda-miel-mx-logo.jpeg'
      }
      return candidateLogo || resolvedTheme.ticketLogoUrl || BRANDING.ticketLogoUrl || BRANDING.logoUrl
    })()

    const ticketAddress = organizationSettings?.ticketAddress || resolvedTheme.locationBadge || ''
    const defaultPhone = isModaMielTenant
      ? '+52 445 145 7252'
      : isJuguetesTenant
      ? '(442) 600-3500'
      : isLosChunchesTenant
      ? '(443) 124-4490'
      : (resolvedTheme.receiptWhatsappPlaceholder || '')
    const rawTicketPhone = organizationSettings?.ticketPhone || defaultPhone
    const ticketPhone = rawTicketPhone.toLowerCase().includes('por configurar') ? defaultPhone : rawTicketPhone

    const defaultSecondaryPhone = isModaMielTenant
      ? '+52 445 105 0265'
      : (resolvedTheme.receiptWhatsappSecondary || '')
    const rawTicketSecondaryPhone = organizationSettings?.ticketSecondaryPhone || defaultSecondaryPhone
    const ticketSecondaryPhone = rawTicketSecondaryPhone.toLowerCase().includes('por configurar') ? defaultSecondaryPhone : rawTicketSecondaryPhone
    const itemsLabel = isModaMielTenant ? 'PRENDAS APARTADAS:' : 'ARTÍCULOS APARTADOS:'
    const ticketWidth = organizationSettings?.ticketPrinterWidth || 80
    const is80mm = ticketWidth >= 70
    const printableWidth = is80mm ? 72 : 48

    const html = `
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="UTF-8">
        <style>
          * { margin: 0; padding: 0; box-sizing: border-box; color: #000 !important; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
          @page { size: auto; margin: 0mm !important; }
          body {
            font-family: 'Consolas', 'Courier New', monospace;
            font-weight: 700;
            font-size: ${is80mm ? '11px' : '10px'};
            width: 100%;
            max-width: ${printableWidth}mm;
            margin: 0 auto;
            padding: 2mm 1.5mm;
            text-align: left;
            background: #fff;
          }
          .divider { border-bottom: 2px dashed #000; margin: 5px 0; }
        </style>
      </head>
      <body>
        <div style="text-align:center; margin-bottom:4px;">
          ${ticketShowLogo ? `
            <img
              src="${resolvedTicketLogo}"
              alt="${storeTitle}"
              style="width:${(isJuguetesTenant || isLosChunchesTenant) ? (is80mm ? '56mm' : '38mm') : (is80mm ? '44mm' : '30mm')}; max-width:90%; height:auto; max-height:${(isJuguetesTenant || isLosChunchesTenant) ? (is80mm ? '58mm' : '40mm') : (is80mm ? '44mm' : '30mm')}; border-radius:${isJuguetesTenant ? '0px' : isLosChunchesTenant ? '50%' : '6px'}; object-fit:contain; display:block; margin:0 auto 4px auto;"
            />
          ` : ''}
          <div style="font-weight:900; font-size:${is80mm ? '13.5px' : '12px'}; border:1.5px solid #000; padding:2px 4px; margin-bottom:3px; display:inline-block;">
            📋 TICKET DE PEDIDO / APARTADO
          </div>
          <div style="font-size:${is80mm ? '13px' : '11px'}; font-weight:900; text-transform:uppercase;">${storeTitle.toUpperCase()}</div>
          ${ticketAddress ? `<div style="font-size:${is80mm ? '10.5px' : '9.5px'}; font-weight:800; margin-top:1px;">${ticketAddress}</div>` : ''}
          ${ticketPhone ? `<div style="font-size:${is80mm ? '10px' : '9px'}; margin-top:1px;">${ticketPhone.toLowerCase().includes('whatsapp') || ticketPhone.toLowerCase().includes('tel') ? ticketPhone : `Tel / WhatsApp: ${ticketPhone}`}</div>` : ''}
          ${ticketSecondaryPhone ? `<div style="font-size:${is80mm ? '10px' : '9px'}; margin-top:1px;">${ticketSecondaryPhone.toLowerCase().includes('whatsapp') || ticketSecondaryPhone.toLowerCase().includes('tel') ? ticketSecondaryPhone : `Tel / WhatsApp: ${ticketSecondaryPhone}`}</div>` : ''}
        </div>
        <div class="divider"></div>
        <div>FOLIO: #${ticketId}</div>
        <div>FECHA: ${new Date(order.createdAt).toLocaleString('es-MX')}</div>
        ${order.notes ? `<div style="margin-top:2px; font-weight:900;">CLIENTE/NOTAS: ${order.notes}</div>` : ''}
        <div class="divider"></div>
        <div style="font-weight:900; font-size:${is80mm ? '11px' : '10px'}; margin-bottom:3px;">${itemsLabel}</div>
        ${(order.items || []).map(item => `
          <div style="margin-bottom:4px; border-bottom:1px dotted #ccc; padding-bottom:2px;">
            <div style="font-weight:900;">${(item.sku || (item as any).barcode) ? `[${item.sku || (item as any).barcode}] ` : ''}${item.productName}</div>
            <div style="display:flex; justify-content:space-between; font-size:${is80mm ? '10.5px' : '9.5px'};">
              <span>${item.quantity} pz x $${Number(item.unitPrice).toFixed(2)}</span>
              <span style="font-weight:900;">$${(item.quantity * item.unitPrice).toFixed(2)}</span>
            </div>
          </div>
        `).join('')}
        <div class="divider"></div>
        <div style="display:flex; justify-content:space-between;"><span>TOTAL PEDIDO:</span><span>$${total.toFixed(2)}</span></div>
        <div style="display:flex; justify-content:space-between;"><span>ABONADO:</span><span>$${paid.toFixed(2)}</span></div>
        <div style="display:flex; justify-content:space-between; font-size:${is80mm ? '13px' : '11.5px'}; font-weight:900; border:2px solid #000; padding:2px 4px; margin-top:3px;">
          <span>RESTANTE:</span>
          <span>$${balance.toFixed(2)}</span>
        </div>
        <div class="divider"></div>
        <div style="text-align:center; font-size:${is80mm ? '10px' : '9px'}; font-weight:900; margin-top:4px;">
          ⚠️ ESTADO: ${balance === 0 ? 'LIQUIDADO 100%' : 'PENDIENTE DE LIQUIDAR'}
        </div>
        <div style="text-align:center; font-size:${is80mm ? '9px' : '8px'}; border:1px solid #000; padding:3px; margin-top:5px;">
          ${resolvedTheme.receiptNoReturnsPolicy || 'NO HAY CAMBIOS NI DEVOLUCIONES UNA VEZ SALIDA LA MERCANCÍA'}
        </div>
        ${resolvedTheme.subdomain ? `<div style="text-align:center; font-size:8.5px; margin-top:3px;">🌐 ${resolvedTheme.subdomain}</div>` : ''}
      </body>
      </html>
    `
    printService.printReceipt(html, { title: `Pedido_${ticketId}`, width: ticketWidth })
  }

  // Filtrado de productos para agregar (muestra precio por paquete destacado)
  const filteredProductsForEdit = editProductSearch.trim() === '' ? [] : availableProducts.filter(p => 
    p.active !== false && (
      p.name.toLowerCase().includes(editProductSearch.toLowerCase()) ||
      (p.sku && p.sku.toLowerCase().includes(editProductSearch.toLowerCase())) ||
      (p.barcode && p.barcode.toLowerCase().includes(editProductSearch.toLowerCase()))
    )
  ).slice(0, 6)

  const filteredProductsForNew = newOrderProductSearch.trim() === '' ? [] : availableProducts.filter(p => 
    p.active !== false && (
      p.name.toLowerCase().includes(newOrderProductSearch.toLowerCase()) ||
      (p.sku && p.sku.toLowerCase().includes(newOrderProductSearch.toLowerCase())) ||
      (p.barcode && p.barcode.toLowerCase().includes(newOrderProductSearch.toLowerCase()))
    )
  ).slice(0, 6)

  return (
    <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-[9999] flex items-center justify-center p-4">
      <div className="bg-white rounded-3xl shadow-2xl max-w-3xl w-full p-6 animate-scaleIn border border-slate-100 max-h-[92vh] flex flex-col">
        
        {/* ======================================================== */}
        {/* VISTA 1: MODIFICAR PEDIDO EXISTENTE */}
        {/* ======================================================== */}
        {editingOrder ? (
          <div className="flex flex-col flex-1 overflow-hidden space-y-4">
            <div className="flex justify-between items-center border-b border-slate-100 pb-3 shrink-0">
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={cancelEditOrder}
                  className="p-2 hover:bg-slate-100 rounded-xl text-slate-500 transition-colors"
                  title="Volver"
                >
                  <ArrowLeft size={18} />
                </button>
                <div>
                  <h2 className="text-lg font-black text-slate-900 uppercase tracking-tight flex items-center gap-2">
                    <Pencil size={18} className="text-indigo-600" />
                    <span>Modificar Pedido #{(editingOrder.id || '').slice(0, 8).toUpperCase()}</span>
                  </h2>
                  <p className="text-xs text-slate-500 font-medium">Ajusta precios por paquete, cantidades o notas del cliente</p>
                </div>
              </div>
              <button onClick={onClose} className="p-2 text-slate-400 hover:text-slate-600 font-bold rounded-xl hover:bg-slate-100">
                <X size={20} />
              </button>
            </div>

            <div className="overflow-y-auto space-y-4 flex-1 pr-1 custom-scrollbar">
              {/* Notas / Cliente */}
              <div className="space-y-1.5">
                <label className="text-xs font-black text-slate-700 uppercase tracking-wider block">
                  Cliente / Teléfono / Notas:
                </label>
                <input
                  type="text"
                  value={editNotes}
                  onChange={e => setEditNotes(e.target.value)}
                  placeholder="Ej: Laura Gómez (Tel: 5512345678) - Apartado vestidos"
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-sm font-bold text-slate-800 outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              {/* Buscar y Agregar Producto (Con Precio Paquete) */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <label className="text-xs font-black text-slate-700 uppercase tracking-wider block">
                    + Agregar Producto al Pedido:
                  </label>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => openManualModal('edit', editProductSearch)}
                      className="px-2.5 py-1 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-black rounded-xl text-[11px] flex items-center gap-1 transition-all border border-indigo-200 active:scale-95 shadow-xs"
                      title="Agregar prenda personalizada o fuera de catálogo"
                    >
                      <Plus size={13} />
                      <span>Prenda Fuera de Catálogo</span>
                    </button>
                    {usesPackPricing && (
                      <span className="text-[10px] font-black text-amber-700 bg-amber-100 px-2 py-0.5 rounded-md uppercase">
                        📦 Prioriza Precio por Paquete
                      </span>
                    )}
                  </div>
                </div>
                <div className="relative">
                  <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={editProductSearch}
                    onChange={e => setEditProductSearch(e.target.value)}
                    placeholder="Buscar producto en catálogo por nombre o código..."
                    className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-xs font-bold text-slate-800 outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
                {filteredProductsForEdit.length > 0 && (
                  <div className="bg-white border border-slate-200 rounded-2xl p-2 shadow-lg space-y-1.5 mt-1">
                    {filteredProductsForEdit.map(prod => {
                      const pricing = getProductPricing(prod)
                      return (
                        <div
                          key={prod.id}
                          className="p-2.5 hover:bg-slate-50 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-2 border border-slate-100 transition-colors"
                        >
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              {(prod.sku || prod.barcode) && (
                                <span className="bg-amber-100 text-amber-900 font-mono font-black text-[10px] px-1.5 py-0.5 rounded border border-amber-300 shrink-0">
                                  SKU: {prod.sku || prod.barcode}
                                </span>
                              )}
                              <span className="font-black text-xs text-slate-900 truncate">{prod.name}</span>
                            </div>
                            <div className="flex items-center gap-2 text-[11px] text-slate-500 font-bold mt-0.5">
                              <span>Stock: {prod.currentStock ?? 'N/A'}</span>
                              <span>•</span>
                              <span className="text-slate-600">Pza: ${pricing.unitPiecePrice.toFixed(2)}</span>
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            {/* Botón Principal: Agregar por Paquete Completo */}
                            {usesPackPricing && (
                              <button
                                type="button"
                                onClick={() => addProductToEdit(prod, true)}
                                className="px-3 py-1.5 bg-amber-400 hover:bg-amber-500 text-slate-950 font-black rounded-xl text-xs flex items-center gap-1 shadow-sm transition-all active:scale-95"
                                title={`Agregar paquete de ${pricing.packQty} pzas`}
                              >
                                <Package size={13} />
                                <span>Paquete: ${pricing.fullPackagePrice.toFixed(2)}</span>
                              </button>
                            )}

                            {/* Botón Secundario: Agregar por Pieza */}
                            <button
                              type="button"
                              onClick={() => addProductToEdit(prod, false)}
                              className="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl text-xs transition-colors"
                              title="Agregar 1 pieza individual"
                            >
                              Pieza (${pricing.unitPiecePrice.toFixed(2)})
                            </button>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )}
                {editProductSearch.trim() !== '' && filteredProductsForEdit.length === 0 && (
                  <div className="bg-amber-50 border border-amber-200 rounded-2xl p-3 text-center space-y-2 mt-1 shadow-sm">
                    <p className="text-xs font-bold text-amber-900">
                      No se encontró ninguna prenda en catálogo con "{editProductSearch}".
                    </p>
                    <button
                      type="button"
                      onClick={() => openManualModal('edit', editProductSearch)}
                      className="px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-black rounded-xl text-xs inline-flex items-center gap-1.5 shadow-sm transition-all active:scale-95"
                    >
                      <Plus size={14} />
                      <span>Agregar "{editProductSearch}" fuera de catálogo</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Lista de Items Actuales con edición de precio */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-black text-slate-700 uppercase tracking-wider">
                    Prendas en el Pedido ({editItems.length}):
                  </p>
                  <span className="text-[10px] text-slate-400 font-semibold">
                    Puedes ajustar el precio por paquete y la cantidad directamente
                  </span>
                </div>

                {editItems.length === 0 ? (
                  <p className="text-xs text-red-500 italic py-2">No hay prendas seleccionadas</p>
                ) : (
                  <div className="space-y-2">
                    {editItems.map(item => {
                      const itemSubtotal = (Number(item.quantity) || 1) * (Number(item.unitPrice) || 0)
                      return (
                        <div key={item.id} className="bg-slate-50 border border-slate-200 rounded-2xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              {((item as any).sku || (item as any).barcode) && (
                                <span className="bg-amber-200 text-slate-900 font-mono font-black text-[10px] px-1.5 py-0.5 rounded border border-amber-300 shrink-0">
                                  SKU: {(item as any).sku || (item as any).barcode}
                                </span>
                              )}
                              {item.productId && item.productId.toLowerCase().startsWith('manual-') && (
                                <span className="bg-purple-100 text-purple-900 font-bold text-[10px] px-1.5 py-0.5 rounded border border-purple-200 shrink-0">
                                  Fuera de Catálogo
                                </span>
                              )}
                              <p className="text-xs font-black text-slate-900 truncate">{item.productName}</p>
                            </div>
                            
                            {/* Editor de Precio por Paquete/Unidad */}
                            <div className="flex items-center gap-1.5 mt-1">
                              <span className="text-[11px] font-bold text-slate-500 flex items-center gap-1">
                                <Tag size={12} className="text-amber-600" />
                                <span>{usesPackPricing ? 'Precio Paquete/Unit: $' : 'Precio Unitario: $'}</span>
                              </span>
                              <input
                                type="number"
                                min="0"
                                step="0.5"
                                value={item.unitPrice}
                                onChange={e => updateEditItemPrice(item.id, parseFloat(e.target.value) || 0)}
                                className="w-24 px-2 py-0.5 bg-white border border-slate-300 rounded-lg text-xs font-mono font-black text-slate-900 outline-none focus:ring-1 focus:ring-indigo-500"
                                title="Modifica el precio por paquete de esta prenda"
                              />
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                            <button
                              type="button"
                              onClick={() => updateEditItemQty(item.id, -1)}
                              className="w-7 h-7 bg-white border border-slate-200 rounded-xl flex items-center justify-center font-black text-slate-700 hover:bg-slate-100 active:scale-95"
                            >
                              <Minus size={14} />
                            </button>
                            <span className="w-8 text-center text-xs font-black text-slate-900 font-mono">
                              {item.quantity}
                            </span>
                            <button
                              type="button"
                              onClick={() => updateEditItemQty(item.id, 1)}
                              className="w-7 h-7 bg-white border border-slate-200 rounded-xl flex items-center justify-center font-black text-slate-700 hover:bg-slate-100 active:scale-95"
                            >
                              <Plus size={14} />
                            </button>

                            <span className="w-24 text-right text-xs font-black text-slate-900 font-mono">
                              ${itemSubtotal.toFixed(2)}
                            </span>

                            <button
                              type="button"
                              onClick={() => removeEditItem(item.id)}
                              className="p-1.5 text-red-500 hover:bg-red-50 rounded-xl transition-colors ml-1"
                              title="Quitar prenda"
                            >
                              <Trash2 size={16} />
                            </button>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* Totales y Botones de Guardar */}
            <div className="border-t border-slate-100 pt-3 shrink-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <span className="text-[10px] font-black text-slate-400 uppercase block">Nuevo Total / Saldo Pendiente:</span>
                {(() => {
                  const newTotal = editItems.reduce((sum, i) => sum + (Number(i.quantity || 1) * Number(i.unitPrice || 0)), 0)
                  const paid = Number(editingOrder.paidAmount || 0)
                  const balance = Math.max(0, newTotal - paid)
                  return (
                    <div className="flex items-baseline gap-2">
                      <span className="text-xl font-black text-slate-900 font-mono">${newTotal.toFixed(2)}</span>
                      {paid > 0 && (
                        <span className="text-xs font-bold text-slate-500">
                          (Abonado: ${paid.toFixed(2)} | Resta: <strong className="text-red-600 font-mono">${balance.toFixed(2)}</strong>)
                        </span>
                      )}
                    </div>
                  )
                })()}
              </div>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={cancelEditOrder}
                  disabled={isSaving}
                  className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-2xl text-xs font-bold transition-all"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={saveEditOrder}
                  disabled={isSaving}
                  className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-2xl text-xs font-black uppercase tracking-wider flex items-center gap-1.5 shadow-lg shadow-indigo-200 transition-all active:scale-95 disabled:opacity-50"
                >
                  <Save size={15} />
                  <span>{isSaving ? 'Guardando...' : 'Guardar Cambios'}</span>
                </button>
              </div>
            </div>
          </div>
        ) : isCreatingOrder ? (
          /* ======================================================== */
          /* VISTA 2: CREAR NUEVO PEDIDO / APARTADO */
          /* ======================================================== */
          <div className="flex flex-col flex-1 overflow-hidden space-y-4">
            <div className="flex justify-between items-center border-b border-slate-100 pb-3 shrink-0">
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={cancelCreateOrder}
                  className="p-2 hover:bg-slate-100 rounded-xl text-slate-500 transition-colors"
                  title="Volver"
                >
                  <ArrowLeft size={18} />
                </button>
                <div>
                  <h2 className="text-lg font-black text-slate-900 uppercase tracking-tight flex items-center gap-2">
                    <Plus size={18} className="text-emerald-600" />
                    <span>Crear Nuevo Pedido / Apartado</span>
                  </h2>
                  <p className="text-xs text-slate-500 font-medium">Usa precio por paquete y reserva existencias</p>
                </div>
              </div>
              <button onClick={onClose} className="p-2 text-slate-400 hover:text-slate-600 font-bold rounded-xl hover:bg-slate-100">
                <X size={20} />
              </button>
            </div>

            <div className="overflow-y-auto space-y-4 flex-1 pr-1 custom-scrollbar">
              {/* Cliente */}
              <div className="space-y-1.5">
                <label className="text-xs font-black text-slate-700 uppercase tracking-wider block">
                  Cliente (Nombre y/o Teléfono) *:
                </label>
                <input
                  type="text"
                  value={newOrderClient}
                  onChange={e => setNewOrderClient(e.target.value)}
                  placeholder="Ej: María Hernández - 5544332211"
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-sm font-bold text-slate-800 outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              {/* Buscar y Agregar Producto */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <label className="text-xs font-black text-slate-700 uppercase tracking-wider block">
                    Buscar Productos para Apartar:
                  </label>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => openManualModal('new', newOrderProductSearch)}
                      className="px-2.5 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 font-black rounded-xl text-[11px] flex items-center gap-1 transition-all border border-emerald-200 active:scale-95 shadow-xs"
                      title="Agregar prenda personalizada o fuera de catálogo"
                    >
                      <Plus size={13} />
                      <span>Prenda Fuera de Catálogo</span>
                    </button>
                    {usesPackPricing && (
                      <span className="text-[10px] font-black text-amber-700 bg-amber-100 px-2 py-0.5 rounded-md uppercase">
                        📦 Prioriza Precio por Paquete
                      </span>
                    )}
                  </div>
                </div>
                <div className="relative">
                  <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={newOrderProductSearch}
                    onChange={e => setNewOrderProductSearch(e.target.value)}
                    placeholder="Buscar producto por nombre o código..."
                    className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-xs font-bold text-slate-800 outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
                {filteredProductsForNew.length > 0 && (
                  <div className="bg-white border border-slate-200 rounded-2xl p-2 shadow-lg space-y-1.5 mt-1">
                    {filteredProductsForNew.map(prod => {
                      const pricing = getProductPricing(prod)
                      return (
                        <div
                          key={prod.id}
                          className="p-2.5 hover:bg-slate-50 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-2 border border-slate-100 transition-colors"
                        >
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              {(prod.sku || prod.barcode) && (
                                <span className="bg-amber-100 text-amber-900 font-mono font-black text-[10px] px-1.5 py-0.5 rounded border border-amber-300 shrink-0">
                                  SKU: {prod.sku || prod.barcode}
                                </span>
                              )}
                              <span className="font-black text-xs text-slate-900 truncate">{prod.name}</span>
                            </div>
                            <div className="flex items-center gap-2 text-[11px] text-slate-500 font-bold mt-0.5">
                              <span>Stock: {prod.currentStock ?? 'N/A'}</span>
                              <span>•</span>
                              <span>Pza: ${pricing.unitPiecePrice.toFixed(2)}</span>
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            {usesPackPricing && (
                              <button
                                type="button"
                                onClick={() => addProductToNewOrder(prod, true)}
                                className="px-3 py-1.5 bg-amber-400 hover:bg-amber-500 text-slate-950 font-black rounded-xl text-xs flex items-center gap-1 shadow-sm transition-all active:scale-95"
                                title={`Agregar paquete de ${pricing.packQty} pzas`}
                              >
                                <Package size={13} />
                                <span>Paquete: ${pricing.fullPackagePrice.toFixed(2)}</span>
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => addProductToNewOrder(prod, false)}
                              className="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl text-xs transition-colors"
                            >
                              Pieza (${pricing.unitPiecePrice.toFixed(2)})
                            </button>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )}
                {newOrderProductSearch.trim() !== '' && filteredProductsForNew.length === 0 && (
                  <div className="bg-amber-50 border border-amber-200 rounded-2xl p-3 text-center space-y-2 mt-1 shadow-sm">
                    <p className="text-xs font-bold text-amber-900">
                      No se encontró ninguna prenda en catálogo con "{newOrderProductSearch}".
                    </p>
                    <button
                      type="button"
                      onClick={() => openManualModal('new', newOrderProductSearch)}
                      className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-black rounded-xl text-xs inline-flex items-center gap-1.5 shadow-sm transition-all active:scale-95"
                    >
                      <Plus size={14} />
                      <span>Agregar "{newOrderProductSearch}" fuera de catálogo</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Lista de Items Seleccionados */}
              <div className="space-y-2">
                <p className="text-xs font-black text-slate-700 uppercase tracking-wider">
                  Prendas Seleccionadas ({newOrderItems.length}):
                </p>
                {newOrderItems.length === 0 ? (
                  <div className="py-6 text-center border-2 border-dashed border-slate-200 rounded-2xl text-slate-400 text-xs font-semibold">
                    Usa el buscador arriba para agregar las prendas a este pedido
                  </div>
                ) : (
                  <div className="space-y-2">
                    {newOrderItems.map(item => {
                      const itemSubtotal = (Number(item.quantity) || 1) * (Number(item.unitPrice) || 0)
                      return (
                        <div key={item.id} className="bg-slate-50 border border-slate-200 rounded-2xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              {((item as any).sku || (item as any).barcode) && (
                                <span className="bg-amber-200 text-slate-900 font-mono font-black text-[10px] px-1.5 py-0.5 rounded border border-amber-300 shrink-0">
                                  SKU: {(item as any).sku || (item as any).barcode}
                                </span>
                              )}
                              {item.productId && item.productId.toLowerCase().startsWith('manual-') && (
                                <span className="bg-purple-100 text-purple-900 font-bold text-[10px] px-1.5 py-0.5 rounded border border-purple-200 shrink-0">
                                  Fuera de Catálogo
                                </span>
                              )}
                              <p className="text-xs font-black text-slate-900 truncate">{item.productName}</p>
                            </div>
                            
                            <div className="flex items-center gap-1.5 mt-1">
                              <span className="text-[11px] font-bold text-slate-500 flex items-center gap-1">
                                <Tag size={12} className="text-amber-600" />
                                <span>{usesPackPricing ? 'Precio Paquete/Unit: $' : 'Precio Unitario: $'}</span>
                              </span>
                              <input
                                type="number"
                                min="0"
                                step="0.5"
                                value={item.unitPrice}
                                onChange={e => updateNewOrderItemPrice(item.id, parseFloat(e.target.value) || 0)}
                                className="w-24 px-2 py-0.5 bg-white border border-slate-300 rounded-lg text-xs font-mono font-black text-slate-900 outline-none focus:ring-1 focus:ring-emerald-500"
                              />
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                            <button
                              type="button"
                              onClick={() => updateNewOrderItemQty(item.id, -1)}
                              className="w-7 h-7 bg-white border border-slate-200 rounded-xl flex items-center justify-center font-black text-slate-700 hover:bg-slate-100 active:scale-95"
                            >
                              <Minus size={14} />
                            </button>
                            <span className="w-8 text-center text-xs font-black text-slate-900 font-mono">
                              {item.quantity}
                            </span>
                            <button
                              type="button"
                              onClick={() => updateNewOrderItemQty(item.id, 1)}
                              className="w-7 h-7 bg-white border border-slate-200 rounded-xl flex items-center justify-center font-black text-slate-700 hover:bg-slate-100 active:scale-95"
                            >
                              <Plus size={14} />
                            </button>

                            <span className="w-24 text-right text-xs font-black text-slate-900 font-mono">
                              ${itemSubtotal.toFixed(2)}
                            </span>

                            <button
                              type="button"
                              onClick={() => removeNewOrderItem(item.id)}
                              className="p-1.5 text-red-500 hover:bg-red-50 rounded-xl transition-colors ml-1"
                              title="Quitar prenda"
                            >
                              <Trash2 size={16} />
                            </button>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>

              {/* Abono inicial opcional */}
              <div className="space-y-1.5 bg-amber-50/60 border border-amber-200/80 p-3 rounded-2xl">
                <label className="text-xs font-black text-amber-900 uppercase tracking-wider block">
                  Abono Inicial del Cliente (Opcional):
                </label>
                <div className="relative">
                  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500 font-black">$</span>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={newOrderInitialAbono}
                    onChange={e => setNewOrderInitialAbono(e.target.value)}
                    placeholder="0.00"
                    className="w-full pl-8 pr-4 py-2 bg-white border border-amber-300 rounded-xl text-sm font-black text-slate-900 outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>
              </div>
            </div>

            {/* Totales y Botón Guardar */}
            <div className="border-t border-slate-100 pt-3 shrink-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <span className="text-[10px] font-black text-slate-400 uppercase block">Total Pedido:</span>
                {(() => {
                  const total = newOrderItems.reduce((sum, i) => sum + (Number(i.quantity || 1) * Number(i.unitPrice || 0)), 0)
                  const abono = parseFloat(newOrderInitialAbono) || 0
                  const resta = Math.max(0, total - abono)
                  return (
                    <div className="flex items-baseline gap-2">
                      <span className="text-xl font-black text-slate-900 font-mono">${total.toFixed(2)}</span>
                      {abono > 0 && (
                        <span className="text-xs font-bold text-slate-500">
                          (Abono: ${abono.toFixed(2)} | Resta: <strong className="text-red-600 font-mono">${resta.toFixed(2)}</strong>)
                        </span>
                      )}
                    </div>
                  )
                })()}
              </div>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={cancelCreateOrder}
                  disabled={isSaving}
                  className="px-4 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-2xl text-xs font-bold transition-all"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={saveNewOrder}
                  disabled={isSaving || newOrderItems.length === 0 || !newOrderClient.trim()}
                  className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-2xl text-xs font-black uppercase tracking-wider flex items-center gap-1.5 shadow-lg shadow-emerald-200 transition-all active:scale-95 disabled:opacity-50"
                >
                  <Check size={16} />
                  <span>{isSaving ? 'Creando...' : 'Crear Pedido'}</span>
                </button>
              </div>
            </div>
          </div>
        ) : (
          /* ======================================================== */
          /* VISTA 3: LISTADO PRINCIPAL DE PEDIDOS */
          /* ======================================================== */
          <div className="flex flex-col flex-1 overflow-hidden">
            {/* Header */}
            <div className="flex justify-between items-center border-b border-slate-100 pb-3 mb-4 shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="p-2.5 bg-amber-50 text-amber-600 rounded-2xl">
                  <ShoppingBag size={22} />
                </div>
                <div>
                  <h2 className="text-lg font-black text-slate-900 uppercase tracking-tight">Gestión de Pedidos & Apartados (Admin / Gerencia)</h2>
                  <p className="text-xs text-slate-500 font-medium">
                    {activeOrders.length} pedido{activeOrders.length !== 1 ? 's' : ''} activo{activeOrders.length !== 1 ? 's' : ''} reteniendo stock hasta liquidación total
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                {/* Botón para Crear / Agregar Pedido */}
                <button
                  type="button"
                  onClick={startCreateOrder}
                  className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-2xl text-xs font-black flex items-center gap-1.5 shadow-md shadow-emerald-200 transition-all active:scale-95 uppercase tracking-wider"
                  title="Crear nuevo pedido o apartado"
                >
                  <Plus size={16} />
                  <span className="hidden sm:inline">Nuevo Pedido</span>
                </button>

                <button onClick={onClose} className="p-2 text-slate-400 hover:text-slate-600 font-bold rounded-xl hover:bg-slate-100">
                  <X size={20} />
                </button>
              </div>
            </div>

            {/* 🔍 Buscador de pedidos por cliente, teléfono, folio o prenda */}
            {activeOrders.length > 0 && (
              <div className="relative mb-3">
                <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                <input
                  type="search"
                  aria-label="Buscar pedido por cliente, teléfono, folio o prenda"
                  placeholder="Buscar por cliente, teléfono, folio o prenda..."
                  value={orderSearch}
                  onChange={e => setOrderSearch(e.target.value)}
                  autoFocus
                  className="w-full pl-10 pr-10 py-3 bg-slate-50 border border-slate-200 rounded-2xl text-sm font-bold text-slate-900 outline-none focus:ring-2 focus:ring-indigo-500"
                />
                {orderSearch && (
                  <button
                    type="button"
                    onClick={() => setOrderSearch('')}
                    aria-label="Limpiar búsqueda"
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100"
                  >
                    <X size={16} />
                  </button>
                )}
                {orderSearch && (
                  <p className="text-[11px] font-bold text-slate-500 mt-1.5 px-1">
                    {visibleOrders.length} de {activeOrders.length} pedidos coinciden
                  </p>
                )}
              </div>
            )}

            {/* Content list */}
            {activeOrders.length === 0 ? (
              <div className="py-16 text-center text-slate-400 space-y-3 my-auto">
                <Package size={48} className="mx-auto text-slate-300 stroke-1" />
                <p className="font-extrabold text-sm uppercase tracking-wider text-slate-500">No hay pedidos pendientes ni apartados</p>
                <p className="text-xs text-slate-400 max-w-xs mx-auto">
                  Los pedidos creados por Gerencia/Admin o compras E-Commerce aparecerán aquí reservando inventario hasta su cobro 100%.
                </p>
                <button
                  type="button"
                  onClick={startCreateOrder}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-2xl text-xs font-black uppercase tracking-wider mt-3 shadow-md"
                >
                  <Plus size={15} />
                  <span>Crear Primer Pedido</span>
                </button>
              </div>
            ) : (
              <div className="overflow-y-auto space-y-4 pr-1 flex-1 custom-scrollbar">
                {visibleOrders.length === 0 && (
                  <p className="py-10 text-center text-sm font-bold text-slate-400">Ningún pedido coincide con "{orderSearch}"</p>
                )}
                {visibleOrders.map((order) => {
                  const folio = (order.id || '').replace('ticket-', '').slice(0, 8).toUpperCase()
                  const totalAmount = Number(order.total || 0)
                  const paidAmount = Number((order as any).paidAmount ?? (order as any).paid_amount ?? 0)
                  const pendingBalance = (order as any).pendingBalance !== undefined
                    ? Number((order as any).pendingBalance)
                    : ((order as any).pending_balance !== undefined
                      ? Number((order as any).pending_balance)
                      : Math.max(0, totalAmount - paidAmount))

                  // ⏱️ TIMEFRAME DE ALERTA: 5 DÍAS EXACTOS antes de detonar alerta de venta/apartado sin cobrar
                  const createdDate = new Date(order.createdAt || Date.now())
                  const diffHours = (Date.now() - createdDate.getTime()) / (1000 * 60 * 60)
                  const diffDays = diffHours / 24
                  const isOldUnpaidAlert = diffDays >= 5 && pendingBalance > 0

                  const currentStatus = order.status || 'pending_surtir'

                  return (
                    <div
                      key={order.id}
                      className={`bg-slate-50 border rounded-3xl p-4 sm:p-5 transition-all space-y-3 relative group ${
                        isOldUnpaidAlert ? 'border-red-400 bg-red-50/30 shadow-md' : 'border-slate-200 hover:border-indigo-300'
                      }`}
                    >
                      {/* ⚠️ ALERTA DE PEDIDO CON MÁS DE 5 DÍAS SIN LIQUIDAR */}
                      {isOldUnpaidAlert && (
                        <div className="bg-red-600 text-white font-black text-[10.5px] uppercase px-3.5 py-2 rounded-xl flex items-center justify-between animate-pulse shadow-md">
                          <span className="flex items-center gap-1.5">
                            <AlertTriangle size={16} className="text-amber-300 shrink-0" />
                            <span>⚠️ ALERTA: PEDIDO CON {Math.floor(diffDays)} DÍAS SIN LIQUIDAR (LÍMITE DE APARTADO: 5 DÍAS)</span>
                          </span>
                          <span className="font-mono font-black bg-red-700/60 px-2.5 py-0.5 rounded-lg">PENDIENTE: ${pendingBalance.toFixed(2)}</span>
                        </div>
                      )}

                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-200/80 pb-3">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="bg-slate-900 text-amber-300 font-mono font-black text-xs px-2.5 py-1 rounded-xl uppercase">
                            #{folio}
                          </span>
                          <span className="text-xs font-black text-slate-800 flex items-center gap-1">
                            <Clock size={13} className="text-slate-400" />
                            <span>{createdDate.toLocaleString('es-MX', { dateStyle: 'short', timeStyle: 'short' })}</span>
                            <span className="text-[10px] text-slate-400 font-medium">
                              ({diffDays >= 1 ? `hace ${Math.floor(diffDays)} día${Math.floor(diffDays) !== 1 ? 's' : ''}` : 'hoy'})
                            </span>
                          </span>
                        </div>

                        {/* Estado de Cobro (Abono Parcial vs Sin Pagos) */}
                        <div className="flex items-center gap-2">
                          {paidAmount > 0 ? (
                            <span className="bg-amber-100 text-amber-900 border border-amber-300 text-[10px] font-black px-2.5 py-1 rounded-full uppercase tracking-wider">
                              🟡 Abono: ${paidAmount.toFixed(2)} (Resta: ${pendingBalance.toFixed(2)})
                            </span>
                          ) : (
                            <span className="bg-red-100 text-red-800 border border-red-200 text-[10px] font-black px-2.5 py-1 rounded-full uppercase tracking-wider">
                              🔴 Sin Cobrar ($0.00)
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Customer Info & Notes */}
                      {order.notes && (
                        <div className="bg-white p-2.5 rounded-2xl border border-slate-200 text-xs font-semibold text-slate-700 flex items-center gap-2">
                          <User size={14} className="text-slate-400 shrink-0" />
                          <span className="truncate">{order.notes}</span>
                        </div>
                      )}

                      {/* 🔄 Flujo Cronológico de Entrega */}
                      <div>
                        <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1.5">
                          Flujo de Preparación y Entrega:
                        </p>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                          {statusWorkflow.map((st) => {
                            const isActive = currentStatus === st.id
                            const IconComponent = st.icon
                            return (
                              <button
                                key={st.id}
                                type="button"
                                onClick={() => handleUpdateStatus(order.id, st.id)}
                                disabled={updatingId === order.id}
                                className={`py-2 px-2 rounded-xl text-[10px] font-black uppercase flex items-center justify-center gap-1 border transition-all ${
                                  isActive
                                    ? `${st.color} shadow-sm ring-2 ring-indigo-500`
                                    : 'bg-white text-slate-500 border-slate-200 hover:bg-slate-100'
                                }`}
                              >
                                <IconComponent size={12} />
                                <span className="truncate">{st.label.split('. ')[1]}</span>
                              </button>
                            )
                          })}
                        </div>
                      </div>

                      {/* Items List */}
                      <div className="space-y-1.5 bg-white p-3 rounded-2xl border border-slate-100">
                        <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-1">Prendas Apartadas ({(order.items || []).length}):</p>
                        {(order.items || []).map((item, idx) => {
                          const itemSku = (item as any).sku || (item as any).barcode;
                          return (
                            <div key={idx} className="flex justify-between items-center text-xs font-bold text-slate-800 gap-2">
                              <div className="flex items-center gap-1.5 min-w-0">
                                {itemSku && (
                                  <span className="bg-amber-100 text-amber-900 font-mono font-black text-[10px] px-1 py-0.5 rounded border border-amber-300 shrink-0">
                                    SKU: {itemSku}
                                  </span>
                                )}
                                <span className="truncate">• {item.productName} ({item.quantity} {item.quantity === 1 ? 'pqt/pz' : 'pqts/pzs'})</span>
                              </div>
                              <span className="font-mono text-slate-900 shrink-0">${((Number(item.quantity) || 1) * Number(item.unitPrice || 0)).toFixed(2)}</span>
                            </div>
                          )
                        })}
                      </div>

                      {/* Total, Abonos & Action Buttons */}
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
                        <div>
                          <span className="text-[10px] font-black text-slate-400 uppercase block leading-none">Total Pedido / Restante:</span>
                          <div className="flex items-baseline gap-2">
                            <span className="text-2xl font-black text-slate-900 tracking-tight">${totalAmount.toFixed(2)}</span>
                            {pendingBalance > 0 && pendingBalance !== totalAmount && (
                              <span className="text-xs font-black text-red-600">Restante: ${pendingBalance.toFixed(2)}</span>
                            )}
                          </div>
                        </div>

                        <div className="flex gap-2 flex-wrap sm:flex-nowrap items-center">
                          {/* Botón Modificar Pedido */}
                          <button
                            type="button"
                            onClick={() => startEditOrder(order)}
                            className="px-3 py-2.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded-2xl text-xs font-black transition-all shadow-sm flex items-center gap-1.5 uppercase"
                            title="Modificar prendas, precio por paquete o cantidades"
                          >
                            <Pencil size={15} />
                            <span>Modificar</span>
                          </button>

                          {/* Registrar Abono / Pago Parcial */}
                          {pendingBalance > 0 && (
                            <button
                              onClick={() => handleRegisterAbono(order)}
                              className="px-3 py-2.5 bg-amber-400 hover:bg-amber-500 text-slate-950 rounded-2xl text-xs font-black transition-all shadow-sm flex items-center gap-1.5 uppercase"
                              title="Registrar Abono o Pago Parcial"
                            >
                              <CreditCard size={15} />
                              <span>Abono ($)</span>
                            </button>
                          )}

                          <button
                            onClick={() => handlePrintOrderTicket(order)}
                            className="p-2.5 bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 rounded-2xl text-xs font-bold transition-all shadow-sm"
                            title="Imprimir Ticket de Pedido"
                          >
                            <Printer size={16} />
                          </button>

                          {/* Botón Eliminar Pedido Definitivamente */}
                          <button
                            onClick={() => handleDeleteOrder(order)}
                            disabled={deletingId === order.id}
                            className="px-3 py-2.5 bg-red-50 hover:bg-red-100 text-red-600 border border-red-200 rounded-2xl text-xs font-black transition-all disabled:opacity-50 flex items-center gap-1 uppercase"
                            title="Eliminar pedido y devolver existencias"
                          >
                            <Trash2 size={15} />
                            <span className="hidden sm:inline">Eliminar</span>
                          </button>

                          <button
                            onClick={() => {
                              onCheckoutOrder(order)
                              onClose()
                            }}
                            className="flex-1 py-2.5 px-4 bg-emerald-600 hover:bg-emerald-700 text-white rounded-2xl font-black text-xs uppercase tracking-wider flex items-center justify-center gap-1.5 shadow-lg shadow-emerald-200 transition-all active:scale-95"
                          >
                            <DollarSign size={16} />
                            <span>Cobrar Total (${pendingBalance.toFixed(2)})</span>
                          </button>
                        </div>
                      </div>

                    </div>
                  )
                })}
              </div>
            )}
          </div>
        )}

      </div>

      {/* ======================================================== */}
      {/* MODAL SECUNDARIO: AGREGAR PRENDA FUERA DE CATÁLOGO */}
      {/* ======================================================== */}
      {manualModal.isOpen && (
        <div className="fixed inset-0 bg-slate-950/70 backdrop-blur-sm z-[10000] flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl shadow-2xl max-w-md w-full p-6 animate-scaleIn border border-slate-100">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 mb-4">
              <div>
                <h3 className="text-base font-black text-slate-900 uppercase flex items-center gap-2">
                  <Plus size={18} className="text-indigo-600" />
                  <span>Prenda Fuera de Catálogo</span>
                </h3>
                <p className="text-xs text-slate-500 font-medium">
                  Carga prendas especiales o no inventariadas al pedido
                </p>
              </div>
              <button
                type="button"
                onClick={() => setManualModal(prev => ({ ...prev, isOpen: false }))}
                className="p-1.5 text-slate-400 hover:text-slate-600 font-bold rounded-xl hover:bg-slate-100"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleAddManualItemSubmit} className="space-y-4">
              <div>
                <label className="text-xs font-black text-slate-700 uppercase tracking-wider block mb-1">
                  Nombre / Descripción de la Prenda *
                </label>
                <input
                  type="text"
                  required
                  value={manualModal.name}
                  onChange={e => setManualModal(prev => ({ ...prev, name: e.target.value }))}
                  placeholder="Ej: Vestido campesino floreado rojo"
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-xs font-bold text-slate-900 outline-none focus:ring-2 focus:ring-indigo-500"
                  autoFocus
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-black text-slate-700 uppercase tracking-wider block mb-1">
                    Precio ($) *
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    min="0.01"
                    required
                    value={manualModal.price}
                    onChange={e => setManualModal(prev => ({ ...prev, price: e.target.value }))}
                    placeholder="0.00"
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-xs font-mono font-black text-slate-900 outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
                <div>
                  <label className="text-xs font-black text-slate-700 uppercase tracking-wider block mb-1">
                    Cantidad
                  </label>
                  <input
                    type="number"
                    min="1"
                    value={manualModal.quantity}
                    onChange={e => setManualModal(prev => ({ ...prev, quantity: Math.max(1, parseInt(e.target.value) || 1) }))}
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-xs font-mono font-black text-slate-900 outline-none focus:ring-2 focus:ring-indigo-500 text-center"
                  />
                </div>
              </div>

              <div className="p-3 bg-amber-50/70 border border-amber-200/80 rounded-2xl space-y-2">
                <label className="flex items-start gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={manualModal.saveToCatalog}
                    onChange={e => setManualModal(prev => ({ ...prev, saveToCatalog: e.target.checked }))}
                    className="mt-1 rounded text-indigo-600 focus:ring-indigo-500 w-4 h-4"
                  />
                  <div>
                    <span className="text-xs font-black text-amber-950 block">
                      📦 Registrar permanentemente en el Catálogo de Productos
                    </span>
                    <span className="text-[11px] text-amber-800 font-medium block leading-snug">
                      Se guardará en la nube con existencias en cero para que puedas seguir vendiéndola y ajustarle inventario después.
                    </span>
                  </div>
                </label>

                {manualModal.saveToCatalog && (
                  <div className="pt-2 grid grid-cols-2 gap-2 border-t border-amber-200/60">
                    <div>
                      <label className="text-[10px] font-black text-amber-900 uppercase block mb-1">
                        Categoría
                      </label>
                      <input
                        type="text"
                        value={manualModal.category}
                        onChange={e => setManualModal(prev => ({ ...prev, category: e.target.value }))}
                        placeholder="Ej: Vestidos"
                        className="w-full px-2.5 py-1.5 bg-white border border-amber-200 rounded-xl text-xs font-bold text-slate-900 outline-none"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-black text-amber-900 uppercase block mb-1">
                        Código / SKU (opcional)
                      </label>
                      <input
                        type="text"
                        value={manualModal.barcode}
                        onChange={e => setManualModal(prev => ({ ...prev, barcode: e.target.value }))}
                        placeholder="Ej: VEST-01"
                        className="w-full px-2.5 py-1.5 bg-white border border-amber-200 rounded-xl text-xs font-mono font-bold text-slate-900 outline-none"
                      />
                    </div>
                  </div>
                )}
              </div>

              <div className="flex gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setManualModal(prev => ({ ...prev, isOpen: false }))}
                  className="flex-1 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs rounded-xl transition-colors"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-black text-xs uppercase rounded-xl shadow-lg shadow-indigo-100 transition-all flex items-center justify-center gap-1.5"
                >
                  <Plus size={15} />
                  <span>Agregar al Pedido</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
