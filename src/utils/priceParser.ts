export interface ParsedProductDescription {
  description: string
  packPrice?: number
  bulkPrice?: number
  wholesalePrice?: number
  packQty?: number
  bulkQty?: number
  packagesPerBulk?: number
  wholesaleMinQty?: number
  sizes?: Record<string, number>
}

export function parseProductDescription(descriptionText: string | null | undefined): ParsedProductDescription {
  if (!descriptionText) {
    return {
      description: '',
      packPrice: undefined,
      bulkPrice: undefined,
      packQty: undefined,
      bulkQty: undefined,
      packagesPerBulk: undefined,
      wholesalePrice: undefined,
      wholesaleMinQty: undefined,
      sizes: undefined,
    }
  }
  try {
    const trimmed = descriptionText.trim()
    if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
      const parsed = JSON.parse(trimmed)
      const parsedPackQty = Number(parsed.packQty ?? parsed.pack_quantity)
      const parsedBulkQty = Number(parsed.bulkQty ?? parsed.bulk_qty)
      const parsedPackagesPerBulk = Number(parsed.packagesPerBulk ?? parsed.packages_per_bulk)
      const parsedWholesaleMin = Number(parsed.wholesaleMinQty ?? parsed.wholesale_min_qty)

      return {
        description: parsed.description || '',
        packPrice: parsed.packPrice !== undefined && parsed.packPrice !== null ? Number(parsed.packPrice) : undefined,
        bulkPrice: parsed.bulkPrice !== undefined && parsed.bulkPrice !== null ? Number(parsed.bulkPrice) : undefined,
        wholesalePrice: parsed.wholesalePrice !== undefined && parsed.wholesalePrice !== null ? Number(parsed.wholesalePrice) : undefined,
        // NUNCA inventar un valor default (ej. 6 o 10): devolver undefined si no está configurado explícitamente
        packQty: Number.isFinite(parsedPackQty) && parsedPackQty > 0 ? parsedPackQty : undefined,
        bulkQty: Number.isFinite(parsedBulkQty) && parsedBulkQty > 0 ? parsedBulkQty : undefined,
        packagesPerBulk: Number.isFinite(parsedPackagesPerBulk) && parsedPackagesPerBulk > 0 ? parsedPackagesPerBulk : undefined,
        wholesaleMinQty: Number.isFinite(parsedWholesaleMin) && parsedWholesaleMin > 0 ? parsedWholesaleMin : undefined,
        sizes: parsed.sizes,
      }
    }
  } catch {
    // plain text description
  }
  return {
    description: descriptionText,
    packPrice: undefined,
    bulkPrice: undefined,
    packQty: undefined,
    bulkQty: undefined,
    packagesPerBulk: undefined,
    wholesalePrice: undefined,
    wholesaleMinQty: undefined,
    sizes: undefined,
  }
}

export default parseProductDescription
