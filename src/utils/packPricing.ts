import { Product } from '@/types/index'
import { parseProductDescription } from './priceParser'

export interface ResolvedPackPricing {
  /** Piezas explícitas configuradas en el producto (> 1), o null si no tiene configuración de paquete */
  explicitPackQty: number | null
  /** Piezas efectivas a usar: explicitPackQty si está configurado, o overridePackQty, o 1 (NUNCA 10 inventado) */
  packQty: number
  /** true solo cuando el producto tiene configuradas > 1 piezas por paquete */
  hasConfiguredPackQty: boolean
  /** Cantidad de piezas para medio paquete (redondeo seguro >= 1) */
  halfPackQty: number
  /** true si packQty es impar (ej. 15 -> medio paquete son 8 pzas, conviene avisar al operador) */
  isOddPack: boolean
  /** Precio unitario por pieza dentro del paquete */
  unitPiecePrice: number
  /** Precio total del paquete completo */
  fullPackagePrice: number
  /** Precio del medio paquete */
  halfPackagePrice: number
}

/**
 * Limpia sufijos internos de carrito ('-pack', '-half') para obtener el UUID base del producto padre.
 */
export function stripProductIdPostfix(rawId?: string | null): string {
  if (!rawId) return ''
  return String(rawId).replace(/-(pack|half)$/i, '').trim()
}

/**
 * Lee el número REAL de piezas por paquete configurado en el producto.
 * Prioridad:
 *   1. product.packQuantity
 *   2. product.pack_quantity
 *   3. description JSON -> packQty / pack_quantity
 *   4. wholesaleMinQty / wholesale_min_qty (solo si > 1)
 *
 * IMPORTANTE: NUNCA inventa 10 ni 6. Si el producto no tiene piezas configuradas (> 1),
 * devuelve null para que el POS/UI advierta o pida confirmación en lugar de cobrar/descontar
 * una cantidad incorrecta de piezas.
 */
export function getExplicitPackQuantity(product: Partial<Product> | any): number | null {
  if (!product) return null
  const parsedDesc = parseProductDescription(product.description || '')

  const candidates = [
    Number(product.packQuantity),
    Number(product.pack_quantity),
    Number(parsedDesc.packQty),
    Number(product.wholesaleMinQty),
    Number(product.wholesale_min_qty),
  ]

  for (const val of candidates) {
    if (Number.isFinite(val) && val > 1) {
      return Math.round(val)
    }
  }

  return null
}

/**
 * Calcula precios y piezas de paquete usando SIEMPRE el packQuantity real del producto
 * (ej. 6, 8, 10, 12, 15, 20, etc.). Jamás divide ni multiplica por un "10" hardcoded.
 */
export function resolveProductPackPricing(
  product: Partial<Product> | any,
  overridePackQty?: number
): ResolvedPackPricing {
  const parsedDesc = parseProductDescription(product?.description || '')
  const explicitPackQty = getExplicitPackQuantity(product)
  const validOverride =
    overridePackQty !== undefined && Number.isFinite(overridePackQty) && overridePackQty > 0
      ? Math.round(overridePackQty)
      : null

  const packQty = explicitPackQty ?? validOverride ?? 1
  const hasConfiguredPackQty = explicitPackQty !== null && explicitPackQty > 1

  let extractedPriceFromName: number | null = null
  const nameStr = String(product?.name || '')
  if (nameStr.includes('$')) {
    const afterDollar = nameStr.split('$')[1] || ''
    const pNum = parseFloat(afterDollar)
    if (!isNaN(pNum) && pNum > 0) extractedPriceFromName = pNum
  }

  const rawPrice = Number(product?.price || 0)
  const wholesalePrice = Number(
    product?.wholesalePrice || product?.wholesale_price || parsedDesc.wholesalePrice || 0
  )
  const rawPackPrice = Number(
    product?.packPrice || product?.pack_price || parsedDesc.packPrice || 0
  )
  const explicitHalfPackPrice = Number(
    product?.halfPackPrice || product?.half_pack_price || 0
  )

  let unitPiecePrice = rawPrice
  if (extractedPriceFromName !== null && extractedPriceFromName > 0) {
    unitPiecePrice = extractedPriceFromName
  } else if (rawPackPrice > 0) {
    // Si rawPackPrice es el precio del paquete completo (mayor al doble del precio base),
    // dividir entre el packQty REAL (ej. 12 o 15), NUNCA entre 10 fijo.
    if (rawPrice > 0 && rawPackPrice > rawPrice * 2 && packQty > 1) {
      unitPiecePrice = Math.round((rawPackPrice / packQty) * 100) / 100
    } else {
      unitPiecePrice = rawPackPrice
    }
  } else if (wholesalePrice > 0) {
    unitPiecePrice = wholesalePrice
  }

  let fullPackagePrice =
    rawPackPrice > 0 && rawPackPrice > unitPiecePrice * 1.5
      ? Math.round(rawPackPrice * 100) / 100
      : Math.round(unitPiecePrice * packQty * 100) / 100

  if (rawPrice > 200 && rawPrice > unitPiecePrice * 2 && rawPackPrice === 0) {
    fullPackagePrice = Math.round(rawPrice * 100) / 100
  }

  const halfPackQty = packQty > 1 ? Math.max(1, Math.round(packQty / 2)) : 1
  const isOddPack = packQty > 1 && packQty % 2 !== 0
  const halfPackagePrice =
    explicitHalfPackPrice > 0
      ? Math.round(explicitHalfPackPrice * 100) / 100
      : Math.round(unitPiecePrice * halfPackQty * 100) / 100

  return {
    explicitPackQty,
    packQty,
    hasConfiguredPackQty,
    halfPackQty,
    isOddPack,
    unitPiecePrice,
    fullPackagePrice,
    halfPackagePrice,
  }
}
