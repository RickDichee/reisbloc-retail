// Servicio para gestión de auditoría
import supabaseService from './supabaseService'
import logger from '@/utils/logger'

export type AuditSeverity = 'info' | 'warning' | 'critical'

interface AuditLog {
  id?: string;
  userId: string;
  action: string;
  entityType: string;
  entityId: string;
  oldValue?: any;
  newValue?: any;
  ipAddress?: string;
  deviceId?: string;
  timestamp?: Date;
  created_at?: string;
}

/**
 * Calcula un digest SHA-256 tamper-evident del evento de auditoría (SOC 2 Processing Integrity).
 */
async function computeIntegrityHash(payload: {
  userId: string;
  action: string;
  entityType: string;
  entityId: string;
  oldValue?: any;
  newValue?: any;
  recordedAt: string;
}): Promise<string> {
  const canonical = JSON.stringify(payload)
  try {
    if (typeof crypto !== 'undefined' && crypto.subtle) {
      const bytes = new TextEncoder().encode(canonical)
      const digest = await crypto.subtle.digest('SHA-256', bytes)
      return Array.from(new Uint8Array(digest))
        .map(b => b.toString(16).padStart(2, '0'))
        .join('')
    }
  } catch {
    // Fallback below if Web Crypto is unavailable
  }
  // Deterministic non-crypto fallback (32-bit FNV-1a) for restricted contexts
  let hash = 0x811c9dc5
  for (let i = 0; i < canonical.length; i++) {
    hash ^= canonical.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193)
  }
  return `fnv1a_${(hash >>> 0).toString(16).padStart(8, '0')}`
}

class AuditService {
  /**
   * Registra una acción en el log de auditoría inmutable (append-only)
   * con huella SHA-256 tamper-evident.
   */
  async logAction(
    userId: string,
    action: string,
    entityType: string,
    entityId: string,
    oldValue?: any,
    newValue?: any,
    deviceId?: string,
    severity: AuditSeverity = 'info'
  ): Promise<void> {
    try {
      const now = new Date()
      const recordedAt = now.toISOString()
      const integrityHash = await computeIntegrityHash({
        userId: userId || '',
        action,
        entityType,
        entityId: entityId || '',
        oldValue,
        newValue,
        recordedAt,
      })

      const enrichedNewValue =
        newValue && typeof newValue === 'object' && !Array.isArray(newValue)
          ? {
              ...newValue,
              _integrity: {
                alg: integrityHash.startsWith('fnv1a_') ? 'FNV1A-32' : 'SHA-256',
                hash: integrityHash,
                recordedAt,
                severity,
                v: 1,
              },
            }
          : {
              value: newValue,
              _integrity: {
                alg: integrityHash.startsWith('fnv1a_') ? 'FNV1A-32' : 'SHA-256',
                hash: integrityHash,
                recordedAt,
                severity,
                v: 1,
              },
            }

      const auditLog = {
        userId: userId || '',
        action,
        entityType,
        entityId: entityId || '',
        oldValue,
        newValue: enrichedNewValue,
        deviceId,
        timestamp: now,
      };

      // Guardar en Supabase via supabaseService (tabla append-only)
      await supabaseService.createAuditLog(auditLog as any);

      // Log en consola para desarrollo
      logger.info('audit', `Audit log: ${action} on ${entityType}/${entityId} [${severity}]`)
    } catch (error) {
      logger.error('audit', 'Error logging audit', error as any);
    }
  }

  /**
   * Registra eliminación de producto con restricción de tiempo
   */
  async logProductDeletion(
    userId: string,
    productId: string,
    productName: string,
    minutesElapsed: number,
    deviceId?: string,
    reason?: string
  ): Promise<void> {
    await this.logAction(
      userId,
      'DELETE_PRODUCT_FROM_ORDER',
      'ORDER_ITEM',
      productId,
      { name: productName, minutesElapsed },
      { deletedAt: new Date(), reason },
      deviceId
    );
  }

  /**
   * Registra cambios de inventario
   */
  async logInventoryChange(
    userId: string,
    productId: string,
    productName: string,
    quantityBefore: number,
    quantityAfter: number,
    _reason: string,
    deviceId?: string
  ): Promise<void> {
    await this.logAction(
      userId,
      'INVENTORY_CHANGE',
      'PRODUCT',
      productId,
      { quantity: quantityBefore, name: productName },
      { quantity: quantityAfter },
      deviceId
    );
  }

  /**
   * Registra modificación de usuario
   */
  async logUserModification(
    userId: string,
    modifiedUserId: string,
    changes: any,
    deviceId?: string
  ): Promise<void> {
    await this.logAction(
      userId,
      'USER_MODIFIED',
      'USER',
      modifiedUserId,
      undefined,
      changes,
      deviceId
    );
  }

  /**
   * Registra cierre de caja / arqueo diario
   */
  async logDailyClose(
    userId: string,
    closeId: string,
    totalSales: number,
    totalCash: number,
    totalDigital: number,
    deviceId?: string,
    meta?: { totalCard?: number; totalDiscounts?: number; transactionCount?: number; notes?: string }
  ): Promise<void> {
    await this.logAction(
      userId,
      'DAILY_CLOSE',
      'DAILY_CLOSE',
      closeId,
      undefined,
      {
        totalSales,
        totalCash,
        totalDigital,
        ...(meta || {}),
        timestamp: new Date().toISOString(),
      },
      deviceId,
      'critical'
    );
  }

  /**
   * Registra ajuste de caja
   */
  async logCashAdjustment(
    userId: string,
    amount: number,
    reason: string,
    type: 'income' | 'expense',
    deviceId?: string
  ): Promise<void> {
    await this.logAction(
      userId,
      'CASH_ADJUSTMENT',
      'ADJUSTMENT',
      `adj_${Date.now()}`,
      undefined,
      { amount, reason, type },
      deviceId,
      'warning'
    );
  }

  /**
   * Registra descuento o ajuste manual de precio en POS (SOC 2 Processing Integrity)
   */
  async logDiscountApplied(
    userId: string,
    entityId: string,
    payload: {
      itemId: string;
      productName: string;
      oldPrice: number;
      newPrice: number;
      isException: boolean;
      adjustedBy?: string;
      userRole?: string;
    },
    deviceId?: string
  ): Promise<void> {
    await this.logAction(
      userId,
      payload.isException ? 'POS_SPECIAL_PRICE_EXCEPTION_APPLIED' : 'POS_PRICE_ADJUSTED',
      'POS',
      entityId,
      { unitPrice: payload.oldPrice, productName: payload.productName },
      {
        ...payload,
        difference: Number((payload.newPrice - payload.oldPrice).toFixed(2)),
      },
      deviceId,
      payload.isException ? 'warning' : 'info'
    );
  }

  /**
   * Registra cancelación/anulación de ticket o venta
   */
  async logSaleCancellation(
    userId: string,
    saleId: string,
    payload: { reason?: string; previousTotal?: number; cancelledBy?: string },
    deviceId?: string
  ): Promise<void> {
    await this.logAction(
      userId,
      'SALE_CANCELLED_CLIENT_TRACE',
      'SALE',
      saleId,
      { total: payload.previousTotal },
      { reason: payload.reason || 'Anulación desde POS', cancelledBy: payload.cancelledBy },
      deviceId,
      'critical'
    );
  }

  /**
   * Registra enmienda / corrección de ticket
   */
  async logSaleAmendment(
    userId: string,
    saleId: string,
    payload: { previousTotal?: number; newTotal?: number; stockDeltasCount?: number; amendedBy?: string },
    deviceId?: string
  ): Promise<void> {
    await this.logAction(
      userId,
      'SALE_AMENDED_CLIENT_TRACE',
      'SALE',
      saleId,
      { total: payload.previousTotal },
      {
        newTotal: payload.newTotal,
        stockDeltasCount: payload.stockDeltasCount,
        amendedBy: payload.amendedBy,
      },
      deviceId,
      'warning'
    );
  }

  /**
   * Obtiene logs de auditoría con filtros
   */
  async getLogs(
    filters: {
      userId?: string;
      entityType?: string;
      action?: string;
      dateFrom?: Date;
      dateTo?: Date;
      limit?: number;
    }
  ): Promise<AuditLog[]> {
    try {
      // Obtener todos los logs (limit es opcional, default 100)
      let logs = await supabaseService.getAuditLogs?.(filters.limit || 100) || []

      // Aplicar filtros localmente
      if (filters.userId) {
        logs = logs.filter((log: any) => log.user_id === filters.userId)
      }
      if (filters.entityType) {
        logs = logs.filter((log: any) => log.table_name === filters.entityType)
      }
      if (filters.action) {
        logs = logs.filter((log: any) => log.action === filters.action)
      }
      if (filters.dateFrom) {
        logs = logs.filter((log: any) => new Date(log.created_at) >= filters.dateFrom!)
      }
      if (filters.dateTo) {
        logs = logs.filter((log: any) => new Date(log.created_at) <= filters.dateTo!)
      }

      // Mapear campos de Supabase a formato local
      return logs.map((log: any) => ({
        id: log.id,
        userId: log.user_id,
        action: log.action,
        entityType: log.table_name,
        entityId: log.record_id,
        oldValue: log.changes?.old,
        newValue: log.changes?.new,
        ipAddress: log.ip_address,
        deviceId: undefined,
        timestamp: new Date(log.created_at),
      }))
    } catch (error) {
      logger.error('audit', 'Error getting audit logs', error as any)
      return []
    }
  }

  /**
   * Genera reporte de auditoría
   */
  async generateAuditReport(
    dateFrom: Date,
    dateTo: Date,
    userId?: string
  ): Promise<any> {
    const logs = await this.getLogs({
      userId,
      dateFrom,
      dateTo,
      limit: 1000,
    });

    return {
      period: { from: dateFrom, to: dateTo },
      totalActions: logs.length,
      byAction: this.groupBy(logs, 'action'),
      byUser: this.groupBy(logs, 'userId'),
      byEntityType: this.groupBy(logs, 'entityType'),
      logs,
    };
  }

  /**
   * Helper para agrupar arrays
   */
  private groupBy(arr: any[], key: string): any {
    return arr.reduce((result, item) => {
      const group = item[key];
      if (!result[group]) {
        result[group] = [];
      }
      result[group].push(item);
      return result;
    }, {});
  }
}

export default new AuditService();
