/**
 * Reisbloc POS - Sistema POS Profesional
 * Copyright (C) 2026 Reisbloc POS
 * 
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU Affero General Public License as published
 * by the Free Software Foundation, either version 3 of the License, or
 * (at your option) any later version.
 * 
 * This program is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
 * GNU Affero General Public License for more details.
 */

// Servicio Supabase para operaciones de base de datos (PostgreSQL)
import { supabase } from '@/config/supabase'
import logger from '@/utils/logger'
import { withOrg } from '@/utils/queryHelpers'
import { getStoredToken } from './jwtService'
import { offlineStorage } from './offlineStorage'
import { imageCacheService } from './imageCacheService'
import { syncService } from './syncService'
import { isUuidIdentifier, normalizePublicTenantIdentifier } from './tenantValidation'
import { stripProductIdPostfix } from '@/utils/packPricing'
import { useAppStore } from '@/store/appStore'
import { isEffectivelyOnline, notifyNetworkDegraded } from '@/utils/network'
import {
  User,
  Device,
  Product,
  Order,
  Sale,
  DailyClose,
  AuditLog,
} from '@/types/index'

class SupabaseService {
  // Reintento simple para operaciones de red propensas a fallos transitorios
  private async withRetry<T>(operation: () => Promise<T>, retries = 2, delayMs = 200): Promise<T> {
    try {
      return await operation()
    } catch (error) {
      if (retries <= 0) throw error
      await new Promise(resolve => setTimeout(resolve, delayMs))
      return this.withRetry(operation, retries - 1, delayMs * 2)
    }
  }

  // Helper para claves de almacenamiento local aisladas por organización
  public getLocalOrdersKey(explicitOrgId?: string): string {
    const org = explicitOrgId || this.getCurrentOrgId()
    return org ? `local_pending_orders_${org}` : 'local_pending_orders'
  }

  public getCrmClientsKey(explicitOrgId?: string): string {
    const org = explicitOrgId || this.getCurrentOrgId()
    return org ? `cached_crm_clients_${org}` : 'cached_crm_clients'
  }

  // Helper para obtener el ID de organización actual
  public getCurrentOrgId(): string {
    // 1. Intentar obtener del store global en memoria (fuente de verdad inmediata)
    try {
      const storeState = useAppStore.getState()
      if (storeState?.currentUser?.organizationId) {
        return storeState.currentUser.organizationId
      }
    } catch (e) { /* ignore */ }

    // 2. Intentar obtener de los datos del token en memoria / storage autenticado
    const token = getStoredToken()
    if (token && token.organizationId) {
      return token.organizationId
    }

    logger.warn('supabase', '⚠️ No organization ID found in authenticated store or token')
    return ''
  }

  // ==================== USERS ====================

  async getUserByUsername(username: string): Promise<User | null> {
    try {
      const { data, error } = await supabase
        .from('users')
        .select('*')
        .eq('name', username) // Supabase uses 'name' column
        .maybeSingle()

      if (error) throw error
      // Map Supabase fields to TypeScript User type
      const user = data ? { ...data, username: data.name } : null
      return user as User
    } catch (error) {
      logger.error('supabase', 'Error getting user', error as any)
      return null
    }
  }

  async getUserById(userId: string): Promise<User | null> {
    try {
      const { data, error } = await supabase
        .from('users')
        .select('*')
        .or(`id.eq.${userId},auth_uid.eq.${userId}`)
        .maybeSingle()

      if (error) throw error
      // Map Supabase fields to TypeScript User type
      const user = data ? {
        ...data,
        username: data.name,
        organizationId: data.organization_id // ✅ MAPEO CRÍTICO
      } : null
      return user as User
    } catch (error) {
      logger.error('supabase', 'Error getting user by ID', error as any)
      return null
    }
  }

  async getAllUsers(): Promise<User[]> {
    return this.withRetry(async () => {
      // 📡 OFFLINE FIRST: Si no hay internet, devolver caché rápido
      if (!navigator.onLine) {
        console.log('📴 [Offline] Retornando usuarios de IndexedDB')
        return await offlineStorage.getUsers()
      }

      console.log('🔍 [Supabase] Obteniendo usuarios de la nube...')

      const { data, error } = await withOrg(
        supabase.from('users').select('*'),
        this.getCurrentOrgId()
      )
        .eq('active', true)
        .order('name', { ascending: true })

      if (error) throw error

      const users = (data || []).map((user: any) => ({
        ...user,
        username: user.name,
        organizationId: user.organization_id,
        createdAt: new Date(user.created_at)
      })) as User[]

      // 💾 Cachear silenciosamente en disco
      offlineStorage.saveUsers(users)
      return users
    }).catch(async error => {
      logger.warn('supabase', 'Fallo de red al obtener usuarios. Usando caché offline.', error)
      return await offlineStorage.getUsers()
    })
  }

  async createUser(user: Omit<User, 'id'>): Promise<string> {
    try {
      // Map TypeScript User fields to Supabase schema
      const { username, ...rest } = user as any
      const supabaseUser = { ...rest, name: username, username: username, organization_id: this.getCurrentOrgId() }

      if (!supabaseUser.organization_id) throw new Error('Organization ID required to create user')

      // Usar RPC segura para evitar problemas de RLS circular
      const { data, error } = await supabase.rpc('create_user_secure', {
        p_name: supabaseUser.name,
        p_username: supabaseUser.username,
        p_pin: supabaseUser.pin,
        p_role: supabaseUser.role,
        p_organization_id: supabaseUser.organization_id
      })

      if (error) throw error
      return data // RPC devuelve el UUID directamente
    } catch (error) {
      logger.error('supabase', 'Error creating user', error as any)
      throw error
    }
  }

  async inviteUser(email: string, role: string): Promise<{ success: boolean; message?: string; devLink?: string }> {
    try {
      // 1. Intentar obtener el token de acceso fresco directamente del cliente Supabase
      const { data: { session } } = await supabase.auth.getSession()
      let accessToken = session?.access_token

      // 2. Si no hay sesión activa en Supabase, hacer fallback al localStorage
      if (!accessToken) {
        const token = getStoredToken()
        if (token && token.accessToken) {
          accessToken = token.accessToken
        }
      }

      if (!accessToken) {
        throw new Error('No estás autenticado para realizar esta acción.')
      }

      const { data, error } = await supabase.functions.invoke('send-invitation', {
        body: { email, role },
        headers: {
          Authorization: `Bearer ${accessToken}`
        }
      })

      if (error) throw error
      return {
        success: true,
        message: data.message,
        devLink: data.dev_invite_link
      }
    } catch (error: any) {
      logger.error('supabase', 'Error inviting user', error as any)
      return { success: false, message: error.message }
    }
  }

  // ==================== AUDIT LOGS ====================

  async createAuditLog(log: Omit<AuditLog, 'id' | 'timestamp'>): Promise<void> {
    try {
      const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

      // Validar user_id (debe ser UUID válido existente o null para evitar violación FK)
      let finalUserId: string | null = log.userId
      if (!finalUserId || !uuidRegex.test(finalUserId)) {
        const storeUser = useAppStore.getState().currentUser?.id
        if (storeUser && uuidRegex.test(storeUser)) {
          finalUserId = storeUser
        } else {
          finalUserId = null
        }
      }

      // Validar entity_id
      let finalEntityId = log.entityId
      let finalDetails = log.details || ''
      if (finalEntityId && !uuidRegex.test(finalEntityId)) {
        finalDetails = `${finalDetails ? finalDetails + ' | ' : ''}Original Entity ID: ${finalEntityId}`
        finalEntityId = undefined as any
      }

      // Validar organization_id
      const finalOrgId = this.getCurrentOrgId()
      if (!finalOrgId || !uuidRegex.test(finalOrgId)) {
        logger.warn('supabase', '⚠️ No valid organization ID available for audit log; skipping insert')
        return
      }

      const { error } = await supabase
        .from('audit_logs')
        .insert({
          user_id: finalUserId,
          action: log.action,
          entity_type: log.entityType,
          entity_id: finalEntityId || null,
          old_value: log.oldValue,
          new_value: log.newValue,
          changes: { old_value: log.oldValue, new_value: log.newValue, details: finalDetails || null },
          ip_address: log.ipAddress,
          device_id: log.deviceId,
          details: finalDetails || null,
          location: log.location,
          session_type: log.sessionType,
          organization_id: finalOrgId
        })

      if (error) throw error
    } catch (error) {
      logger.warn('supabase', 'Soporte silencioso en audit log:', error as any)
    }

  }

  async getAuditLogs(limit = 100): Promise<AuditLog[]> {
    return this.withRetry(async () => {
      const { data, error } = await withOrg(
        supabase.from('audit_logs').select('*'),
        this.getCurrentOrgId()
      )
        .order('created_at', { ascending: false })
        .limit(limit)

      if (error) throw error
      return (data || []).map((log: any) => ({
        id: log.id,
        userId: log.user_id,
        action: log.action,
        entityType: log.entity_type,
        entityId: log.entity_id,
        oldValue: log.old_value,
        newValue: log.new_value,
        ipAddress: log.ip_address,
        deviceId: log.device_id,
        location: log.location,
        sessionType: log.session_type,
        timestamp: new Date(log.created_at)
      })) as AuditLog[]
    }).catch(error => {
      logger.error('supabase', 'Error getting audit logs', error as any)
      return []
    })
  }

  async updateUser(userId: string, updates: Partial<User>): Promise<void> {
    try {
      // Map TypeScript User fields to Supabase schema
      const { username, avatarUrl, pin, ...rest } = updates as any
      const supabaseUpdates: any = { ...rest }

      if (username) {
        supabaseUpdates.username = username
        if (!supabaseUpdates.name) {
          supabaseUpdates.name = username
        }
      }

      // Sanitizar PIN: Solo adjuntar si viene con un valor string no vacío
      if (pin !== undefined && pin !== null) {
        const trimmed = typeof pin === 'string' ? pin.trim() : String(pin).trim()
        if (trimmed !== '') {
          supabaseUpdates.pin = trimmed
        }
      }

      // Forzar mapeo de avatarUrl -> avatar_url
      if (avatarUrl || updates.avatar_url) {
        supabaseUpdates.avatar_url = avatarUrl || updates.avatar_url
        delete supabaseUpdates.avatarUrl
      }

      // Proteger llaves primarias y de organización
      delete supabaseUpdates.id
      delete supabaseUpdates.organizationId
      delete supabaseUpdates.createdAt
      delete supabaseUpdates.created_at

      let { error } = await supabase
        .from('users')
        .update(supabaseUpdates)
        .eq('id', userId)

      // 🛡️ Fallback defensivo: si la columna 'pin' no existe en la base de datos (PostgREST PGRST204)
      if (error && (error.code === 'PGRST204' || (error.message && error.message.includes('pin'))) && 'pin' in supabaseUpdates) {
        logger.warn('supabase', 'Columna pin no existe en la tabla users. Reintentando actualización omitiendo pin.')
        const updatesWithoutPin = { ...supabaseUpdates }
        delete updatesWithoutPin.pin
        const retryResult = await supabase
          .from('users')
          .update(updatesWithoutPin)
          .eq('id', userId)
        error = retryResult.error
      }

      if (error) throw error
    } catch (error) {
      logger.error('supabase', 'Error updating user', error as any)
      throw error
    }
  }

  async deleteUser(userId: string): Promise<void> {
    try {
      // Soft delete - marcar como inactivo y remover PIN de acceso
      const orgId = this.getCurrentOrgId()
      let query = supabase
        .from('users')
        .update({ active: false, pin: null })
        .eq('id', userId)

      if (orgId) {
        query = query.eq('organization_id', orgId)
      }

      let { error } = await query

      // Fallback defensivo si la columna 'pin' no existe en la base de datos
      if (error && (error.code === 'PGRST204' || (error.message && error.message.includes('pin')))) {
        let retryQuery = supabase
          .from('users')
          .update({ active: false })
          .eq('id', userId)
        if (orgId) {
          retryQuery = retryQuery.eq('organization_id', orgId)
        }
        const retryResult = await retryQuery
        error = retryResult.error
      }

      if (error) throw error
    } catch (error) {
      logger.error('supabase', 'Error deleting user', error as any)
      throw error
    }
  }

  // ==================== DEVICES ====================

  // Helper público para mapear snake_case (DB) a camelCase (Frontend)
  private mapDeviceFromDB(d: any): Device {
    return {
      id: d.id,
      userId: d.user_id,
      userName: d.userInfo?.username || d.userInfo?.name || 'Desconocido',
      macAddress: d.mac_address,
      deviceName: d.device_name,
      network: d.network || d.network_type,
      os: d.os,
      browser: d.browser,
      deviceType: d.device_type,
      fingerprint: d.fingerprint,
      registeredAt: new Date((d as any).registered_at || (d as any).created_at),
      lastAccess: new Date((d as any).last_access || (d as any).last_seen),
      isApproved: d.status === 'approved' || d.is_approved === true,
      isRejected: d.status === 'rejected',
    } as Device
  }

  async getAllDevices(): Promise<Device[]> {
    try {
      const { data, error } = await withOrg(
        supabase.from('devices').select('*, userInfo:users!devices_user_id_fkey(username, name)'),
        this.getCurrentOrgId()
      )

      if (error) throw error

      console.log('🔍 [Supabase] Devices raw:', data)

      // Mapear snake_case a camelCase
      return (data || []).map((d: any) => this.mapDeviceFromDB(d))
    } catch (error) {
      logger.error('supabase', 'Error getting all devices', error as any)
      return []
    }
  }

  async registerDevice(device: Omit<Device, 'id'>): Promise<string> {
    try {
      // Mapear camelCase a snake_case para PostgreSQL
      const deviceData = {
        user_id: device.userId,
        mac_address: device.macAddress,
        device_name: device.deviceName,
        device_type: device.deviceType,
        network: device.network,
        network_type: device.network,
        os: device.os,
        browser: device.browser,
        fingerprint: device.fingerprint,
        status: 'pending',
        registered_at: device.registeredAt?.toISOString() || new Date().toISOString(),
        last_access: device.lastAccess?.toISOString() || new Date().toISOString(),
        last_seen: new Date().toISOString(),
        organization_id: this.getCurrentOrgId() // Importante para admin manual
      }

      // Usar UPSERT para evitar errores de duplicado
      const { data, error } = await supabase
        .from('devices')
        .upsert([deviceData], { onConflict: 'mac_address' })
        .select('id')
        .single()

      if (error) throw error
      return data.id
    } catch (error) {
      logger.error('supabase', 'Error registering device', error as any)
      throw error
    }
  }

  async getDevicesByUser(userId: string): Promise<Device[]> {
    try {
      const { data, error } = await supabase
        .from('devices')
        .select('*')
        .eq('user_id', userId)
        .eq('organization_id', this.getCurrentOrgId())

      if (error) throw error

      // Mapear snake_case a camelCase
      return (data || []).map(d => this.mapDeviceFromDB(d))
    } catch (error) {
      logger.error('supabase', 'Error getting devices', error as any)
      return []
    }
  }

  async getDeviceByFingerprint(fingerprint: string, orgId?: string): Promise<Device | null> {
    try {
      const targetOrgId = orgId || this.getCurrentOrgId()
      const { data, error } = await supabase
        .from('devices')
        .select('*, userInfo:users!devices_user_id_fkey(username, name)')
        .eq('fingerprint', fingerprint)
        .eq('organization_id', targetOrgId)
        .maybeSingle()

      if (error) throw error
      if (!data) return null

      return this.mapDeviceFromDB(data)
    } catch (error) {
      logger.error('supabase', 'Error getting device by fingerprint', error as any)
      return null
    }
  }

  async getDeviceById(deviceId: string): Promise<Device | null> {
    try {
      const { data, error } = await supabase
        .from('devices')
        .select('*')
        .eq('id', deviceId)
        .single()

      if (error) throw error
      return this.mapDeviceFromDB(data)
    } catch (error) {
      logger.error('supabase', 'Error getting device', error as any)
      return null
    }
  }

  async updateDevice(deviceId: string, updates: Partial<Device>): Promise<void> {
    try {
      // Mapear camelCase a snake_case
      const updateData: any = {}
      if (updates.userId) updateData.user_id = updates.userId
      if (updates.macAddress) updateData.mac_address = updates.macAddress
      if (updates.deviceName) updateData.device_name = updates.deviceName
      if (updates.network) updateData.network = updates.network
      if (updates.os) updateData.os = updates.os
      if (updates.browser) updateData.browser = updates.browser
      if (updates.deviceType) updateData.device_type = updates.deviceType
      if (updates.fingerprint) updateData.fingerprint = updates.fingerprint
      if (updates.lastAccess) updateData.last_access = updates.lastAccess.toISOString()

      updateData.last_seen = new Date().toISOString()

      const { error } = await supabase
        .from('devices')
        .update(updateData)
        .eq('id', deviceId)

      if (error) throw error
    } catch (error) {
      logger.error('supabase', 'Error updating device', error as any)
      throw error
    }
  }

  async approveDevice(deviceId: string): Promise<void> {
    try {
      const { error } = await supabase
        .from('devices')
        .update({
          status: 'approved',
          approved_at: new Date().toISOString()
        })
        .eq('id', deviceId)

      if (error) throw error
    } catch (error) {
      logger.error('supabase', 'Error approving device', error as any)
      throw error
    }
  }

  async revokeDevice(deviceId: string): Promise<void> {
    try {
      const { error } = await supabase
        .from('devices')
        .update({
          status: 'rejected'
        })
        .eq('id', deviceId)

      if (error) throw error
    } catch (error) {
      logger.error('supabase', 'Error revoking device', error as any)
      throw error
    }
  }

  async deleteDevice(deviceId: string): Promise<void> {
    try {
      const { error } = await supabase
        .from('devices')
        .delete()
        .eq('id', deviceId)

      if (error) throw error
    } catch (error) {
      logger.error('supabase', 'Error deleting device', error as any)
      throw error
    }
  }

  // ==================== PRODUCTS ====================

  async getProducts(orgId?: string): Promise<Product[]> {
    return this.getAllProducts(orgId)
  }

  async getAllProducts(orgId?: string): Promise<Product[]> {
    return this.withRetry(async () => {
      // 📡 OFFLINE FIRST: Si no hay internet, devolver caché rápido
      if (!navigator.onLine) {
        console.log('📴 [Offline] Retornando productos de IndexedDB')
        return await offlineStorage.getProducts(orgId)
      }

      // ⛑️ FIX EGRESS: throttle del catálogo. Si los datos locales tienen menos
      // de 5 minutos, no re-descargamos la tabla completa de nuevo.
      const CATALOG_REFETCH_MIN_MS = 5 * 60 * 1000
      // 🏷️ Multi-tenant: el orgId explícito (páginas de marca públicas) tiene prioridad
      // sobre getCurrentOrgId(), que puede ser NULL cuando nadie está autenticado.
      const targetOrgId = (orgId && orgId.trim() !== '') ? orgId.trim() : this.getCurrentOrgId()
      const throttleOrgId = targetOrgId
      const throttleKey = `last_products_fetch_ms${throttleOrgId ? `_${throttleOrgId}` : ''}`
      const lastCatalogFetch = Number(localStorage.getItem(throttleKey) || 0)
      if (Date.now() - lastCatalogFetch < CATALOG_REFETCH_MIN_MS) {
        const freshEnough = await offlineStorage.getProducts(throttleOrgId)
        if (freshEnough && freshEnough.length > 0) {
          console.log('📦 [Supabase] Catálogo reciente en caché (< 5 min), omitiendo refetch')
          return freshEnough
        }
      }

      console.log('🔍 [Supabase] Obteniendo productos de la red...')
      const { data, error } = await withOrg(
        supabase.from('products').select('*'),
        targetOrgId
      )
        .order('category', { ascending: true })
        .order('name', { ascending: true })

      if (error) throw error

      // ⛑️ FIX EGRESS: registrar timestamp de éxito solo tras un fetch real
      localStorage.setItem(throttleKey, String(Date.now()))

      // Filter in memory to show active/available products
      const products = (data || []).map((p: any) => ({
        ...p,
        imageUrl: p.image || p.imageUrl,
        active: p.available ?? p.active ?? true,
        currentStock: p.current_stock,
        minimumStock: p.minimum_stock,
        hasInventory: p.has_inventory,
        createdAt: new Date(p.created_at)
      })) as Product[]

      // 💾 Guardar una copia fresca para uso offline
      offlineStorage.saveProducts(products)
      return products
    }).catch(async error => {
      logger.warn('supabase', 'Fallo al descargar productos. Usando caché offline.', error)
      return await offlineStorage.getProducts(orgId)
    })
  }

  async getProductById(productId: string): Promise<Product | null> {
    try {
      const { data, error } = await supabase
        .from('products')
        .select('*')
        .eq('id', productId)
        .single()

      if (error) throw error
      return data as Product
    } catch (error) {
      logger.error('supabase', 'Error getting product', error as any)
      return null
    }
  }

  async createProduct(product: Omit<Product, 'id'>): Promise<string> {
    try {
      const payload: any = { ...product }
      // Map active to available for Supabase schema
      if ('active' in product) {
        payload.available = product.active
        delete payload.active
      }
      // Map inventory fields to snake_case
      if ('currentStock' in product) {
        payload.current_stock = product.currentStock
        delete payload.currentStock
      }
      if ('hasInventory' in product) {
        payload.has_inventory = product.hasInventory
        delete payload.hasInventory
      }
      if ('minimumStock' in product) {
        payload.minimum_stock = product.minimumStock
        delete payload.minimumStock
      }

      // Ensure barcode, sku, image are included (they are already snake_case or match)
      // Remove any timestamp fields if present in incoming object
      delete payload.id
      delete payload.createdAt
      delete payload.updated_at
      delete payload.created_at

      payload.organization_id = this.getCurrentOrgId()

      const { data, error } = await supabase
        .from('products')
        .insert([payload])
        .select('id')
        .single()

      if (error) throw error
      return data.id
    } catch (error) {
      logger.error('supabase', 'Error creating product', error as any)
      throw error
    }
  }

  async updateProduct(productId: string, updates: Partial<Product>): Promise<void> {
    try {
      const payload: any = { ...updates }
      // Map active to available for Supabase schema
      if ('active' in updates) {
        payload.available = updates.active
        delete payload.active
      }
      // Map inventory fields to snake_case
      if ('currentStock' in updates) {
        payload.current_stock = updates.currentStock
        delete payload.currentStock
      }
      if ('hasInventory' in updates) {
        payload.has_inventory = updates.hasInventory
        delete payload.hasInventory
      }
      if ('minimumStock' in updates) {
        payload.minimum_stock = updates.minimumStock
        delete payload.minimumStock
      }

      // Supabase managed timestamps & frontend-only ids
      delete payload.id
      delete payload.createdAt
      delete payload.updated_at
      delete payload.created_at
      if ('updatedAt' in payload) delete payload.updatedAt

      const { error } = await supabase
        .from('products')
        .update(payload)
        .eq('id', productId)
        .eq('organization_id', this.getCurrentOrgId())

      if (error) throw error
    } catch (error) {
      logger.error('supabase', 'Error updating product', error as any)
      throw error
    }
  }

  async updateProductStockBatch(updates: { productId: string; quantity: number }[]): Promise<void> {
    if (!updates.length) return

    try {
      // Usar RPC para actualización atómica y eficiente (definida en DB)
      const { error } = await supabase.rpc('update_stock_batch', { updates })

      if (error) throw error
    } catch (error) {
      logger.error('supabase', 'Error updating stock batch', error as any)
    }
  }

  async deleteProduct(productId: string): Promise<void> {
    try {
      // Soft delete - marcar como no disponible
      const { error } = await supabase
        .from('products')
        .update({ available: false })
        .eq('id', productId)
        .eq('organization_id', this.getCurrentOrgId())

      if (error) throw error
    } catch (error) {
      logger.error('supabase', 'Error deleting product', error as any)
      throw error
    }
  }

  // ==================== ORDERS ====================

  private normalizeOrderStatus(status: any): string | undefined {
    if (!status) return undefined
    const allowed = [
      'pending', 'sent', 'preparing', 'ready', 'served', 'completed', 'cancelled', 'paid', 'open',
      'apartado', 'pending_surtir', 'listo_entrega', 'pendiente_entrega', 'entregado'
    ]
    return allowed.includes(status) ? status : 'pending'
  }

  private normalizeOrderItems(items: any[]): any[] {
    if (!Array.isArray(items)) return []
    return items.map(item => ({
      ...item,
      addedAt: item.addedAt instanceof Date ? item.addedAt.toISOString() : item.addedAt,
      deletedAt: item.deletedAt instanceof Date ? item.deletedAt.toISOString() : item.deletedAt,
    }))
  }

  private buildOrderPayload(order: Partial<Order> & Record<string, any>, isUpdate: boolean = false) {
    const payload: any = {}

    // En updates parciales, solo asignar table_number si viene especificado
    if ('tableNumber' in order || 'table_number' in order || !isUpdate) {
      const rawTableNum = Number((order as any).table_number ?? order.tableNumber)
      payload.table_number = (!isNaN(rawTableNum) && rawTableNum > 0) ? rawTableNum : 1
    }

    if ('waiterId' in order || 'waiter_id' in order) {
      payload.waiter_id = (order as any).waiter_id ?? (order as any).waiterId
    }

    const createdBy = (order as any).created_by ?? (order as any).createdBy
    if (createdBy) {
      const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(createdBy))
      if (isUuid) {
        payload.created_by = createdBy
      }
    }

    const orgId = (order as any).organization_id ?? (order as any).organizationId ?? this.getCurrentOrgId()
    if (orgId) {
      payload.organization_id = orgId
    }

    if ('status' in order) {
      payload.status = this.normalizeOrderStatus((order as any).status)
    }

    if ('notes' in order && order.notes !== undefined) {
      payload.notes = order.notes
    }

    if ('createdAt' in order || 'created_at' in order) {
      const rawDate = (order as any).created_at ?? order.createdAt
      payload.created_at = rawDate instanceof Date ? rawDate.toISOString() : rawDate
    }

    if ('sentToKitchenAt' in order || 'sent_to_kitchen_at' in order) {
      const rawDate = (order as any).sent_to_kitchen_at ?? (order as any).sentToKitchenAt
      payload.sent_to_kitchen_at = rawDate instanceof Date ? rawDate.toISOString() : rawDate
    }

    if ('completedAt' in order || 'completed_at' in order) {
      const rawDate = (order as any).completed_at ?? (order as any).completedAt
      payload.completed_at = rawDate instanceof Date ? rawDate.toISOString() : rawDate
    }

    if ('items' in order) {
      payload.items = this.normalizeOrderItems(order.items as any[])
    }

    if ('tipAmount' in order || 'tip_amount' in order) {
      payload.tip_amount = (order as any).tip_amount ?? (order as any).tipAmount ?? 0
    }
    if ('tipPercentage' in order || 'tip_percentage' in order) {
      payload.tip_percentage = (order as any).tip_percentage ?? (order as any).tipPercentage ?? 0
    }
    if ('paymentMethod' in order || 'payment_method' in order) {
      payload.payment_method = (order as any).payment_method ?? (order as any).paymentMethod
    }

    const calculatedSubtotal = Array.isArray(payload.items)
      ? payload.items.reduce((sum: number, item: any) => sum + (item.unitPrice || 0) * (item.quantity || 0), 0)
      : 0

    if (!isUpdate) {
      payload.subtotal = (order as any).subtotal ?? calculatedSubtotal
      payload.total = (order as any).total ?? ((payload.subtotal ?? calculatedSubtotal) + (payload.tip_amount || 0))
    } else {
      if ('subtotal' in order) payload.subtotal = order.subtotal
      if ('total' in order) payload.total = order.total
    }

    if ('paidAmount' in order || 'paid_amount' in order) {
      payload.paid_amount = Number((order as any).paid_amount ?? (order as any).paidAmount ?? 0)
    }
    if ('pendingBalance' in order || 'pending_balance' in order) {
      payload.pending_balance = Number((order as any).pending_balance ?? (order as any).pendingBalance ?? 0)
    }
    if ('paymentStatus' in order || 'payment_status' in order) {
      payload.payment_status = (order as any).payment_status ?? (order as any).paymentStatus ?? 'unpaid'
    }
    if ('isPaid' in order || 'is_paid' in order) {
      payload.is_paid = Boolean((order as any).is_paid ?? (order as any).isPaid)
    }

    return payload
  }

  async getOrdersByStatus(status: Order['status']): Promise<Order[]> {
    return this.withRetry(async () => {
      const { data, error } = await withOrg(
        supabase.from('orders').select('*'),
        this.getCurrentOrgId()
      )
        .eq('status', status)
        .order('created_at', { ascending: false })

      if (error) throw error
      // Normalizar table_number (Caja / Terminal)
      return (data || []).map((o: any) => ({
        ...o,
        tableNumber: o.table_number ?? o.tableNumber ?? 0,
      })) as Order[]
    }).catch(error => {
      logger.error('supabase', 'Error getting orders by status', error as any)
      return []
    })
  }

  private isSyncingOfflineOrders = false

  async syncOfflineLocalOrdersToRemote(): Promise<void> {
    if (this.isSyncingOfflineOrders) return
    try {
      const currentOrgId = this.getCurrentOrgId()
      if (!currentOrgId || !navigator.onLine) return

      const ordersKey = this.getLocalOrdersKey(currentOrgId)
      const localOrders: any[] = JSON.parse(localStorage.getItem(ordersKey) || '[]')
      if (localOrders.length === 0) return

      const unsynced = localOrders.filter(o => typeof o.id === 'string' && o.id.startsWith('ord-') && o.status !== 'cancelled' && (o.syncAttempts || 0) < 3)
      if (unsynced.length === 0) return

      this.isSyncingOfflineOrders = true
      logger.info('supabase', `🔄 Intentando sincronizar ${unsynced.length} pedidos locales a Supabase...`)

      for (const order of unsynced) {
        try {
          if (order.organizationId && order.organizationId !== currentOrgId) {
            order.syncAttempts = 99
            continue
          }

          order.syncAttempts = (order.syncAttempts || 0) + 1

          const payload = this.buildOrderPayload(order)
          payload.organization_id = currentOrgId

          delete payload.id
          delete payload.paidAmount
          delete payload.pendingBalance
          delete payload.paymentStatus
          delete payload.isPaid

          const { data, error } = await supabase.from('orders').insert([payload]).select('id').single()
          if (!error && data) {
            const existing = JSON.parse(localStorage.getItem(ordersKey) || '[]')
            const updated = existing.map((o: any) => o.id === order.id ? { ...o, id: data.id, organizationId: currentOrgId } : o)
            localStorage.setItem(ordersKey, JSON.stringify(updated))
            logger.info('supabase', `⚡ Pedido local #${order.id} sincronizado exitosamente a Supabase remoto como #${data.id}`)
          } else if (error) {
            logger.warn('supabase', `⚠️ Fallo sincronización de pedido ${order.id}:`, error.message)
            if (error.code === '42501' || (error as any).status === 403) {
              order.syncAttempts = 99
            }
          }
        } catch (e) {
          order.syncAttempts = (order.syncAttempts || 0) + 1
        }
      }

      try {
        const existing = JSON.parse(localStorage.getItem(ordersKey) || '[]')
        const updated = existing.map((o: any) => {
          const matched = unsynced.find(u => u.id === o.id)
          return matched ? { ...o, syncAttempts: matched.syncAttempts } : o
        })
        localStorage.setItem(ordersKey, JSON.stringify(updated))
      } catch (e) { /* ignore */ }

    } catch (e) { /* ignore */ } finally {
      this.isSyncingOfflineOrders = false
    }
  }

  async getActiveOrders(): Promise<Order[]> {
    this.syncOfflineLocalOrdersToRemote().catch(console.error)

    return this.withRetry(async () => {
      logger.info('supabase', '🔍 Getting active orders...')
      const currentOrgId = this.getCurrentOrgId()
      const ACTIVE_ORDER_STATUSES = ['sent', 'preparing', 'ready', 'served', 'pending', 'apartado', 'pending_surtir', 'listo_entrega', 'pendiente_entrega', 'entregado']

      const { data, error } = await withOrg(
        supabase.from('orders').select('*'),
        currentOrgId
      )
        .in('status', ACTIVE_ORDER_STATUSES)
        .order('created_at', { ascending: false })

      if (error) {
        logger.warn('supabase', 'Error query active orders:', error.message)
      }

      const normalizedRemote = (data || []).map((o: any) => {
        const total = Number(o.total || 0)
        const paid = Number(o.paid_amount ?? o.paidAmount ?? 0)
        const pending = Number(o.pending_balance ?? o.pendingBalance ?? Math.max(0, total - paid))
        const pStatus = o.payment_status ?? o.paymentStatus ?? (pending === 0 && total > 0 ? 'paid' : (paid > 0 ? 'partial' : 'unpaid'))
        const isPaid = Boolean(o.is_paid ?? o.isPaid ?? (pending === 0 && total > 0))

        return {
          ...o,
          tableNumber: o.table_number ?? o.tableNumber ?? 0,
          createdAt: o.created_at || o.createdAt || new Date(),
          paidAmount: paid,
          paid_amount: paid,
          pendingBalance: pending,
          pending_balance: pending,
          paymentStatus: pStatus,
          payment_status: pStatus,
          isPaid: isPaid,
          is_paid: isPaid
        }
      })

      // Merge con órdenes respaldadas en caché local aisladas por organización
      let localOrders: any[] = []
      try {
        const ordersKey = this.getLocalOrdersKey(currentOrgId)
        localOrders = JSON.parse(localStorage.getItem(ordersKey) || '[]')
      } catch (e) { /* ignore */ }

      const remoteIds = new Set(normalizedRemote.map((o: any) => o.id))
      // 🛡️ FILTRO ESTRICTO: Solo incluir órdenes locales con status activo y que no estén ya en remoto
      const validLocal = localOrders.filter((l: any) => 
        ACTIVE_ORDER_STATUSES.includes(l.status) &&
        !remoteIds.has(l.id) && 
        (!l.organizationId || !currentOrgId || l.organizationId === currentOrgId)
      ).map((l: any) => {
        const total = Number(l.total || 0)
        const paid = Number(l.paid_amount ?? l.paidAmount ?? 0)
        const pending = Number(l.pending_balance ?? l.pendingBalance ?? Math.max(0, total - paid))
        const pStatus = l.payment_status ?? l.paymentStatus ?? (pending === 0 && total > 0 ? 'paid' : (paid > 0 ? 'partial' : 'unpaid'))
        const isPaid = Boolean(l.is_paid ?? l.isPaid ?? (pending === 0 && total > 0))
        return {
          ...l,
          tableNumber: l.table_number ?? l.tableNumber ?? 0,
          createdAt: l.created_at || l.createdAt || new Date(),
          paidAmount: paid,
          paid_amount: paid,
          pendingBalance: pending,
          pending_balance: pending,
          paymentStatus: pStatus,
          payment_status: pStatus,
          isPaid: isPaid,
          is_paid: isPaid
        }
      })

      const allOrders = [...validLocal, ...normalizedRemote].filter((ord: any) => {
        const fullyPaid = Boolean(ord.isPaid || ord.paymentStatus === 'paid' || (Number(ord.total || 0) > 0 && Number(ord.pendingBalance ?? 0) <= 0))
        if (ord.status === 'entregado' && fullyPaid) return false
        return true
      })
      logger.info('supabase', `✅ Found ${allOrders.length} active pending/apartado orders`)
      return allOrders as Order[]
    }).catch(error => {
      logger.error('supabase', 'Error getting active orders', error as any)
      try {
        const currentOrgId = this.getCurrentOrgId()
        const ordersKey = this.getLocalOrdersKey(currentOrgId)
        const local = JSON.parse(localStorage.getItem(ordersKey) || '[]')
        const ACTIVE_ORDER_STATUSES = ['sent', 'preparing', 'ready', 'served', 'pending', 'apartado', 'pending_surtir', 'listo_entrega', 'pendiente_entrega', 'entregado']
        return local.filter((l: any) => 
          ACTIVE_ORDER_STATUSES.includes(l.status) &&
          (!l.organizationId || !currentOrgId || l.organizationId === currentOrgId)
        ).map((l: any) => {
          const total = Number(l.total || 0)
          const paid = Number(l.paid_amount ?? l.paidAmount ?? 0)
          const pending = Number(l.pending_balance ?? l.pendingBalance ?? Math.max(0, total - paid))
          return {
            ...l,
            tableNumber: l.table_number ?? l.tableNumber ?? 0,
            createdAt: l.created_at || l.createdAt || new Date(),
            paidAmount: paid,
            paid_amount: paid,
            pendingBalance: pending,
            pending_balance: pending,
            paymentStatus: l.payment_status ?? l.paymentStatus ?? (pending === 0 && total > 0 ? 'paid' : (paid > 0 ? 'partial' : 'unpaid')),
            isPaid: Boolean(l.is_paid ?? l.isPaid ?? (pending === 0 && total > 0))
          }
        }) as Order[]
      } catch (e) {
        return []
      }
    })
  }

  async getOrderById(orderId: string): Promise<Order | null> {
    try {
      const { data, error } = await supabase
        .from('orders')
        .select('*')
        .eq('id', orderId)
        .single()

      if (error) throw error
      if (!data) return null
      const total = Number(data.total || 0)
      const paid = Number(data.paid_amount ?? data.paidAmount ?? 0)
      const pending = Number(data.pending_balance ?? data.pendingBalance ?? Math.max(0, total - paid))
      return {
        ...data,
        tableNumber: data.table_number ?? data.tableNumber ?? 0,
        createdAt: data.created_at || data.createdAt || new Date(),
        paidAmount: paid,
        paid_amount: paid,
        pendingBalance: pending,
        pending_balance: pending,
        paymentStatus: data.payment_status ?? data.paymentStatus ?? (pending === 0 && total > 0 ? 'paid' : (paid > 0 ? 'partial' : 'unpaid')),
        isPaid: Boolean(data.is_paid ?? data.isPaid ?? (pending === 0 && total > 0))
      } as Order
    } catch (error) {
      logger.error('supabase', 'Error getting order', error as any)
      return null
    }
  }

  async createOrder(order: Omit<Order, 'id'>): Promise<string> {
    try {
      const orgId = (order as any).organizationId || (order as any).organization_id || this.getCurrentOrgId()
      if (!orgId) {
        throw new Error('Organization ID requerido para crear pedido')
      }
      const payload = this.buildOrderPayload({ ...order, createdAt: (order as any).createdAt || new Date() })
      payload.organization_id = orgId

      // Asegurar que solo campos soportados por la DB se envíen a Supabase
      delete payload.paidAmount
      delete payload.pendingBalance
      delete payload.paymentStatus
      delete payload.isPaid

      // 📡 OFFLINE / RLS FAILSAFE
      if (!navigator.onLine) {
        const fauxId = `ord-${Date.now()}`
        this.saveLocalPendingOrder({ ...order, id: fauxId, organizationId: orgId, status: order.status || 'pending_surtir' })
        return fauxId
      }

      const { data, error } = await supabase
        .from('orders')
        .insert([payload])
        .select('id')
        .single()

      if (error) {
        logger.warn('supabase', '⚠️ RLS/DB Warning en inserción de orden, usando fallback local respaldado:', error.message)
        const fallbackId = `ord-${Date.now()}`
        this.saveLocalPendingOrder({ ...order, id: fallbackId, organizationId: orgId, status: order.status || 'pending_surtir' })
        return fallbackId
      }

      this.saveLocalPendingOrder({ ...order, id: data.id, organizationId: orgId })
      return data.id
    } catch (error: any) {
      logger.warn('supabase', 'Catch en creación de orden, usando fallback local respaldado:', error?.message)
      const fallbackId = `ord-${Date.now()}`
      const orgId = (order as any).organizationId || (order as any).organization_id || this.getCurrentOrgId()
      this.saveLocalPendingOrder({ ...order, id: fallbackId, organizationId: orgId, status: order.status || 'pending_surtir' })
      return fallbackId
    }
  }

  saveLocalPendingOrder(order: any) {
    try {
      const orgId = order.organizationId || order.organization_id || this.getCurrentOrgId()
      const ordersKey = this.getLocalOrdersKey(orgId)
      const existing = JSON.parse(localStorage.getItem(ordersKey) || '[]')
      const filtered = existing.filter((o: any) => o.id !== order.id)
      const total = Number(order.total || 0)
      const paid = Number(order.paidAmount ?? order.paid_amount ?? 0)
      const pending = Number(order.pendingBalance ?? order.pending_balance ?? Math.max(0, total - paid))
      filtered.unshift({
        ...order,
        organizationId: orgId,
        createdAt: order.createdAt || new Date().toISOString(),
        paidAmount: paid,
        paid_amount: paid,
        pendingBalance: pending,
        pending_balance: pending,
        paymentStatus: order.paymentStatus ?? order.payment_status ?? (pending === 0 && total > 0 ? 'paid' : (paid > 0 ? 'partial' : 'unpaid')),
        payment_status: order.payment_status ?? order.paymentStatus ?? (pending === 0 && total > 0 ? 'paid' : (paid > 0 ? 'partial' : 'unpaid')),
        isPaid: Boolean(order.isPaid ?? order.is_paid ?? (pending === 0 && total > 0)),
        is_paid: Boolean(order.is_paid ?? order.isPaid ?? (pending === 0 && total > 0))
      })
      localStorage.setItem(ordersKey, JSON.stringify(filtered))
    } catch (e) { /* ignore */ }
  }

  async updateOrder(orderId: string, updates: Partial<Order>): Promise<void> {
    // 1. Siempre actualizar el estado en almacenamiento local
    this.updateLocalPendingOrder(orderId, updates)

    // 2. Si orderId es un UUID válido de Postgres, intentar actualizar en Supabase remoto
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
    if (uuidRegex.test(orderId) && navigator.onLine) {
      const payload = this.buildOrderPayload(updates, true)
      payload.updated_at = new Date().toISOString()
      delete payload.id
      delete payload.paidAmount
      delete payload.pendingBalance
      delete payload.paymentStatus
      delete payload.isPaid

      const { error } = await supabase.from('orders').update(payload).eq('id', orderId)
      if (error) {
        logger.error('supabase', `⚠️ Error en updateOrder remoto: ${error.message}`, error)
        throw error
      }
    }
  }

  updateLocalPendingOrder(orderId: string, updates: Partial<Order>) {
    try {
      const orgId = this.getCurrentOrgId()
      const ordersKey = this.getLocalOrdersKey(orgId)
      const existing = JSON.parse(localStorage.getItem(ordersKey) || '[]')
      let found = false
      const updated = existing.map((o: any) => {
        if (o.id === orderId) {
          found = true
          const merged = { ...o, ...updates, updated_at: new Date().toISOString() }
          if (updates.paidAmount !== undefined) merged.paid_amount = updates.paidAmount
          if ((updates as any).paid_amount !== undefined) merged.paidAmount = (updates as any).paid_amount
          if (updates.pendingBalance !== undefined) merged.pending_balance = updates.pendingBalance
          if ((updates as any).pending_balance !== undefined) merged.pendingBalance = (updates as any).pending_balance
          if (updates.paymentStatus !== undefined) merged.payment_status = updates.paymentStatus
          if ((updates as any).payment_status !== undefined) merged.paymentStatus = (updates as any).payment_status
          if (updates.isPaid !== undefined) merged.is_paid = updates.isPaid
          if ((updates as any).is_paid !== undefined) merged.isPaid = (updates as any).is_paid
          return merged
        }
        return o
      })
      if (!found) {
        updated.push({
          id: orderId,
          organizationId: orgId,
          ...updates,
          updated_at: new Date().toISOString()
        })
      }
      localStorage.setItem(ordersKey, JSON.stringify(updated))
    } catch (e) { /* ignore */ }
  }

  removeLocalPendingOrder(orderId: string) {
    try {
      const orgId = this.getCurrentOrgId()
      const ordersKey = this.getLocalOrdersKey(orgId)
      const existing = JSON.parse(localStorage.getItem(ordersKey) || '[]')
      const updated = existing.filter((o: any) => o.id !== orderId)
      localStorage.setItem(ordersKey, JSON.stringify(updated))
    } catch (e) { /* ignore */ }
  }

  async updateOrderStatus(orderId: string, status: Order['status']): Promise<void> {
    logger.info('supabase', `📝 Updating order ${orderId} status to: ${status}`)
    return this.updateOrder(orderId, { status })
  }

  async cancelOrder(orderId: string, reason: string, userId: string): Promise<void> {
    try {
      // 1. Siempre remover de las órdenes pendientes locales activas
      this.removeLocalPendingOrder(orderId)

      // 2. Si es UUID, actualizar en Supabase remoto a status cancelled
      const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
      if (uuidRegex.test(orderId) && navigator.onLine) {
        await supabase
          .from('orders')
          .update({
            status: 'cancelled',
            notes: reason ? `Cancelado: ${reason}` : 'Cancelado por el usuario'
          })
          .eq('id', orderId)
      }

      // 3. Audit Log
      await this.createAuditLog({
        userId: userId,
        action: 'ORDER_CANCELLED',
        entityType: 'ORDER',
        entityId: orderId,
        newValue: { reason },
        ipAddress: 'client-terminal'
      }).catch(console.error)

      logger.info('supabase', `🛑 Order ${orderId} cancelled. Reason: ${reason}`)
    } catch (error) {
      logger.warn('supabase', 'Error en cancelOrder (silencioso local):', error as any)
      this.removeLocalPendingOrder(orderId)
    }
  }

  async deleteOrder(orderId: string): Promise<void> {
    try {
      // 1. Siempre remover de la caché local de órdenes pendientes
      this.removeLocalPendingOrder(orderId)

      // 2. Si es UUID y está online, intentar eliminar físicamente de Supabase
      const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
      if (uuidRegex.test(orderId) && navigator.onLine) {
        const { error } = await supabase
          .from('orders')
          .delete()
          .eq('id', orderId)

        if (error) {
          logger.warn('supabase', 'Aviso al eliminar físicamente orden de Supabase (RLS/FK), aplicando soft-cancel:', error.message)
          await supabase
            .from('orders')
            .update({ status: 'cancelled', notes: 'Eliminado por el usuario' })
            .eq('id', orderId)
        }
      }
      logger.info('supabase', `🗑️ Order ${orderId} eliminada exitosamente.`)
    } catch (error) {
      logger.error('supabase', 'Error deleting order:', error as any)
      this.removeLocalPendingOrder(orderId)
      throw error
    }
  }

  // ==================== SALES ====================

  async getTodaySales(): Promise<Sale[]> {
    try {
      const today = new Date()
      today.setHours(0, 0, 0, 0)

      const { data, error } = await withOrg(
        supabase.from('sales').select('*'),
        this.getCurrentOrgId()
      )
        .gte('created_at', today.toISOString())
        .order('created_at', { ascending: false })

      if (error) throw error

      // Normalizar campos de DB (snake_case) a App (camelCase)
      return (data || []).map((o: any) => ({
        ...o,
        tableNumber: o.table_number ?? o.tableNumber ?? 0,
        paymentMethod: o.payment_method || o.paymentMethod,
        saleBy: o.waiter_id || o.saleBy,
        tip: o.tip_amount || o.tip
      })) as Sale[]
    } catch (error) {
      logger.error('supabase', 'Error getting today sales', error as any)
      return []
    }
  }

  async getSalesByDateRange(startDate: Date, endDate: Date, options?: { includeCancelled?: boolean }): Promise<Sale[]> {
    try {
      const includeCancelled = Boolean(options?.includeCancelled)

      // 1. Fetch legacy sales
      const { data: legacySales, error: legacyError } = await withOrg(
        supabase.from('sales').select('*'),
        this.getCurrentOrgId()
      )
        .gte('created_at', startDate.toISOString())
        .lt('created_at', endDate.toISOString())

      if (legacyError) throw legacyError

      // 2. Fetch retail sales with items included (joined)
      const { data: retailSales, error: retailError } = await withOrg(
        supabase.from('retail_sales').select('*, items:retail_sale_items(*)'),
        this.getCurrentOrgId()
      )
        .gte('created_at', startDate.toISOString())
        .lt('created_at', endDate.toISOString())

      if (retailError) throw retailError

      // 3. Normalize and merge
      const normalizedLegacy = (legacySales || [])
        .filter((o: any) => includeCancelled || o.status !== 'cancelled')
        .map((o: any) => ({
          ...o,
          tableNumber: o.table_number ?? o.tableNumber ?? 0,
          paymentMethod: o.payment_method || o.paymentMethod,
          saleBy: o.waiter_id || o.saleBy,
          tip: o.tip_amount || o.tip
        }))

      const normalizedRetail = (retailSales || [])
        .filter((o: any) => includeCancelled || o.status !== 'cancelled')
        .map((o: any) => ({
          ...o,
          tableNumber: o.table_number ?? 0,
          paymentMethod: o.payment_method,
          saleBy: o.sale_by,
          tip: o.tip,
          status: o.status || 'completed',
          revision: Number(o.revision || 1),
          editReason: o.edit_reason || null,
          cancelReason: o.cancel_reason || null,
          updatedAt: o.updated_at || null,
          // Map retail items to match the expected structure (preserving exact packQuantity)
          items: (o.items || []).map((i: any) => ({
            ...i,
            productId: i.product_id,
            parentId: i.parent_product_id || undefined,
            productName: i.product_name,
            unitPrice: Number(i.unit_price),
            quantity: Number(i.quantity),
            packQuantity: Number(i.pack_quantity || 1),
            unitMode: i.unit_mode || 'piece',
            totalPrice: Number(i.total_price ?? (Number(i.quantity) * Number(i.unit_price)))
          })),
          created_at: o.created_at
        }))

      return [...normalizedLegacy, ...normalizedRetail].sort((a, b) =>
        new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
      ) as Sale[]
    } catch (error) {
      logger.error('supabase', 'Error getting sales by date range', error as any)
      return []
    }
  }

  async createSale(sale: Omit<Sale, 'id'>): Promise<string> {
    try {
      // Validar tableNumber
      if (!sale.tableNumber || sale.tableNumber <= 0) {
        throw new Error('Table number must be greater than 0')
      }

      // Map TypeScript Sale to Supabase schema with type validation
      const payload: any = {
        order_id: (sale as any).orderIds?.[0] || null,
        waiter_id: (sale as any).saleBy || null,
        table_number: Number(sale.tableNumber),
        items: sale.items || [],
        subtotal: parseFloat(String(sale.subtotal)) || 0,
        tip_amount: parseFloat(String(sale.tip || 0)) || 0,
        tip_percentage: 0,
        tip_source: (sale as any).tipSource || 'cash',
        total: parseFloat(String(sale.total)) || 0,
        payment_method: String(sale.paymentMethod) || 'cash',
        device_id: null,
        organization_id: this.getCurrentOrgId()
      }

      // 📡 OFFLINE FIRST: Guardar venta sin conexión
      if (!navigator.onLine) {
        logger.warn('supabase', '⚠️ Sin conexión: Guardando cierre de Venta en la cola local.')
        const fauxId = crypto.randomUUID()
        await syncService.queueOperation('CLOSE_ORDER', {
          orderId: payload.order_id,
          status: 'closed',
          saleData: payload
        })
        return fauxId
      }

      logger.info('supabase', '💰 Creating sale with payload:', payload)
      logger.info('supabase', '   - order_id:', payload.order_id)
      logger.info('supabase', '   - waiter_id:', payload.waiter_id)
      logger.info('supabase', '   - table_number:', payload.table_number, typeof payload.table_number)
      logger.info('supabase', '   - subtotal:', payload.subtotal, typeof payload.subtotal)
      logger.info('supabase', '   - total:', payload.total, typeof payload.total)
      logger.info('supabase', '   - payment_method:', payload.payment_method)
      logger.info('supabase', '   - items count:', payload.items?.length || 0)

      // DEBUG: Verificar usuario actual antes de insertar
      const { data: { user } } = await supabase.auth.getUser()
      logger.info('supabase', '👤 Current Auth User:', user?.id, 'Role:', user?.role)

      // 🛡️ IDEMPOTENCIA: Verificar si ya existe una venta para esta orden
      if (payload.order_id) {
        const { data: existingSale } = await supabase
          .from('sales')
          .select('id')
          .eq('order_id', payload.order_id)
          .maybeSingle()

        if (existingSale) {
          logger.warn('supabase', '⚠️ Sale already exists for order:', payload.order_id)
          return payload.order_id // Retornar éxito silencioso para evitar errores en UI
        }
      }

      // Use returning: 'minimal' to avoid SELECT and bypass RLS on select
      const { error } = await supabase
        .from('sales')
        .insert([payload])

      if (error) {
        logger.error('supabase', '❌ Supabase insert error:', {
          code: error.code,
          message: error.message,
          details: error.details,
          hint: error.hint,
          statusCode: (error as any).statusCode
        })
        throw new Error(`Supabase error: ${error.message} ${error.details ? '- ' + error.details : ''} ${error.hint ? '- ' + error.hint : ''}`)
      }

      logger.info('supabase', '✅ Sale created successfully (no returning id)')

      // Registrar en auditoría
      this.createAuditLog({
        userId: (sale as any).saleBy || 'system',
        action: 'SALE_COMPLETED',
        entityType: 'SALE',
        entityId: payload.order_id || 'unknown',
        newValue: { total: payload.total, method: payload.payment_method },
        ipAddress: 'system'
      }).catch(e => logger.error('supabase', 'Audit log failed', e))

      return payload.order_id || ''
    } catch (error: any) {
      logger.error('supabase', '❌ Error creating sale:', error?.message || String(error))
      throw error
    }
  }


  // ==================== CLOSINGS ====================

  async saveClosing(closing: Omit<DailyClose, 'id'>): Promise<string> {
    try {
      let formattedDate: string
      if (closing.date instanceof Date) {
        const d = closing.date
        formattedDate = String(d.getFullYear()) + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0')
      } else {
        formattedDate = String(closing.date).split('T')[0]
      }

      const payload = {
        date: formattedDate,
        closed_by: closing.closedBy,
        total_sales: parseFloat(String(closing.totalSales)) || 0,
        total_cash: parseFloat(String(closing.totalCash)) || 0,
        total_card: parseFloat(String(closing.totalCard)) || 0,
        total_digital: parseFloat(String(closing.totalDigital)) || 0,
        total_tips: parseFloat(String(closing.totalTips)) || 0,
        orders_count: parseInt(String(closing.ordersCount)) || 0,
        sales_count: parseInt(String(closing.salesCount)) || 0,
        employee_metrics: closing.employeeMetrics || [],
        payment_methods: closing.paymentMethods || {},
        notes: closing.notes || '',
        status: closing.status || 'closed',
        closed_at: new Date().toISOString(),
        organization_id: this.getCurrentOrgId()
      }

      logger.info('supabase', '💾 Saving closing:', payload)

      const { error } = await supabase
        .from('closings')
        .insert([payload])

      if (error) {
        logger.error('supabase', '❌ Error saving closing:', error)
        throw new Error(`Supabase error: ${error.message}`)
      }

      logger.info('supabase', '✅ Closing saved successfully')
      return payload.closed_by || ''
    } catch (error: any) {
      logger.error('supabase', '❌ Error saving closing:', error?.message || String(error))
      throw error
    }
  }

  async getClosings(startDate: Date, endDate: Date): Promise<DailyClose[]> {
    try {
      const { data, error } = await withOrg(
        supabase.from('closings').select('*'),
        this.getCurrentOrgId()
      )
        .gte('date', startDate.toISOString().split('T')[0])
        .lte('date', endDate.toISOString().split('T')[0])
        .order('date', { ascending: false })

      if (error) throw error

      // Map snake_case to camelCase
      return (data || []).map((closing: any) => ({
        id: closing.id,
        date: closing.date,
        closedBy: closing.closed_by,
        totalSales: parseFloat(closing.total_sales),
        totalCash: parseFloat(closing.total_cash),
        totalCard: parseFloat(closing.total_card),
        totalDigital: parseFloat(closing.total_digital),
        totalTips: parseFloat(closing.total_tips),
        ordersCount: closing.orders_count,
        salesCount: closing.sales_count,
        employeeMetrics: closing.employee_metrics,
        paymentMethods: closing.payment_methods,
        notes: closing.notes,
        status: closing.status,
        closedAt: new Date(closing.closed_at),
      })) as DailyClose[]
    } catch (error) {
      logger.error('supabase', 'Error getting closings', error as any)
      return []
    }
  }

  // ==================== REAL-TIME SUBSCRIPTIONS ====================

  subscribeToOrders(callback: (orders: Order[]) => void) {
    const orgId = this.getCurrentOrgId()
    if (!orgId) {
      logger.warn('supabase', '⚠️ Cannot subscribe to orders: No Organization ID')
      return () => { }
    }

    // Initial load
    this.getActiveOrders().then(callback).catch(err => {
      logger.error('supabase', 'Error loading initial orders', err)
    })

    // Usar ID único para evitar conflictos entre componentes o recargas en React StrictMode
    const channelId = `orders_changes_${Date.now()}_${Math.random().toString(36).slice(2)}`

    const channel = supabase
      .channel(channelId)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'orders',
          filter: `organization_id=eq.${orgId}` // Filtrar por organización
        },
        (payload) => {
          logger.info('supabase', '🔔 Realtime event received:', payload.eventType)
          // Cuando hay cambios, recargar todas las órdenes activas
          this.getActiveOrders().then(callback)
        }
      )
      .subscribe((status) => {
        logger.info('supabase', `📡 Subscription status (${channelId}): ${status}`)
        if (status === 'SUBSCRIBED') {
          logger.info('supabase', '✅ Realtime connected for orders')
        }
        if (status === 'CLOSED') {
          logger.info('supabase', '🔌 Realtime channel closed for orders')
        }
        if (status === 'CHANNEL_ERROR') {
          logger.error('supabase', '❌ Realtime channel error for orders')
        }
      })

    return () => {
      logger.info('supabase', `🔌 Unsubscribing from orders (${channelId})`)
      supabase.removeChannel(channel)
    }
  }

  /**
   * Alias para compatibilidad con Kitchen.tsx y Bar.tsx
   * Permite callbacks para success y error
   */
  subscribeToActiveOrders(
    onSuccess: (orders: Order[]) => void,
    onError?: (message: string) => void
  ): (() => void) | undefined {
    try {
      return this.subscribeToOrders(onSuccess)
    } catch (error) {
      onError?.(error instanceof Error ? error.message : 'Unknown error')
      return undefined
    }
  }

  subscribeToOrdersByStatus(
    status: Order['status'],
    onData: (orders: Order[]) => void,
    onError?: (message: string) => void
  ) {
    try {
      const orgId = this.getCurrentOrgId()
      if (!orgId) {
        const msg = 'Cannot subscribe: No Organization ID'
        logger.warn('supabase', msg)
        onError?.(msg)
        return () => { }
      }

      // Primera carga
      this.getOrdersByStatus(status).then(onData).catch(err => onError?.(err?.message || 'Error loading orders'))

      const channelId = `orders_${status}_${Date.now()}_${Math.random().toString(36).slice(2)}`

      const channel = supabase
        .channel(channelId)
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'orders',
            filter: `status=eq.${status} AND organization_id=eq.${orgId}`
          },
          () => {
            this.getOrdersByStatus(status).then(onData)
          }
        )
        .subscribe()

      return () => {
        supabase.removeChannel(channel)
      }
    } catch (error: any) {
      const message = error?.message || 'Error creando suscripción de órdenes'
      logger.error('supabase', 'Error subscribing to orders by status', message)
      onError?.(message)
      return () => { }
    }
  }

  subscribeToProducts(callback: (products: Product[]) => void) {
    const orgId = this.getCurrentOrgId()
    if (!orgId) return () => { }

    const channelId = `products_changes_${Date.now()}_${Math.random().toString(36).slice(2)}`

    const channel = supabase
      .channel(channelId)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'products',
          filter: `organization_id=eq.${orgId}`
        },
        () => {
          this.getAllProducts().then(callback)
        }
      )
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
  }
  async getSalesMetrics(
    startDate: Date,
    endDate: Date,
    preloadedSales?: Sale[]
  ): Promise<{
    totalSales: number
    totalCash: number
    totalTransferencia: number
    totalTarjeta: number
    totalTips: number
    transactionCount: number
    averageTicket: number
  }> {
    try {
      const sales = preloadedSales ?? await this.getSalesByDateRange(startDate, endDate)

      const metrics = sales.reduce(
        (acc: any, sale: any) => {
          const total = Number(sale.total || 0)
          const tip = Number(sale.tip_amount || sale.tip || 0)
          acc.totalSales += total
          acc.totalTips += tip
          acc.transactionCount += 1
          const method = (sale.payment_method || '').toLowerCase()
          if (method === 'cash') acc.totalCash += total
          else if (['transferencia', 'digital', 'transfer'].includes(method)) acc.totalTransferencia += total
          else if (['tarjeta', 'clip', 'card'].includes(method)) acc.totalTarjeta += total
          return acc
        },
        {
          totalSales: 0,
          totalCash: 0,
          totalTransferencia: 0,
          totalTarjeta: 0,
          totalTips: 0,
          transactionCount: 0,
          averageTicket: 0,
        }
      )

      metrics.averageTicket = metrics.transactionCount
        ? metrics.totalSales / metrics.transactionCount
        : 0

      return metrics
    } catch (error) {
      logger.error('supabase', 'Error calculating sales metrics', error as any)
      return {
        totalSales: 0,
        totalCash: 0,
        totalTransferencia: 0,
        totalTarjeta: 0,
        totalTips: 0,
        transactionCount: 0,
        averageTicket: 0,
      }
    }
  }

  async getTopProducts(startDate: Date, endDate: Date, limit: number = 5, preloadedSales?: Sale[]): Promise<any[]> {
    try {
      const sales = preloadedSales ?? await this.getSalesByDateRange(startDate, endDate)

      const productMap: Record<string, { name: string; qty: number; total: number }> = {}
      sales.forEach((sale: any) => {
        (sale.items || []).forEach((item: any) => {
          const pid = item.productId || item.product_id || item.id
          const pname = item.productName || item.name || 'Producto'
          if (!productMap[pid]) productMap[pid] = { name: pname, qty: 0, total: 0 }
          productMap[pid].qty += Number(item.quantity || 0)
          productMap[pid].total += Number(item.unitPrice || item.price || 0) * Number(item.quantity || 0)
        })
      })

      return Object.values(productMap)
        .sort((a, b) => b.qty - a.qty)
        .slice(0, limit)
        .map((p, i) => ({ id: i, ...p }))
    } catch (error) {
      logger.error('supabase', 'Error getting top products', error as any)
      return []
    }
  }

  async getEmployeeMetrics(startDate: Date, endDate: Date, preloadedSales?: Sale[]): Promise<any[]> {
    try {
      const sales = preloadedSales ?? await this.getSalesByDateRange(startDate, endDate)
      const users = await this.getAllUsers()

      const byUser: Record<string, any> = {}
      users.forEach((u: any) => {
        byUser[u.id] = {
          userId: u.id,
          userName: (u as any).username || (u as any).name || 'Usuario',
          role: u.role,
          salesCount: 0,
          totalSales: 0,
          totalTips: 0,
          averageTicket: 0,
          averageTip: 0,
        }
      })

      sales.forEach((sale: any) => {
        const uid = sale.waiter_id || sale.saleBy
        if (uid && byUser[uid]) {
          byUser[uid].salesCount += 1
          byUser[uid].totalSales += Number(sale.total || 0)
          byUser[uid].totalTips += Number(sale.tip_amount || sale.tip || 0)
        }
      })

      return Object.values(byUser)
        .filter((m: any) => m.salesCount > 0)
        .map((m: any) => ({
          ...m,
          averageTicket: m.salesCount ? m.totalSales / m.salesCount : 0,
          averageTip: m.salesCount ? m.totalTips / m.salesCount : 0,
        }))
        .sort((a: any, b: any) => b.totalSales - a.totalSales)
    } catch (error) {
      logger.error('supabase', 'Error getting employee metrics', error as any)
      return []
    }
  }

  // ==================== PUBLIC STOREFRONT ====================

  async getOrganizationById(orgId: string): Promise<any | null> {
    try {
      const { data, error } = await supabase
        .from('organizations')
        .select('id, name, slug, logo_url, settings, plan')
        .eq('id', orgId)
        .eq('active', true)
        .maybeSingle()

      if (error) throw error
      return data
    } catch (error) {
      logger.error('supabase', 'Error getting organization by ID', error as any)
      return null
    }
  }

  async getOrganizationBySlug(slug: string): Promise<any | null> {
    try {
      const normalizedSlug = normalizePublicTenantIdentifier(slug)
      if (!normalizedSlug) return null

      if (isUuidIdentifier(normalizedSlug)) {
        return this.getOrganizationById(normalizedSlug)
      }

      const { data, error } = await supabase
        .from('organizations')
        .select('id, name, slug, logo_url, settings, plan')
        .eq('slug', normalizedSlug)
        .eq('active', true)
        .maybeSingle()

      if (error) throw error
      return data || null
    } catch (error) {
      logger.error('supabase', 'Error getting organization by slug', error as any)
      return null
    }
  }

  async getPublicProducts(orgIdOrSlug?: string): Promise<Product[]> {
    try {
      const tenantIdentifier = normalizePublicTenantIdentifier(orgIdOrSlug)
      if (!tenantIdentifier) return []

      // ⛑️ FIX EGRESS: Throttle de 5 minutos en catálogo público para no volver a descargar
      // el payload RPC completo en cada recarga o cambio de pestaña del visitante.
      const PUBLIC_CACHE_TTL_MS = 5 * 60 * 1000
      const cacheKey = `public_catalog_cache_v1_${tenantIdentifier}`
      const tsKey = `public_catalog_ts_v1_${tenantIdentifier}`
      try {
        const lastTs = Number(sessionStorage.getItem(tsKey) || localStorage.getItem(tsKey) || 0)
        if (Date.now() - lastTs < PUBLIC_CACHE_TTL_MS) {
          const cachedRaw = sessionStorage.getItem(cacheKey) || localStorage.getItem(cacheKey)
          if (cachedRaw) {
            const parsed = JSON.parse(cachedRaw)
            if (Array.isArray(parsed) && parsed.length > 0) {
              logger.info('supabase', `📦 Catálogo público (${tenantIdentifier}) servido desde caché (< 5 min)`)
              return parsed
            }
          }
        }
      } catch { /* ignore storage quota/parse errors */ }

      // 1. Consultar directamente la función RPC Gold Standard 'get_public_storefront_catalog'
      // (SECURITY DEFINER): resuelve slug o UUID internamente sin requerir SELECT directo
      // sobre `organizations` ni `retail_products` para usuarios `anon`, y nunca expone `unit_cost`.
      const { data: rpcData, error: rpcError } = await supabase.rpc('get_public_storefront_catalog', {
        p_slug: tenantIdentifier
      })

      if (!rpcError && rpcData) {
        const productsList = Array.isArray(rpcData) ? rpcData : [rpcData]
        if (productsList.length > 0) {
          const mapped = productsList.map((p: any) => {
            let cleanDesc = p.description || ''
            while (typeof cleanDesc === 'string' && cleanDesc.trim().startsWith('{')) {
              try {
                const parsed = JSON.parse(cleanDesc)
                cleanDesc = typeof parsed === 'string' ? parsed : (parsed.description || '')
              } catch (e) {
                break
              }
            }
            if (typeof cleanDesc !== 'string' || (cleanDesc.includes('{') && cleanDesc.includes('}'))) {
              cleanDesc = ''
            }

            return {
              id: p.id,
              name: p.name || 'Producto Sin Nombre',
              price: Number(p.price) || 0,
              category: p.category || 'General',
              description: cleanDesc,
              imageUrl: p.image_url || 'https://images.unsplash.com/photo-1515372039744-b8f02a3ae446?auto=format&fit=crop&w=600&q=80',
              image: p.image_url || 'https://images.unsplash.com/photo-1515372039744-b8f02a3ae446?auto=format&fit=crop&w=600&q=80',
              isAvailable: p.available ?? true,
              active: p.available ?? true,
              stock: Number(p.stock) || 10,
              currentStock: Number(p.stock) || 10,
              minimumStock: 1,
              hasInventory: true,
              packQuantity: Number(p.pack_quantity) > 0 ? Number(p.pack_quantity) : 1,
              packPrice: Number(p.price) || 0,
              sku: p.sku || `MM-${p.id?.slice(0, 6)}`,
              createdAt: new Date(),
              updatedAt: new Date()
            }
          }) as Product[]

          try {
            const serialized = JSON.stringify(mapped)
            const nowStr = String(Date.now())
            sessionStorage.setItem(cacheKey, serialized)
            sessionStorage.setItem(tsKey, nowStr)
            localStorage.setItem(tsKey, nowStr)
          } catch { /* ignore if payload exceeds storage quota */ }

          return mapped
        }
      }

      if (rpcError) {
        logger.warn('supabase', 'get_public_storefront_catalog RPC failed; returning no catalog', rpcError as any)
      }
      // Public catalog access is fail-closed and RPC-only. A direct table
      // fallback would make its RLS contract dependent on deployment state.
      return []
    } catch (error) {
      logger.error('supabase', 'getPublicProducts exception', error)
      return []
    }
  }

  async getStoreInventoryBySlug(slug: string): Promise<{ store: any; inventory: any[] }> {
    try {
      const { data: store, error: storeError } = await supabase
        .from('stores')
        .select('id, name, slug, address, is_public')
        .eq('slug', slug)
        .single()

      if (storeError || !store) {
        throw new Error('Tienda no encontrada')
      }

      if (!store.is_public) {
        throw new Error('Tienda no encontrada')
      }

      const { data: inventory, error: invError } = await supabase
        .from('store_inventory')
        .select('id, name, sale_price, stock_quantity, cost_price, wholesale_product_id, image_url, category')
        .eq('store_id', store.id)
        .gt('stock_quantity', 0)
        .order('category', { ascending: true })
        .order('name', { ascending: true })

      if (invError) {
        logger.error('supabase', 'getStoreInventoryBySlug inventory query failed', invError)
        return { store, inventory: [] }
      }

      return { store, inventory: inventory || [] }
    } catch (error) {
      logger.error('supabase', 'getStoreInventoryBySlug failed', error)
      throw error
    }
  }

  async getSuppliers(): Promise<any[]> {
    try {
      const { data, error } = await withOrg(
        supabase.from('suppliers').select('*'),
        this.getCurrentOrgId()
      )
        .is('deleted_at', null)
        .order('name', { ascending: true })

      if (error) throw error
      return (data || []).map((s: any) => ({
        ...s,
        contactName: s.contact_name,
        taxId: s.tax_id,
        createdAt: new Date(s.created_at)
      }))
    } catch (error) {
      logger.error('supabase', 'Error getting suppliers', error as any)
      return []
    }
  }

  async createSupplier(supplier: any): Promise<void> {
    try {
      const payload = {
        ...supplier,
        contact_name: supplier.contactName,
        tax_id: supplier.taxId,
        organization_id: this.getCurrentOrgId()
      }
      delete payload.contactName
      delete payload.taxId

      const { error } = await supabase.from('suppliers').insert([payload])
      if (error) throw error
    } catch (error) {
      logger.error('supabase', 'Error creating supplier', error as any)
      throw error
    }
  }

  async deleteSupplier(id: string): Promise<void> {
    try {
      const { error } = await supabase
        .from('suppliers')
        .update({ deleted_at: new Date().toISOString() })
        .eq('id', id)
      if (error) throw error
    } catch (error) {
      logger.error('supabase', 'Error deleting supplier', error as any)
      throw error
    }
  }

// ==================== PURCHASE ORDERS ====================

  async getPurchaseOrders(): Promise<any[]> {
    try {
      const { data, error } = await withOrg(
        supabase.from('purchase_orders').select('*, supplier:suppliers(*)'),
        this.getCurrentOrgId()
      )
      .is('deleted_at', null)
      .order('date', { ascending: false })
      .order('created_at', { ascending: false })

      if (error) throw error
      return (data || []).map((o: any) => {
        const rawDate = typeof o.date === 'string' ? o.date.slice(0, 10) : new Date(o.created_at).toLocaleDateString('en-CA')
        return {
          ...o,
          dateRaw: rawDate,
          supplier: o.supplier ? {
            ...o.supplier,
            contactName: o.supplier.contact_name,
            taxId: o.supplier.tax_id
          } : null,
          date: /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? new Date(`${rawDate}T12:00:00`) : new Date(o.date),
          createdAt: new Date(o.created_at)
        }
      })
    } catch (error) {
      logger.error('supabase', 'Error getting purchase orders', error as any)
      return []
    }
  }

  // ==================== E-COMMERCE ORDERS ====================

  async getEcommerceOrders(organizationId: string): Promise<any[]> {
    try {
      const { data, error } = await supabase
        .from('ecommerce_orders')
        .select('*')
        .eq('organization_id', organizationId)
        .order('created_at', { ascending: false })

      if (error) throw error
      return (data || []).map((o: any) => ({
        ...o,
        createdAt: new Date(o.created_at),
        updatedAt: o.updated_at ? new Date(o.updated_at) : null,
        completedAt: o.completed_at ? new Date(o.completed_at) : null
      }))
    } catch (error) {
      logger.error('supabase', 'Error getting ecommerce orders', error as any)
      return []
    }
  }

  async createEcommerceOrder(order: any): Promise<any> {
    try {
      const { data, error } = await supabase
        .from('ecommerce_orders')
        .insert(order)
        .select()
        .single()

      if (error) throw error
      return data
    } catch (error) {
      logger.error('supabase', 'Error creating ecommerce order', error as any)
      throw error
    }
  }

async updateEcommerceOrderStatus(orderId: string, status: string): Promise<void> {
    try {
      const { error } = await supabase
        .from('ecommerce_orders')
        .update({ 
          status, 
          updated_at: new Date().toISOString()
        })
        .eq('id', orderId)

      if (error) throw error
    } catch (error) {
      logger.error('supabase', 'Error updating ecommerce order', error as any)
      throw error
    }
  }

  async createPurchaseOrder(order: any, items: any[] = []): Promise<any> {
    try {
      const orgId = this.getCurrentOrgId()
      if (!orgId) throw new Error('No Organization ID')
      const totalAmount = Number(order.total ?? 0)
      const payload = {
        organization_id: orgId,
        supplier_id: order.supplierId || order.supplier_id || null,
        folio: order.folio ? String(order.folio).trim() : null,
        date: order.date ? String(order.date).slice(0, 10) : new Date().toLocaleDateString('en-CA'),
        subtotal: Number(order.subtotal ?? totalAmount),
        tax: Number(order.tax ?? 0),
        total: totalAmount,
        status: order.status || 'received',
        notes: order.notes ? String(order.notes).trim() : null
      }

      const { data: po, error: poError } = await supabase
        .from('purchase_orders')
        .insert([payload])
        .select('*')
        .single()

      if (poError) throw poError

      if (Array.isArray(items) && items.length > 0) {
        const itemsPayload = items.map(item => ({
          purchase_order_id: po.id,
          product_id: item.productId,
          quantity: item.quantity,
          unit_price: item.unitPrice,
          total: item.total
        }))

        const { error: itemsError } = await supabase.from('purchase_order_items').insert(itemsPayload)
        if (itemsError) throw itemsError
      }
      return po
    } catch (error) {
      logger.error('supabase', 'Error creating purchase order', error as any)
      throw error
    }
  }

  async updatePurchaseOrder(id: string, updates: {
    supplierId?: string | null
    folio?: string | null
    date?: string
    subtotal?: number
    tax?: number
    total?: number
    status?: string
    notes?: string | null
  }): Promise<any> {
    try {
      const orgId = this.getCurrentOrgId()
      const payload: Record<string, any> = {
        updated_at: new Date().toISOString()
      }
      if ('supplierId' in updates) payload.supplier_id = updates.supplierId || null
      if ('folio' in updates) payload.folio = updates.folio ? String(updates.folio).trim() : null
      if ('date' in updates && updates.date) payload.date = String(updates.date).slice(0, 10)
      if ('total' in updates && updates.total !== undefined) {
        const totalAmount = Number(updates.total)
        payload.total = totalAmount
        payload.subtotal = updates.subtotal !== undefined ? Number(updates.subtotal) : totalAmount
      } else if ('subtotal' in updates && updates.subtotal !== undefined) {
        payload.subtotal = Number(updates.subtotal)
      }
      if ('tax' in updates && updates.tax !== undefined) payload.tax = Number(updates.tax)
      if ('status' in updates && updates.status) payload.status = updates.status
      if ('notes' in updates) payload.notes = updates.notes ? String(updates.notes).trim() : null

      const { data, error } = await withOrg(
        supabase.from('purchase_orders').update(payload).eq('id', id),
        orgId
      )
        .select('*')
        .single()

      if (error) throw error
      return data
    } catch (error) {
      logger.error('supabase', 'Error updating purchase order', error as any)
      throw error
    }
  }

  async deletePurchaseOrder(id: string): Promise<void> {
    try {
      const { error } = await withOrg(
        supabase
          .from('purchase_orders')
          .update({ deleted_at: new Date().toISOString() })
          .eq('id', id),
        this.getCurrentOrgId()
      )
      if (error) throw error
    } catch (error) {
      logger.error('supabase', 'Error deleting purchase order', error as any)
      throw error
    }
  }

  // ==================== RETAIL ====================

  public invalidateRetailCatalogCache(targetOrgId?: string): void {
    try {
      const orgId = targetOrgId || this.getCurrentOrgId()
      const throttleKey = `last_retail_products_fetch_ms${orgId ? `_${orgId}` : ''}`
      localStorage.removeItem(throttleKey)
      localStorage.removeItem('last_retail_products_fetch_ms')
    } catch { /* ignore */ }
  }

  async getAllRetailProducts(targetOrgId?: string, options?: { forceRefresh?: boolean }): Promise<Product[]> {
    const orgId = targetOrgId || this.getCurrentOrgId()
    const RETAIL_CATALOG_TTL_MS = 5 * 60 * 1000
    const throttleKey = `last_retail_products_fetch_ms${orgId ? `_${orgId}` : ''}`

    // 📡 OFFLINE FIRST: Si no hay conexión, devolver caché local sin tocar red
    if (!isEffectivelyOnline()) {
      const cached = await imageCacheService.getCachedProducts()
      if (cached && cached.length > 0) return cached
    }

    // ⛑️ FIX EGRESS: Throttle persistente de 5 minutos a nivel servicio (igual que getAllProducts).
    // Evita que cambios de ruta (POS <-> Inventario), recargas de página o modales re-descarguen
    // el catálogo entero de retail_products si ya tenemos una copia reciente en IndexedDB/localStorage.
    if (!options?.forceRefresh) {
      try {
        const lastFetch = Number(localStorage.getItem(throttleKey) || 0)
        if (Date.now() - lastFetch < RETAIL_CATALOG_TTL_MS) {
          const cached = await imageCacheService.getCachedProducts()
          if (cached && cached.length > 0) {
            const matchesOrg = !orgId || cached.every((p: any) => p.organization_id && p.organization_id === orgId)
            if (matchesOrg) {
              logger.info('supabase', '📦 [Retail] Catálogo reciente en caché (< 5 min), omitiendo refetch de red')
              return cached
            }
          }
        }
      } catch { /* ignore */ }
    }

    const existingCache = await imageCacheService.getCachedProducts().catch(() => [])
    const hasLocalCache = Array.isArray(existingCache) && existingCache.length > 0
    const maxRetries = hasLocalCache ? 0 : 1

    return this.withRetry(async () => {
      const query = withOrg(
        supabase.from('retail_products').select('*'),
        orgId
      )
        .eq('active', true)
        .order('category', { ascending: true })
        .order('name', { ascending: true })

      // Failsafe timeout de 6 segundos para evitar que bloquee indefinidamente
      const timeoutPromise = new Promise<{ data: any; error: any }>((_, reject) =>
        setTimeout(() => reject(new Error('Timeout fetching retail products')), 6000)
      )

      const { data, error } = await Promise.race([query, timeoutPromise])

      if (error) throw error
      const mapped = (data || []).map((p: any) => {
        let parsedDesc = {
          description: p.description || '',
          packPrice: undefined,
          bulkPrice: undefined,
          packQty: undefined,
          bulkQty: undefined,
          packagesPerBulk: undefined,
          wholesalePrice: undefined,
          wholesaleMinQty: undefined
        }
        if (p.description && p.description.startsWith('{') && p.description.endsWith('}')) {
          try {
            const parsed = JSON.parse(p.description)
            parsedDesc = {
              description: parsed.description || '',
              packPrice: parsed.packPrice,
              bulkPrice: parsed.bulkPrice,
              packQty: parsed.packQty,
              bulkQty: parsed.bulkQty,
              packagesPerBulk: parsed.packagesPerBulk,
              wholesalePrice: parsed.wholesalePrice,
              wholesaleMinQty: parsed.wholesaleMinQty
            }
          } catch (e) {
            // Ignore parse errors
          }
        }

        return {
          ...p,
          description: parsedDesc.description,
          active: p.active,
          currentStock: (p.current_stock !== null && p.current_stock !== undefined) ? Number(p.current_stock) : 0,
          minimumStock: (p.minimum_stock !== null && p.minimum_stock !== undefined) ? Number(p.minimum_stock) : 10,
          hasInventory: (p.has_inventory !== null && p.has_inventory !== undefined) ? Boolean(p.has_inventory) : true,
          unitCost: (p.unit_cost !== null && p.unit_cost !== undefined) ? Number(p.unit_cost) : undefined,
          createdAt: new Date(p.created_at),
          parentId: p.parent_id,
          packQuantity: p.pack_quantity,
          wholesalePrice: parsedDesc.wholesalePrice !== undefined ? parsedDesc.wholesalePrice : (p.wholesale_price || undefined),
          wholesaleMinQty: parsedDesc.wholesaleMinQty !== undefined ? parsedDesc.wholesaleMinQty : (p.wholesale_min_qty || undefined),
          packPrice: parsedDesc.packPrice,
          packQty: parsedDesc.packQty,
          bulkPrice: parsedDesc.bulkPrice,
          bulkQty: parsedDesc.bulkQty,
          packagesPerBulk: parsedDesc.packagesPerBulk
        }
      }) as Product[]

      if (mapped.length > 0) {
        try {
          localStorage.setItem(throttleKey, String(Date.now()))
        } catch { /* ignore */ }
        imageCacheService.saveCachedProducts(mapped).catch(() => {})
      }

      return mapped
    }, maxRetries).catch(async error => {
      logger.error('supabase', 'Error getting retail products', error as any)
      if (error instanceof Error && /timeout|network|fetch/i.test(error.message)) {
        notifyNetworkDegraded()
      }
      if (hasLocalCache) return existingCache
      // Fallback ultraligero SIN columna image (evita timeouts por imágenes base64 pesadas)
      if (isEffectivelyOnline()) {
        try {
          const lightQuery = withOrg(
            supabase
              .from('retail_products')
              .select('id, organization_id, name, description, price, barcode, sku, category, current_stock, minimum_stock, has_inventory, active, created_at, parent_id, pack_quantity, wholesale_price, wholesale_min_qty, unit_cost'),
            orgId
          )
            .eq('active', true)
            .order('category', { ascending: true })
            .order('name', { ascending: true })
          const lightTimeout = new Promise<{ data: any; error: any }>((_, reject) =>
            setTimeout(() => reject(new Error('Timeout fetching lightweight retail products')), 10000)
          )
          const { data: lightData, error: lightError } = await Promise.race([lightQuery, lightTimeout])
          if (!lightError && Array.isArray(lightData) && lightData.length > 0) {
            const lightMapped = lightData.map((p: any) => {
              let parsedDesc: any = { description: p.description || '' }
              if (p.description && p.description.startsWith('{') && p.description.endsWith('}')) {
                try { parsedDesc = JSON.parse(p.description) } catch { /* ignore */ }
              }
              return {
                ...p,
                description: parsedDesc.description || '',
                image: '',
                active: p.active,
                currentStock: (p.current_stock !== null && p.current_stock !== undefined) ? Number(p.current_stock) : 0,
                minimumStock: (p.minimum_stock !== null && p.minimum_stock !== undefined) ? Number(p.minimum_stock) : 10,
                hasInventory: (p.has_inventory !== null && p.has_inventory !== undefined) ? Boolean(p.has_inventory) : true,
                unitCost: (p.unit_cost !== null && p.unit_cost !== undefined) ? Number(p.unit_cost) : undefined,
                createdAt: new Date(p.created_at),
                parentId: p.parent_id,
                packQuantity: p.pack_quantity,
                wholesalePrice: parsedDesc.wholesalePrice !== undefined ? parsedDesc.wholesalePrice : (p.wholesale_price || undefined),
                wholesaleMinQty: parsedDesc.wholesaleMinQty !== undefined ? parsedDesc.wholesaleMinQty : (p.wholesale_min_qty || undefined),
                packPrice: parsedDesc.packPrice,
                packQty: parsedDesc.packQty,
                bulkPrice: parsedDesc.bulkPrice,
                bulkQty: parsedDesc.bulkQty,
                packagesPerBulk: parsedDesc.packagesPerBulk
              }
            }) as Product[]
            logger.warn('supabase', '⚡ [Retail] Catálogo cargado en modo ligero (sin imágenes) por red lenta')
            try { localStorage.setItem(throttleKey, String(Date.now())) } catch { /* ignore */ }
            imageCacheService.saveCachedProducts(lightMapped).catch(() => {})
            return lightMapped
          }
        } catch (lightErr) {
          logger.error('supabase', 'Error en fallback ligero de retail_products', lightErr as any)
        }
      }
      const fallbackCached = await imageCacheService.getCachedProducts()
      return fallbackCached || []
    })
  }

  async createRetailProduct(product: Omit<Product, 'id'>): Promise<string> {
    try {
      const descPayload = JSON.stringify({
        description: product.description || '',
        packPrice: product.packPrice,
        bulkPrice: product.bulkPrice,
        packQty: product.packQty,
        bulkQty: product.bulkQty,
        packagesPerBulk: product.packagesPerBulk,
        wholesalePrice: product.wholesalePrice,
        wholesaleMinQty: product.wholesaleMinQty
      })

      const payload: any = {
        organization_id: this.getCurrentOrgId(),
        name: product.name,
        description: descPayload,
        price: product.price,
        barcode: product.barcode,
        sku: product.sku,
        category: product.category,
        image: product.image,
        current_stock: product.currentStock || 0,
        minimum_stock: product.minimumStock || 0,
        has_inventory: product.hasInventory ?? true,
        active: product.active ?? true,
        parent_id: product.parentId || null,
        pack_quantity: product.packQuantity || 1
      }

      if ((product as any).unitCost !== undefined && (product as any).unitCost !== null && (product as any).unitCost !== '') {
        payload.unit_cost = Number((product as any).unitCost)
      }

      const { data, error } = await supabase
        .from('retail_products')
        .insert([payload])
        .select('id')
        .single()

      if (error) throw error
      this.invalidateRetailCatalogCache()
      return data.id
    } catch (error) {
      logger.error('supabase', 'Error creating retail product', error as any)
      throw error
    }
  }

  async updateRetailProduct(productId: string, updates: Partial<Product>): Promise<void> {
    try {
      const payload: any = {}
      
      // Copy explicit text and basic fields
      if ('name' in updates) payload.name = updates.name
      if ('price' in updates) payload.price = updates.price
      if ('barcode' in updates) payload.barcode = updates.barcode
      if ('sku' in updates) payload.sku = updates.sku
      if ('category' in updates) payload.category = updates.category
      if ('image' in updates) payload.image = updates.image
      if ('active' in updates) payload.active = updates.active

      // Map camelCase/alternative formats safely
      if ('currentStock' in updates) payload.current_stock = updates.currentStock
      if ('current_stock' in updates) payload.current_stock = (updates as any).current_stock

      if ('minimumStock' in updates) payload.minimum_stock = updates.minimumStock
      if ('minimum_stock' in updates) payload.minimum_stock = (updates as any).minimum_stock

      if ('hasInventory' in updates) payload.has_inventory = updates.hasInventory
      if ('has_inventory' in updates) payload.has_inventory = (updates as any).has_inventory

      if ('parentId' in updates) payload.parent_id = updates.parentId
      if ('parent_id' in updates) payload.parent_id = (updates as any).parent_id

      if ('packQuantity' in updates) payload.pack_quantity = updates.packQuantity
      if ('pack_quantity' in updates) payload.pack_quantity = (updates as any).pack_quantity

      if ('unitCost' in updates && updates.unitCost !== undefined && updates.unitCost !== null && updates.unitCost !== '') {
        payload.unit_cost = Number(updates.unitCost)
      }

      // Handle extra pricing fields packaging in description
      if ('description' in updates || 'packPrice' in updates || 'bulkPrice' in updates || 'packQty' in updates || 'bulkQty' in updates || 'packagesPerBulk' in updates || 'wholesalePrice' in updates || 'wholesaleMinQty' in updates) {
        // Fetch current product to merge description payload
        const { data: currentProd } = await supabase
          .from('retail_products')
          .select('description')
          .eq('id', productId)
          .single()
        
        let currentDesc = ''
        let currentParsed: any = {}
        
        if (currentProd && currentProd.description) {
          currentDesc = currentProd.description
          if (currentDesc.startsWith('{') && currentDesc.endsWith('}')) {
            try {
              currentParsed = JSON.parse(currentDesc)
            } catch (e) { /* ignore */ }
          } else {
            currentParsed.description = currentDesc
          }
        }

        const mergedParsed = {
          description: 'description' in updates ? updates.description : (currentParsed.description || ''),
          packPrice: 'packPrice' in updates ? updates.packPrice : currentParsed.packPrice,
          bulkPrice: 'bulkPrice' in updates ? updates.bulkPrice : currentParsed.bulkPrice,
          packQty: 'packQty' in updates ? updates.packQty : currentParsed.packQty,
          bulkQty: 'bulkQty' in updates ? updates.bulkQty : currentParsed.bulkQty,
          packagesPerBulk: 'packagesPerBulk' in updates ? updates.packagesPerBulk : currentParsed.packagesPerBulk,
          wholesalePrice: 'wholesalePrice' in updates ? updates.wholesalePrice : currentParsed.wholesalePrice,
          wholesaleMinQty: 'wholesaleMinQty' in updates ? updates.wholesaleMinQty : currentParsed.wholesaleMinQty
        }

        payload.description = JSON.stringify(mergedParsed)

      }

      const { error } = await supabase
        .from('retail_products')
        .update(payload)
        .eq('id', productId)

      if (error) throw error
      this.invalidateRetailCatalogCache()
    } catch (error) {
      logger.error('supabase', 'Error updating retail product', error as any)
      throw error
    }
  }

  async deleteRetailProduct(productId: string): Promise<void> {
    try {
      // Soft delete: set active to false
      const { error } = await supabase
        .from('retail_products')
        .update({ active: false })
        .eq('id', productId)

      if (error) throw error
      this.invalidateRetailCatalogCache()
    } catch (error) {
      logger.error('supabase', 'Error deleting retail product', error as any)
      throw error
    }
  }

  async getRetailProductByCode(code: string): Promise<Product | null> {
    try {
      const { data, error } = await withOrg(
        supabase.from('retail_products').select('*'),
        this.getCurrentOrgId()
      )
        .or(`barcode.eq."${code}",sku.eq."${code}"`)
        .eq('active', true)
        .maybeSingle()

      if (error) throw error
      if (!data) return null

      return {
        ...data,
        active: data.active,
        currentStock: data.current_stock,
        minimumStock: data.minimum_stock,
        hasInventory: data.has_inventory,
        createdAt: new Date(data.created_at),
        parentId: data.parent_id,
        packQuantity: data.pack_quantity
      } as Product
    } catch (error) {
      logger.error('supabase', 'Error getting retail product by code', error as any)
      return null
    }
  }

  async createRetailSale(sale: any, items: any[], options?: { skipStockDeduction?: boolean; clientMutationId?: string; reservedOrderIds?: string[] }): Promise<string> {
    try {
      const orgId = this.getCurrentOrgId()
      const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

      const saleNotes = sale.clientName
        ? `${sale.notes || ''}\n[Cliente: ${sale.clientName} ${sale.clientPhone ? `(Tel: ${sale.clientPhone})` : ''}]`.trim()
        : sale.notes

      const insertPayload: any = {
        organization_id: orgId,
        table_number: sale.tableNumber,
        subtotal: sale.subtotal,
        discounts: sale.discounts || 0,
        tax: sale.tax || 0,
        total: sale.total,
        payment_method: sale.paymentMethod,
        tip: sale.tip || 0,
        tip_source: sale.tipSource || 'none',
        sale_by: sale.saleBy,
        notes: saleNotes,
        client_mutation_id: sale.clientMutationId || options?.clientMutationId
      }

      if (sale.clientId && uuidRegex.test(sale.clientId)) {
        insertPayload.client_id = sale.clientId
      }

      const sanitizedItems = (items || []).map(item => {
        const rawProductId = String(item.productId || item.id || '')
        const cleanProductId = stripProductIdPostfix(rawProductId)
        const isValidUuid = uuidRegex.test(cleanProductId)
        const cleanParentId = stripProductIdPostfix(item.parentId || item.parent_id || item.parent_product_id || '')
        const unitPrice = Number(item.unitPrice) || 0
        const quantity = Number(item.quantity) || 1
        const packQty = Number(item.packQuantity ?? item.pack_quantity ?? 1)
        const unitMode = item.unitMode || item.unit_mode || (rawProductId.endsWith('-half') ? 'half' : rawProductId.endsWith('-pack') ? 'pack' : 'piece')
        return {
          productId: isValidUuid ? cleanProductId : null,
          productName: item.productName || item.name || 'Artículo manual',
          quantity,
          unitPrice,
          totalPrice: Math.round(unitPrice * quantity * 100) / 100,
          parentId: uuidRegex.test(cleanParentId) ? cleanParentId : null,
          packQuantity: Number.isFinite(packQty) && packQty > 0 ? packQty : 1,
          unitMode
        }
      })

      // Confirmed retail sales are RPC-only. A sequential fallback would create
      // partial sales when a later stock/client/audit step fails.
      const { data: rpcData, error: rpcError } = await supabase.rpc('process_retail_sale_transaction', {
        p_sale: insertPayload,
        p_items: sanitizedItems,
        p_options: {
          skip_stock_deduction: Boolean(options?.skipStockDeduction),
          reserved_order_ids: options?.reservedOrderIds || [],
          client_mutation_id: insertPayload.client_mutation_id
        }
      })

      if (rpcError) throw rpcError
      if (!rpcData?.sale_id) throw new Error('La transacción de venta no devolvió un identificador de venta')
      this.invalidateRetailCatalogCache(orgId)
      return rpcData.sale_id
    } catch (error) {
      logger.error('supabase', 'Error creating retail sale', error as any)
      throw error
    }
  }

  /**
   * ✏️ Corrección atómica de un ticket ya impreso (Solo Admin y Gerencia).
   * Aplica únicamente el DELTA exacto de inventario y guarda snapshot ANTES/DESPUÉS en audit_logs.
   */
  async amendRetailSale(
    saleId: string,
    updates: {
      paymentMethod?: string
      discounts?: number
      tax?: number
      notes?: string
      referenceId?: string
    },
    items: Array<{
      productId?: string | null
      parentId?: string | null
      productName: string
      quantity: number
      packQuantity?: number
      unitMode?: string
      unitPrice: number
      totalPrice?: number
    }>,
    reason: string
  ): Promise<{ sale_id: string; revision: number; previous_total: number; total: number; stock_deltas: any[] }> {
    try {
      const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
      if (!uuidRegex.test(saleId)) {
        throw new Error('Identificador de ticket inválido (aún no sincronizado con el servidor).')
      }
      const cleanReason = (reason || '').trim()
      if (!cleanReason) {
        throw new Error('Debes indicar un motivo para modificar el ticket.')
      }

      const sanitizedItems = (items || []).map(item => {
        const cleanProductId = stripProductIdPostfix(item.productId || '')
        const cleanParentId = stripProductIdPostfix(item.parentId || '')
        const quantity = Number(item.quantity) || 0
        const packQty = Number(item.packQuantity ?? 1)
        const unitPrice = Number(item.unitPrice) || 0
        return {
          productId: uuidRegex.test(cleanProductId) ? cleanProductId : null,
          parentId: uuidRegex.test(cleanParentId) ? cleanParentId : null,
          productName: (item.productName || 'Artículo manual').trim(),
          quantity,
          packQuantity: Number.isFinite(packQty) && packQty > 0 ? packQty : 1,
          unitMode: item.unitMode || 'piece',
          unitPrice,
          totalPrice: Math.round(unitPrice * quantity * 100) / 100
        }
      })

      const { data, error } = await supabase.rpc('amend_retail_sale_transaction', {
        p_sale_id: saleId,
        p_updates: {
          payment_method: updates.paymentMethod,
          discounts: updates.discounts ?? 0,
          tax: updates.tax ?? 0,
          notes: updates.notes,
          reference_id: updates.referenceId
        },
        p_items: sanitizedItems,
        p_reason: cleanReason
      })

      if (error) throw error
      this.invalidateRetailCatalogCache()
      return data
    } catch (error) {
      logger.error('supabase', 'Error amending retail sale', error as any)
      throw error
    }
  }

  /**
   * 🚫 Anulación atómica de un ticket completo (Solo Admin y Gerencia).
   * Reintegra el 100% de las piezas exactas al inventario y deja registro en audit_logs.
   */
  async voidRetailSale(saleId: string, reason: string): Promise<{ sale_id: string; status: string; restored_stock: any[] }> {
    try {
      const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
      if (!uuidRegex.test(saleId)) {
        throw new Error('Identificador de ticket inválido.')
      }
      const cleanReason = (reason || '').trim()
      if (!cleanReason) {
        throw new Error('Debes indicar un motivo para anular el ticket.')
      }

      const { data, error } = await supabase.rpc('void_retail_sale_transaction', {
        p_sale_id: saleId,
        p_reason: cleanReason
      })

      if (error) throw error
      this.invalidateRetailCatalogCache()
      return data
    } catch (error) {
      logger.error('supabase', 'Error voiding retail sale', error as any)
      throw error
    }
  }

  /**
   * Obtiene el último ticket retail completado de la organización (para el botón rápido en POS).
   */
  async getLatestCompletedRetailSale(): Promise<any | null> {
    try {
      const orgId = this.getCurrentOrgId()
      const { data, error } = await withOrg(
        supabase.from('retail_sales').select('*, items:retail_sale_items(*)'),
        orgId
      )
        .neq('status', 'cancelled')
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle()

      if (error) throw error
      if (!data) return null

      return {
        ...data,
        tableNumber: data.table_number ?? 1,
        paymentMethod: data.payment_method,
        saleBy: data.sale_by,
        tip: data.tip,
        status: data.status || 'completed',
        revision: Number(data.revision || 1),
        editReason: data.edit_reason || null,
        items: (data.items || []).map((i: any) => ({
          ...i,
          productId: i.product_id,
          parentId: i.parent_product_id || undefined,
          productName: i.product_name,
          unitPrice: Number(i.unit_price),
          quantity: Number(i.quantity),
          packQuantity: Number(i.pack_quantity || 1),
          unitMode: i.unit_mode || 'piece',
          totalPrice: Number(i.total_price ?? (Number(i.quantity) * Number(i.unit_price)))
        })),
        created_at: data.created_at
      }
    } catch (error) {
      logger.error('supabase', 'Error fetching latest completed retail sale', error as any)
      return null
    }
  }

  async createPendingRetailSale(sale: any, items: any[]): Promise<string> {
    try {
      const orgId = this.getCurrentOrgId()
      const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

      const saleNotes = sale.clientName
        ? `${sale.notes || ''}\n[Cliente: ${sale.clientName} ${sale.clientPhone ? `(Tel: ${sale.clientPhone})` : ''}]`.trim()
        : sale.notes

      const insertPayload: any = {
        organization_id: orgId,
        table_number: sale.tableNumber,
        subtotal: sale.subtotal,
        discounts: sale.discounts || 0,
        tax: sale.tax || 0,
        total: sale.total,
        payment_method: 'pending',
        status: 'pending',
        sale_by: sale.saleBy,
        notes: saleNotes
      }

      if (sale.clientId && uuidRegex.test(sale.clientId)) {
        insertPayload.client_id = sale.clientId
      }

      const { data: saleData, error: saleError } = await supabase
        .from('retail_sales')
        .insert([insertPayload])
        .select('id')
        .single()

      if (saleError) throw saleError

      const itemsPayload = items.map(item => {
        const rawProductId = item.productId || item.id || ''
        const isValidUuid = uuidRegex.test(rawProductId)
        const unitPrice = Number(item.unitPrice) || 0
        const quantity = Number(item.quantity) || 1
        return {
          sale_id: saleData.id,
          product_id: isValidUuid ? rawProductId : null,
          product_name: item.productName || item.name || 'Artículo manual',
          quantity: quantity,
          unit_price: unitPrice,
          total_price: unitPrice * quantity
        }
      })

      const { error: itemsError } = await supabase.from('retail_sale_items').insert(itemsPayload)
      if (itemsError) throw itemsError

      return saleData.id
    } catch (error) {
      logger.error('supabase', 'Error creating pending sale', error as any)
      throw error
    }
  }

  // ==================== CRM CLIENTS & ADEUDOS ====================

  async getAllClients(): Promise<any[]> {
    const currentOrgId = this.getCurrentOrgId()
    const crmKey = this.getCrmClientsKey(currentOrgId)
    try {
      const { data, error } = await withOrg(
        supabase.from('clients').select('*'),
        currentOrgId
      ).order('name', { ascending: true })

      if (error || !data) {
        return JSON.parse(localStorage.getItem(crmKey) || '[]')
      }

      localStorage.setItem(crmKey, JSON.stringify(data))
      return data
    } catch (e) {
      return JSON.parse(localStorage.getItem(crmKey) || '[]')
    }
  }

  async createClientWithDuplicateCheck(clientData: { name: string; phone?: string; email?: string; notes?: string }, createdByUserId: string): Promise<any> {
    const orgId = this.getCurrentOrgId()
    if (!orgId) {
      throw new Error('Organization ID requerido para registrar cliente')
    }

    const existing = await this.getAllClients()
    const cleanPhone = (clientData.phone || '').trim().replace(/\D/g, '')
    const cleanName = (clientData.name || '').trim().toLowerCase()

    // 🔒 Validación Anti-Duplicación
    const duplicate = existing.find(c => {
      const p = (c.phone || '').trim().replace(/\D/g, '')
      const n = (c.name || '').trim().toLowerCase()
      if (cleanPhone && p && cleanPhone === p) return true
      if (cleanName && n && cleanName === n) return true
      return false
    })

    if (duplicate) {
      throw new Error(`⚠️ Ya existe un cliente registrado con el mismo nombre o teléfono (${duplicate.name} ${duplicate.phone || ''}).`)
    }

    const payload: any = {
      organization_id: orgId,
      name: clientData.name.trim(),
      phone: clientData.phone ? clientData.phone.trim() : null,
      email: clientData.email ? clientData.email.trim() : null,
      notes: clientData.notes ? clientData.notes.trim() : null,
      created_by: createdByUserId,
      total_spent: 0
    }

    let createdClient: any = null
    try {
      const { data, error } = await supabase.from('clients').insert([payload]).select('*').single()
      if (error) {
        // Re-intentar sin columnas extendidas si el esquema en caché no las ha actualizado aún
        const basePayload = {
          organization_id: payload.organization_id,
          name: payload.name,
          phone: payload.phone,
          email: payload.email,
          notes: payload.notes
        }
        const { data: baseData, error: baseErr } = await supabase.from('clients').insert([basePayload]).select('*').single()
        if (baseErr) throw baseErr
        createdClient = baseData
      } else {
        createdClient = data
      }
    } catch (e: any) {
      logger.warn('supabase', 'RLS o fallback en creación de cliente CRM:', e?.message)
      createdClient = { ...payload, id: `client-${Date.now()}` }
      const crmKey = this.getCrmClientsKey(orgId)
      const cached = JSON.parse(localStorage.getItem(crmKey) || '[]')
      cached.unshift(createdClient)
      localStorage.setItem(crmKey, JSON.stringify(cached))
    }


    // 📝 Log de Auditoría obligatorio de cliente creado
    await this.createAuditLog({
      userId: createdByUserId,
      action: 'CRM_CLIENT_CREATED',
      entityType: 'CLIENT',
      entityId: createdClient.id,
      newValue: { name: clientData.name, phone: clientData.phone }
    }).catch(console.error)

    return createdClient
  }

  async getClientPurchaseHistory(clientId: string, clientName: string): Promise<{ sales: any[]; pendingOrders: any[]; totalDebt: number }> {
    const sales: any[] = []
    let pendingOrders: any[] = []
    let totalDebt = 0

    try {
      const allOrders = await this.getActiveOrders()
      const searchStr = (clientName || '').toLowerCase()

      // Filtrar pedidos pendientes asociados por clientId o por nombre en notes
      pendingOrders = allOrders.filter(o => {
        const isClientMatch = (o.notes || '').toLowerCase().includes(searchStr)
        const isUnpaid = (o.pendingBalance || 0) > 0 || !o.isPaid
        return isClientMatch && isUnpaid
      })

      totalDebt = pendingOrders.reduce((sum, o) => sum + (o.pendingBalance ?? o.total ?? 0), 0)
    } catch (e) { /* ignore */ }

    return { sales, pendingOrders, totalDebt }
  }

  async addRetailPayment(payment: {
    saleId: string,
    method: string,
    amount: number,
    referenceId?: string
  }): Promise<void> {
    try {
      const { error } = await supabase.from('retail_sale_payments').insert({
        sale_id: payment.saleId,
        organization_id: this.getCurrentOrgId(),
        payment_method: payment.method,
        amount: payment.amount,
        reference_id: payment.referenceId
      })
      if (error) throw error
    } catch (error) {
      logger.error('supabase', 'Error adding retail payment', error as any)
      throw error
    }
  }

  async updateRetailStockBatch(updates: { productId: string; quantity: number }[]): Promise<void> {
    if (!updates.length) return
    try {
      const { error } = await supabase.rpc('update_retail_stock_batch', { updates })
      if (error) {
        logger.error('supabase', 'RPC update_retail_stock_batch failed', error as any)
        throw error
      }
    } catch (error) {
      logger.error('supabase', 'Error updating retail stock batch', error as any)
      throw error
    }
  }

  async updateProductStock(productId: string, newStock: number): Promise<void> {
    try {
      const { error: retailErr } = await supabase
        .from('retail_products')
        .update({ current_stock: Math.max(0, newStock), updated_at: new Date().toISOString() })
        .eq('id', productId)
        .eq('organization_id', this.getCurrentOrgId())

      if (retailErr) {
        logger.warn('supabase', 'Note: product not in retail_products or failed:', retailErr.message)
      }

      await supabase
        .from('products')
        .update({ current_stock: Math.max(0, newStock), updated_at: new Date().toISOString() })
        .eq('id', productId)
        .eq('organization_id', this.getCurrentOrgId())
    } catch (error) {
      logger.error('supabase', 'Error updating product stock', error as any)
    }
  }

  // ==================== PROMOTIONS ====================
  
  async getPromotions(): Promise<any[]> {
    try {
      const orgId = this.getCurrentOrgId()
      const { data, error } = await supabase
        .from('promotions')
        .select('*')
        .eq('organization_id', orgId)
        .order('created_at', { ascending: false })
      if (error) throw error
      return data || []
    } catch (error) {
      logger.error('supabase', 'Error fetching promotions', error as any)
      return []
    }
  }

  async createPromotion(promotion: any): Promise<string> {
    try {
      const orgId = this.getCurrentOrgId()
      const { data, error } = await supabase
        .from('promotions')
        .insert({ ...promotion, organization_id: orgId })
        .select('id')
        .single()
      if (error) throw error
      return data.id
    } catch (error) {
      logger.error('supabase', 'Error creating promotion', error as any)
      throw error
    }
  }

  async updatePromotion(id: string, updates: any): Promise<void> {
    try {
      const { error } = await supabase
        .from('promotions')
        .update(updates)
        .eq('id', id)
      if (error) throw error
    } catch (error) {
      logger.error('supabase', 'Error updating promotion', error as any)
      throw error
    }
  }

  async deletePromotion(id: string): Promise<void> {
    try {
      const { error } = await supabase
        .from('promotions')
        .delete()
        .eq('id', id)
      if (error) throw error
    } catch (error) {
      logger.error('supabase', 'Error deleting promotion', error as any)
      throw error
    }
  }

  async getActivePromotions(): Promise<any[]> {
    try {
      const orgId = this.getCurrentOrgId()
      const now = new Date().toISOString()
      const { data, error } = await supabase
        .from('promotions')
        .select('*')
        .eq('organization_id', orgId)
        .eq('is_active', true)
        .lte('start_date', now)
        .or(`end_date.is.null,end_date.gte.${now}`)
      if (error) throw error
      return data || []
    } catch (error) {
      logger.error('supabase', 'Error fetching active promotions', error as any)
      return []
    }
  }

  // ==================== COUPONS ====================

  async getCoupons(): Promise<any[]> {
    try {
      const orgId = this.getCurrentOrgId()
      const { data, error } = await supabase
        .from('coupons')
        .select('*')
        .eq('organization_id', orgId)
        .order('created_at', { ascending: false })
      if (error) throw error
      return data || []
    } catch (error) {
      logger.error('supabase', 'Error fetching coupons', error as any)
      return []
    }
  }

  async createCoupon(coupon: any): Promise<string> {
    try {
      const orgId = this.getCurrentOrgId()
      const { data, error } = await supabase
        .from('coupons')
        .insert({ ...coupon, organization_id: orgId })
        .select('id')
        .single()
      if (error) throw error
      return data.id
    } catch (error) {
      logger.error('supabase', 'Error creating coupon', error as any)
      throw error
    }
  }

  async updateCoupon(id: string, updates: any): Promise<void> {
    try {
      const { error } = await supabase
        .from('coupons')
        .update(updates)
        .eq('id', id)
      if (error) throw error
    } catch (error) {
      logger.error('supabase', 'Error updating coupon', error as any)
      throw error
    }
  }

  async deleteCoupon(id: string): Promise<void> {
    try {
      const { error } = await supabase
        .from('coupons')
        .delete()
        .eq('id', id)
      if (error) throw error
    } catch (error) {
      logger.error('supabase', 'Error deleting coupon', error as any)
      throw error
    }
  }

  async applyCoupon(code: string): Promise<any | null> {
    try {
      const orgId = this.getCurrentOrgId()
      const now = new Date().toISOString()
      const { data, error } = await supabase
        .from('coupons')
        .select('*')
        .eq('organization_id', orgId)
        .eq('code', code.toUpperCase())
        .eq('is_active', true)
        .lte('valid_from', now)
        .or(`valid_until.is.null,valid_until.gte.${now}`)
        .single()
      if (error || !data) return null
      
      if (data.max_uses && data.current_uses >= data.max_uses) return null
      return data
    } catch (error) {
      return null
    }
  }

  async consolidateLegacyVariants(): Promise<void> {
    if (!isEffectivelyOnline()) return
    try {
      const orgId = this.getCurrentOrgId()
      if (!orgId) return

      // ⛑️ FIX EGRESS: La consolidación de variantes legacy es una migración única.
      // No debe descargar toda la tabla retail_products en cada visita a Inventario.
      const flagKey = `legacy_variants_consolidated_v1_${orgId}`
      const lastRun = Number(localStorage.getItem(flagKey) || 0)
      if (Date.now() - lastRun < 24 * 60 * 60 * 1000) {
        return
      }

      const { data: products, error } = await supabase
        .from('retail_products')
        .select('id, name, current_stock, description')
        .eq('organization_id', orgId)
        .eq('active', true)

      if (error || !products || products.length === 0) return

      const getBaseName = (name: string) => name.replace(/\s*\([^)]+\)$/, '').trim()
      const getSize = (name: string) => {
        const m = name.match(/\s*\(([^)]+)\)$/)
        return m ? m[1].trim() : null
      }

      const groups: Record<string, typeof products> = {}
      products.forEach(p => {
        const base = getBaseName(p.name)
        if (!groups[base]) groups[base] = []
        groups[base].push(p)
      })

      let anyConsolidated = false
      for (const [baseName, items] of Object.entries(groups)) {
        if (items.length <= 1) continue

        const hasSizes = items.some(item => getSize(item.name) !== null)
        if (!hasSizes) continue

        const master = items[0]
        const otherItems = items.slice(1)

        const totalStock = items.reduce((sum, item) => sum + (item.current_stock || 0), 0)

        const sizes: Record<string, number> = {}
        items.forEach(item => {
          const sz = getSize(item.name) || 'Única'
          sizes[sz] = (sizes[sz] || 0) + (item.current_stock || 0)
        })

        let descObj: any = {}
        if (master.description && master.description.startsWith('{') && master.description.endsWith('}')) {
          try {
            descObj = JSON.parse(master.description)
          } catch (e) { /* ignore */ }
        } else {
          descObj.description = master.description || ''
        }
        descObj.sizes = { ...(descObj.sizes || {}), ...sizes }

        await supabase.from('retail_products').update({
          name: baseName,
          current_stock: totalStock,
          description: JSON.stringify(descObj)
        }).eq('id', master.id)

        const otherIds = otherItems.map(item => item.id)
        await supabase.from('retail_products').update({
          active: false
        }).in('id', otherIds)

        anyConsolidated = true
        logger.info('supabase', `Consolidated legacy sizes for ${baseName} under master ID ${master.id}`)
      }

      try {
        localStorage.setItem(flagKey, String(Date.now()))
      } catch { /* ignore */ }

      if (anyConsolidated) {
        this.invalidateRetailCatalogCache(orgId)
      }
    } catch (err) {
      logger.error('supabase', 'Error during database consolidation of variants', err as any)
    }
  }
}

// Singleton export
const supabaseService = new SupabaseService()
export default supabaseService
