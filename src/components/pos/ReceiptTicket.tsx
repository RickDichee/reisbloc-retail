import { useEffect, useRef } from 'react'
import { Order, Product } from '@/types/index'
import { useAppStore } from '@/store/appStore'
import {
  BRANDING,
  checkIsModaMiel,
  checkIsLosChunches,
  checkIsJuguetes,
  checkIsCombosCafe,
  MODA_MIEL_THEME,
  LOS_CHUNCHES_THEME,
  JUGUETES_THEME,
  COMBOS_CAFE_THEME,
  DEFAULT_THEME
} from '@/config/branding'

interface ReceiptTicketProps {
  order: Order
  products: Product[]
  saleTotal: number
  paymentMethod: string
  authCode?: string
  last4?: string
  tableNumber: number
  businessName?: string
  address?: string
  phone?: string
  secondaryPhone?: string
  clientName?: string
  clientPhone?: string
  width?: number
  logoUrl?: string
  organizationId?: string
  date?: string | Date
  isReprint?: boolean
  revision?: number
  editReason?: string
}

export default function ReceiptTicket({
  order,
  products,
  saleTotal,
  paymentMethod,
  authCode,
  last4,
  tableNumber,
  businessName,
  address = '',
  phone = '',
  secondaryPhone = '',
  clientName = '',
  clientPhone = '',
  width,
  logoUrl,
  organizationId,
  date,
  isReprint = false,
  revision,
  editReason,
}: ReceiptTicketProps) {
  const receiptRef = useRef<HTMLDivElement>(null)
  const { organizationSettings, currentUser } = useAppStore()

  // Identificación estricta de tenant para evitar cualquier mezcla entre clientes (ej. Los Chunches vs San Judas Tadeo)
  const activeOrgHint = [
    organizationId,
    currentUser?.organizationId,
    organizationSettings?.id,
    organizationSettings?.slug,
    organizationSettings?.name,
    businessName,
  ]
    .filter(Boolean)
    .join(' ')

  const isJuguetesTenant = activeOrgHint
    ? checkIsJuguetes('', '', '', activeOrgHint)
    : BRANDING.isJuguetes
  const isLosChunchesTenant = !isJuguetesTenant && (
    activeOrgHint
      ? checkIsLosChunches('', '', '', activeOrgHint)
      : BRANDING.isLosChunches
  )
  const isModaMielTenant = !isJuguetesTenant && !isLosChunchesTenant && (
    activeOrgHint
      ? checkIsModaMiel('', '', '', activeOrgHint)
      : BRANDING.isModaMiel
  )
  const isCombosCafeTenant = !isJuguetesTenant && !isLosChunchesTenant && !isModaMielTenant && (
    activeOrgHint
      ? checkIsCombosCafe('', '', '', activeOrgHint)
      : BRANDING.isCombosCafe
  )

  const resolvedTheme = isModaMielTenant
    ? MODA_MIEL_THEME
    : isJuguetesTenant
    ? JUGUETES_THEME
    : isLosChunchesTenant
    ? LOS_CHUNCHES_THEME
    : isCombosCafeTenant
    ? COMBOS_CAFE_THEME
    : DEFAULT_THEME

  const defaultName = (
    isModaMielTenant
      ? 'MODA MIEL MX'
      : isJuguetesTenant
      ? 'JUGUETES Y NOVEDADES SAN JUDAS TADEO'
      : isLosChunchesTenant
      ? 'LOS CHUNCHES DE CONS'
      : isCombosCafeTenant
      ? 'COMBOS + CAFÉ'
      : BRANDING.appName
  ).toUpperCase()

  const ticketBusinessName = businessName || organizationSettings?.ticketBusinessName || organizationSettings?.businessName || organizationSettings?.name || defaultName
  const ticketShowLogo = organizationSettings?.ticketShowLogo ?? true
  const defaultAddress = resolvedTheme.locationBadge || ''
  const ticketAddress = address || organizationSettings?.ticketAddress || defaultAddress

  const defaultPhone = isModaMielTenant
    ? '+52 445 145 7252'
    : isJuguetesTenant
    ? '(442) 600-3500'
    : isLosChunchesTenant
    ? '(443) 124-4490'
    : isCombosCafeTenant
    ? '+52 1 445 195 1630'
    : ''
  const rawTicketPhone = phone || organizationSettings?.ticketPhone || defaultPhone
  const ticketPhone = rawTicketPhone.toLowerCase().includes('por configurar') ? defaultPhone : rawTicketPhone

  const defaultSecondaryPhone = isModaMielTenant
    ? '+52 445 105 0265'
    : (resolvedTheme.receiptWhatsappSecondary || '')
  const rawSecondaryPhone = secondaryPhone || organizationSettings?.ticketSecondaryPhone || defaultSecondaryPhone
  const ticketSecondaryPhone = rawSecondaryPhone.toLowerCase().includes('por configurar') ? defaultSecondaryPhone : rawSecondaryPhone
  const ticketFooterMsg = organizationSettings?.ticketFooterMsg || '¡Gracias por su compra!'
  const ticketWidth = width || organizationSettings?.ticketPrinterWidth || (typeof window !== 'undefined' ? (parseInt(localStorage.getItem('preferred_ticket_width') || '80') || 80) : 80) || 80

  // Ancho imprimible real: 80mm (72mm área neta) y 58mm (46mm área neta con 1mm de margen de seguridad)
  const is80mm = ticketWidth >= 70
  const printableWidth = is80mm ? 72 : 46

  // Resolver logo del ticket garantizando que NUNCA se cruce la imagen de otro tenant
  const resolvedTicketLogo = (() => {
    const candidate = logoUrl || organizationSettings?.ticketLogoUrl || organizationSettings?.logoUrl || ''
    if (isJuguetesTenant) {
      // Si es San Judas Tadeo, usar el diseño completo de ticket (medallón + tipografía oficial) y jamás permitir imagen de chunches
      if (candidate && !candidate.includes('chunches') && !candidate.includes('juguetes-san-judas-logo')) {
        return candidate
      }
      return '/images/sanjudas-ticket-logo.png'
    }
    if (isLosChunchesTenant) {
      if (candidate && !candidate.includes('sanjudas') && !candidate.includes('juguetes')) {
        return candidate
      }
      return '/images/los_chunches.jpeg'
    }
    if (isModaMielTenant) {
      return candidate || '/images/moda-miel-mx-logo.jpeg'
    }
    if (isCombosCafeTenant) {
      if (candidate && !candidate.includes('sanjudas') && !candidate.includes('chunches') && !candidate.includes('moda-miel')) {
        return candidate
      }
      return '/images/combos-cafe/logo.jpeg'
    }
    return candidate || resolvedTheme.ticketLogoUrl || BRANDING.ticketLogoUrl || BRANDING.logoUrl
  })()

  const registerName = (() => {
    const customNames = organizationSettings?.cashRegisters
    if (customNames && typeof customNames === 'object') {
      return customNames[tableNumber.toString()] || `Caja ${tableNumber}`
    }
    return `Caja ${tableNumber}`
  })()

  // Agrupar items por categoría
  const itemsByCategory = order.items.reduce((acc, item) => {
    const product = products.find(p => p.id === item.productId)
    const category = product?.category || 'General'
    const itemSku = (item as any).sku || product?.sku || product?.barcode || (item as any).barcode || ''
    if (!acc[category]) acc[category] = []
    acc[category].push({
      ...item,
      productName: product?.name || (item as any).name || item.productName || 'Producto',
      sku: itemSku
    })
    return acc
  }, {} as Record<string, any[]>)

  const ticketId = (order.id || '').replace(/^ticket-/, '').replace(/^sale-/, '').slice(0, 8).toUpperCase()
  const ticketFolio = tableNumber ? `TK-${tableNumber}-${ticketId}` : `TK-${ticketId}`
  const barcodeUrl = `https://bwipjs-api.metafloor.com/?bcid=code128&text=${encodeURIComponent(ticketFolio)}&scale=2&height=12&includetext`

  useEffect(() => {
    const timer = setTimeout(() => {
      if (receiptRef.current) {
        const printWindow = window.open('', '_blank', 'width=450,height=650,left=150,top=100')
        if (printWindow) {
          printWindow.document.write(`
            <!DOCTYPE html>
            <html>
            <head>
              <meta charset="UTF-8">
              <base href="${typeof window !== 'undefined' ? window.location.origin : ''}/">
              <title>Ticket_${ticketId}</title>
              <style>
                * {
                  margin: 0;
                  padding: 0;
                  box-sizing: border-box !important;
                  color: #000 !important;
                  -webkit-print-color-adjust: exact !important;
                  print-color-adjust: exact !important;
                }
                @page {
                  size: auto;
                  margin: 0mm !important;
                }
                html, body {
                  width: 100% !important;
                  max-width: ${printableWidth}mm !important;
                  margin: 0 auto !important;
                  padding: 0 1mm !important;
                  background: #fff !important;
                  font-family: 'Consolas', 'Courier New', monospace, system-ui;
                  font-weight: 700;
                  font-size: ${is80mm ? '11px' : '9.5px'};
                  line-height: 1.25;
                  text-align: left;
                  overflow: visible !important;
                }
                .receipt-ticket {
                  width: 100% !important;
                  max-width: 100% !important;
                  margin: 0 auto !important;
                  padding: 0 !important;
                  box-sizing: border-box !important;
                  page-break-inside: avoid !important;
                  break-inside: avoid !important;
                }
                @media print {
                  html, body {
                    width: 100% !important;
                    max-width: ${printableWidth}mm !important;
                    margin: 0 auto !important;
                    padding: 0 1mm !important;
                  }
                  .receipt-ticket {
                    width: 100% !important;
                    max-width: 100% !important;
                  }
                }
              </style>
            </head>
            <body>
              ${receiptRef.current.innerHTML}
            </body>
            </html>
          `)
          printWindow.document.close()
          setTimeout(() => {
            try {
              printWindow.focus()
              printWindow.print()
            } catch (e) { /* ignore */ }
          }, 300)
        }
      }
    }, 400)

    return () => clearTimeout(timer)
  }, [organizationSettings, printableWidth, ticketId, ticketWidth, is80mm])

  return (
    <div
      ref={receiptRef}
      className="receipt-ticket"
      style={{
        width: '100%',
        maxWidth: `${printableWidth}mm`,
        margin: '0 auto',
        padding: '1mm 1.5mm',
        fontFamily: "'Consolas', 'Courier New', monospace, system-ui",
        fontWeight: 700,
        fontSize: is80mm ? '11px' : '9.5px',
        lineHeight: '1.25',
        backgroundColor: '#fff',
        color: '#000',
        boxSizing: 'border-box',
        wordBreak: 'break-word',
        overflowWrap: 'break-word'
      }}
    >
      {/* Header Térmico Alto Contraste */}
      <div style={{ textAlign: 'center', marginBottom: '5px', borderBottom: '2px dashed #000', paddingBottom: '4px' }}>
        {ticketShowLogo && (
          <img
            src={resolvedTicketLogo}
            alt={ticketBusinessName}
            style={{
              width: (isJuguetesTenant || isLosChunchesTenant) ? (is80mm ? '56mm' : '38mm') : isCombosCafeTenant ? (is80mm ? '42mm' : '28mm') : (is80mm ? '44mm' : '30mm'),
              maxWidth: '90%',
              height: isCombosCafeTenant ? (is80mm ? '42mm' : '28mm') : 'auto',
              maxHeight: (isJuguetesTenant || isLosChunchesTenant) ? (is80mm ? '58mm' : '40mm') : (is80mm ? '44mm' : '30mm'),
              marginBottom: '4px',
              borderRadius: isJuguetesTenant ? '0px' : (isLosChunchesTenant || isCombosCafeTenant) ? '50%' : '6px',
              border: isCombosCafeTenant ? '1.5px solid #000' : undefined,
              filter: isCombosCafeTenant ? 'contrast(1.3) grayscale(100%)' : undefined,
              objectFit: isCombosCafeTenant ? 'cover' : 'contain',
              display: 'block',
              margin: '0 auto 4px auto'
            }}
          />
        )}
        <div style={{ fontWeight: 900, fontSize: is80mm ? '14px' : '11.5px', textTransform: 'uppercase', letterSpacing: '0.2px', color: '#000', wordBreak: 'break-word' }}>
          {ticketBusinessName}
        </div>
        {isCombosCafeTenant && (
          <div style={{
            display: 'inline-block',
            marginTop: '3px',
            marginBottom: '2px',
            padding: '1.5px 6px',
            border: '1.5px solid #000',
            borderRadius: '3px',
            fontSize: is80mm ? '9.5px' : '8px',
            fontWeight: 900,
            letterSpacing: '0.4px',
            textTransform: 'uppercase'
          }}>
            ☕ TICKET DE CONSUMO · 80MM
          </div>
        )}
        {resolvedTheme.tagline && (
          <div style={{ fontSize: is80mm ? '9.5px' : '8px', fontWeight: 900, textTransform: 'uppercase', letterSpacing: '0.4px', color: '#111', marginTop: '1px' }}>
            ★ {resolvedTheme.tagline} ★
          </div>
        )}
        <div style={{ fontSize: is80mm ? '11px' : '9.5px', fontWeight: 900, marginTop: '2px', color: '#000', wordBreak: 'break-word', letterSpacing: '0.2px' }}>
          {ticketAddress}
        </div>
        {ticketPhone && (
          <div style={{ fontSize: is80mm ? '10.5px' : '9px', fontWeight: 800, marginTop: '2px', color: '#000' }}>
            {ticketPhone.toLowerCase().includes('tel') || ticketPhone.toLowerCase().includes('whatsapp') ? ticketPhone : `Tel / WhatsApp: ${ticketPhone}`}
          </div>
        )}
        {ticketSecondaryPhone && (
          <div style={{ fontSize: is80mm ? '10.5px' : '9px', fontWeight: 800, marginTop: '1px', color: '#000' }}>
            {ticketSecondaryPhone.toLowerCase().includes('tel') || ticketSecondaryPhone.toLowerCase().includes('whatsapp') ? ticketSecondaryPhone : `Tel / WhatsApp: ${ticketSecondaryPhone}`}
          </div>
        )}
      </div>

      {/* Info Ticket */}
      <div style={{ marginBottom: '5px', fontSize: is80mm ? '10px' : '8.5px', borderBottom: '1px solid #000', paddingBottom: '4px', color: '#000' }}>
        {revision && revision > 1 ? (
          <div style={{ textAlign: 'center', fontWeight: 900, fontSize: is80mm ? '10.5px' : '9px', border: '2px solid #000', padding: '2px 3px', marginBottom: '3px', letterSpacing: '0.4px', backgroundColor: '#f5f5f5' }}>
            *** TICKET CORREGIDO (REV. {revision}) ***
          </div>
        ) : isReprint ? (
          <div style={{ textAlign: 'center', fontWeight: 900, fontSize: is80mm ? '10.5px' : '9px', border: '1.5px dashed #000', padding: '1.5px 3px', marginBottom: '3px', letterSpacing: '0.5px', backgroundColor: '#f5f5f5' }}>
            *** REIMPRESIÓN / COPIA ***
          </div>
        ) : null}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '4px' }}>
          <span style={{ fontWeight: 900 }}>FOLIO: #{ticketId}</span>
          <span style={{ marginLeft: 'auto', fontWeight: 900 }}>{registerName}</span>
        </div>
        <div>FECHA: {date ? new Date(date).toLocaleString('es-MX', { dateStyle: 'short', timeStyle: 'short' }) : (order as any).createdAt ? new Date((order as any).createdAt).toLocaleString('es-MX', { dateStyle: 'short', timeStyle: 'short' }) : new Date().toLocaleString('es-MX', { dateStyle: 'short', timeStyle: 'short' })}</div>
        {(isReprint || (revision && revision > 1)) && (
          <div style={{ fontSize: is80mm ? '9px' : '7.5px', color: '#333', fontWeight: 800 }}>
            {revision && revision > 1 ? 'CORREGIDO' : 'REIMPRESO'}: {new Date().toLocaleString('es-MX', { dateStyle: 'short', timeStyle: 'short' })}
          </div>
        )}
        {revision && revision > 1 && editReason && (
          <div style={{ fontSize: is80mm ? '8.5px' : '7.5px', color: '#222', fontWeight: 700, wordBreak: 'break-word' }}>
            MOTIVO: {editReason}
          </div>
        )}
        {clientName && <div style={{ fontWeight: 900, marginTop: '2px', wordBreak: 'break-word' }}>CLIENTE: {clientName.toUpperCase()} {clientPhone ? `(${clientPhone})` : ''}</div>}
      </div>

      {/* Desglose de Artículos */}
      <div style={{ marginBottom: '5px', borderBottom: '2px dashed #000', paddingBottom: '4px' }}>
        {Object.entries(itemsByCategory).map(([category, items]) => (
          <div key={category} style={{ marginBottom: '4px' }}>
            <div style={{ fontWeight: 900, fontSize: is80mm ? '11px' : '9px', textTransform: 'uppercase', color: '#000', borderBottom: '1px solid #000', padding: '1px 0', marginBottom: '3px' }}>
              {category}
            </div>
            {items.map((item: any, idx: number) => {
              const itemQty = Number(item.quantity || 1)
              const itemUnitPrice = Number(item.unitPrice || item.price || 0)
              const itemTotal = itemUnitPrice * itemQty
              const sku = item.sku || ''

              return (
                <div key={idx} style={{ marginBottom: '3px', borderBottom: '1px dotted #ccc', paddingBottom: '2px' }}>
                  <div style={{ fontWeight: 900, fontSize: is80mm ? '11px' : '9.5px', textTransform: 'uppercase', wordBreak: 'break-word', color: '#000', lineHeight: '1.2' }}>
                    {item.productName}
                  </div>
                  {sku && (
                    <div style={{ fontSize: is80mm ? '9px' : '8px', fontWeight: 800, color: '#333', letterSpacing: '0.2px', marginTop: '1px' }}>
                      SKU: {sku}
                    </div>
                  )}
                  {item.notes && (
                    <div style={{ fontSize: is80mm ? '9.5px' : '8px', fontWeight: 800, color: '#000', marginTop: '1px', fontStyle: 'italic' }}>
                      NOTA: {item.notes}
                    </div>
                  )}
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: is80mm ? '10px' : '8.5px', color: '#000', marginTop: '1px' }}>
                    <span>{itemQty} pz x ${itemUnitPrice.toFixed(2)}</span>
                    <span style={{ fontWeight: 900 }}>${itemTotal.toFixed(2)}</span>
                  </div>
                </div>
              )
            })}
          </div>
        ))}
      </div>

      {/* Resumen Total Térmico */}
      <div style={{ marginBottom: '5px', borderBottom: '2px solid #000', paddingBottom: '4px', paddingTop: '2px' }}>
        <div style={{ fontWeight: 900, display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: is80mm ? '14px' : '12px', border: '2px solid #000', padding: '3px 5px', boxSizing: 'border-box', width: '100%' }}>
          <span>TOTAL:</span>
          <span style={{ marginLeft: 'auto' }}>${saleTotal.toFixed(2)}</span>
        </div>
      </div>

      {/* Método de Pago */}
      <div style={{ marginBottom: (authCode || last4) ? '2px' : '5px', fontSize: is80mm ? '10.5px' : '9px', textAlign: 'center', fontWeight: 900, textTransform: 'uppercase' }}>
        PAGO CON: {paymentMethod.toUpperCase()}
      </div>
      {(authCode || last4) && (
        <div style={{ marginBottom: '5px', fontSize: is80mm ? '9px' : '8px', textAlign: 'center', fontWeight: 700, textTransform: 'uppercase' }}>
          {authCode && <span>AUT: {authCode} </span>}
          {last4 && <span>CUENTA: ****{last4}</span>}
        </div>
      )}

      {/* Código de Barras Térmico Code128 con Folio del Ticket */}
      <div style={{ textAlign: 'center', fontSize: is80mm ? '10px' : '8.5px', borderTop: '2px dashed #000', paddingTop: '4px', marginTop: '4px', display: 'flex', flexDirection: 'column', alignItems: 'center', width: '100%', boxSizing: 'border-box' }}>
        <img
          src={barcodeUrl}
          alt={`barcode-${ticketFolio}`}
          style={{ width: is80mm ? '42mm' : '34mm', maxWidth: '88%', height: is80mm ? '12mm' : '9.5mm', margin: '2px auto', display: 'block', objectFit: 'contain' }}
        />
        <div style={{ fontWeight: 900, marginTop: '1px', fontSize: is80mm ? '9.5px' : '8px', letterSpacing: '0.3px' }}>FOLIO: {ticketFolio}</div>
        <div style={{ fontWeight: 900, marginTop: '1px', wordBreak: 'break-word', fontSize: is80mm ? '10px' : '8.5px' }}>{ticketFooterMsg}</div>

        {/* 📢 POLÍTICA Y CONTACTO WHATSAPP */}
        <div style={{
          marginTop: '5px',
          paddingTop: '3px',
          borderTop: '1px solid #000',
          width: '100%',
          textAlign: 'center',
          fontWeight: 900,
          fontSize: is80mm ? '9.5px' : '8px',
          lineHeight: '1.25',
          textTransform: 'uppercase',
          color: '#000',
          boxSizing: 'border-box'
        }}>
          <div style={{ border: '1.5px solid #000', padding: '2px 4px', borderRadius: '3px', letterSpacing: '0.2px', marginBottom: '4px', backgroundColor: '#f8f8f8', fontSize: is80mm ? '9px' : '8px' }}>
            {isLosChunchesTenant ? 'NO HAY CAMBIOS NI DEVOLUCIONES' : (resolvedTheme.receiptNoReturnsPolicy || 'NO HAY CAMBIOS NI DEVOLUCIONES')}
          </div>

          <div style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '5px',
            fontSize: is80mm ? '11px' : '9.5px',
            fontWeight: 900,
            background: 'transparent',
            color: '#000',
            border: '1.5px solid #000',
            padding: '2.5px 7px',
            borderRadius: '4px',
            letterSpacing: '0.3px',
            maxWidth: '100%',
            boxSizing: 'border-box',
            wordBreak: 'break-word'
          }}>
            <svg width="12" height="12" viewBox="0 0 24 24" fill="#000000" style={{ display: 'inline-block', flexShrink: 0 }}>
              <path d="M.057 24l1.687-6.163c-1.041-1.804-1.588-3.849-1.587-5.946.003-6.556 5.338-11.891 11.893-11.891 3.181.001 6.167 1.24 8.413 3.488 2.245 2.248 3.481 5.236 3.48 8.414-.003 6.557-5.338 11.892-11.893 11.892-1.99-.001-3.951-.5-5.688-1.448l-6.205 1.654zm6.597-3.807c1.676.995 3.276 1.591 5.392 1.592 5.448 0 9.886-4.434 9.889-9.885.002-5.462-4.415-9.89-9.881-9.892-5.452 0-9.887 4.434-9.889 9.884-.001 2.225.651 3.891 1.746 5.634l-.999 3.648 3.742-.981zm11.387-5.464c-.074-.124-.272-.198-.57-.347-.297-.149-1.758-.868-2.031-.967-.272-.099-.47-.149-.669.149-.198.297-.768.967-.941 1.165-.173.198-.347.223-.644.074-.297-.149-1.255-.462-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.297-.347.446-.521.151-.172.2-.296.3-.495.099-.198.05-.372-.025-.521-.075-.148-.669-1.611-.916-2.206-.242-.579-.487-.501-.669-.51l-.57-.01c-.198 0-.52.074-.792.372s-1.04 1.016-1.04 2.479 1.065 2.876 1.213 3.074c.149.198 2.095 3.2 5.076 4.487.709.306 1.263.489 1.694.626.712.226 1.36.194 1.872.118.571-.085 1.758-.719 2.006-1.413.248-.695.248-1.29.173-1.414z"/>
            </svg>
            <span style={{ color: '#000' }}>
              WHATSAPP: {String(ticketPhone || resolvedTheme.receiptWhatsappPlaceholder || '').replace(/^(tel\s*\/?\s*)?(whatsapp\s*:?\s*)?/i, '').trim()}
            </span>
          </div>

          {ticketSecondaryPhone && (
            <div style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '5px',
              fontSize: is80mm ? '11px' : '9.5px',
              fontWeight: 900,
              background: 'transparent',
              color: '#000',
              border: '1.5px solid #000',
              padding: '2.5px 7px',
              borderRadius: '4px',
              letterSpacing: '0.3px',
              maxWidth: '100%',
              boxSizing: 'border-box',
              wordBreak: 'break-word',
              marginTop: '4px'
            }}>
              <svg width="12" height="12" viewBox="0 0 24 24" fill="#000000" style={{ display: 'inline-block', flexShrink: 0 }}>
                <path d="M.057 24l1.687-6.163c-1.041-1.804-1.588-3.849-1.587-5.946.003-6.556 5.338-11.891 11.893-11.891 3.181.001 6.167 1.24 8.413 3.488 2.245 2.248 3.481 5.236 3.48 8.414-.003 6.557-5.338 11.892-11.893 11.892-1.99-.001-3.951-.5-5.688-1.448l-6.205 1.654zm6.597-3.807c1.676.995 3.276 1.591 5.392 1.592 5.448 0 9.886-4.434 9.889-9.885.002-5.462-4.415-9.89-9.881-9.892-5.452 0-9.887 4.434-9.889 9.884-.001 2.225.651 3.891 1.746 5.634l-.999 3.648 3.742-.981zm11.387-5.464c-.074-.124-.272-.198-.57-.347-.297-.149-1.758-.868-2.031-.967-.272-.099-.47-.149-.669.149-.198.297-.768.967-.941 1.165-.173.198-.347.223-.644.074-.297-.149-1.255-.462-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.297-.347.446-.521.151-.172.2-.296.3-.495.099-.198.05-.372-.025-.521-.075-.148-.669-1.611-.916-2.206-.242-.579-.487-.501-.669-.51l-.57-.01c-.198 0-.52.074-.792.372s-1.04 1.016-1.04 2.479 1.065 2.876 1.213 3.074c.149.198 2.095 3.2 5.076 4.487.709.306 1.263.489 1.694.626.712.226 1.36.194 1.872.118.571-.085 1.758-.719 2.006-1.413.248-.695.248-1.29.173-1.414z"/>
              </svg>
              <span style={{ color: '#000' }}>
                WHATSAPP: {String(ticketSecondaryPhone).replace(/^(tel\s*\/?\s*)?(whatsapp\s*:?\s*)?/i, '').trim()}
              </span>
            </div>
          )}
        </div>

        {/* 📱 CÓDIGO QR MENÚ DIGITAL (Combos + Café) */}
        {isCombosCafeTenant && (
          <div style={{
            marginTop: '6px',
            paddingTop: '4px',
            borderTop: '1.5px dashed #000',
            width: '100%',
            textAlign: 'center',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            boxSizing: 'border-box'
          }}>
            <div style={{
              fontSize: is80mm ? '10px' : '8.5px',
              fontWeight: 900,
              textTransform: 'uppercase',
              letterSpacing: '0.3px',
              marginBottom: '2px',
              color: '#000'
            }}>
              ☕ ESCANEA Y PIDE EN LÍNEA
            </div>
            <img
              src="/images/combos-cafe/qr-comboscafe.png"
              alt="QR Menú Combos + Café"
              style={{
                width: is80mm ? '28mm' : '23mm',
                height: is80mm ? '28mm' : '23mm',
                maxWidth: '70%',
                objectFit: 'contain',
                display: 'block',
                margin: '2px auto'
              }}
            />
            <div style={{
              fontSize: is80mm ? '8.5px' : '7.5px',
              fontWeight: 900,
              letterSpacing: '0.2px',
              color: '#000'
            }}>
              comboscafe.reisbloc.com
            </div>
          </div>
        )}

        {/* 📱 CÓDIGO QR TIKTOK (Los Chunches de Cons) */}
        {resolvedTheme.ticketQrUrl && (
          <div style={{
            marginTop: '6px',
            paddingTop: '4px',
            borderTop: '1.5px dashed #000',
            width: '100%',
            textAlign: 'center',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            boxSizing: 'border-box'
          }}>
            <div style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '4px',
              fontSize: is80mm ? '10px' : '8.5px',
              fontWeight: 900,
              textTransform: 'uppercase',
              letterSpacing: '0.3px',
              marginBottom: '2px',
              color: '#000'
            }}>
              <svg width="11" height="11" viewBox="0 0 24 24" fill="#000000" style={{ display: 'inline-block', flexShrink: 0, verticalAlign: 'middle' }}>
                <path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-5.2 1.74 2.89 2.89 0 0 1 2.31-4.64c.298-.002.595.042.88.13V9.4a6.33 6.33 0 0 0-1-.08A6.34 6.34 0 0 0 3 15.66a6.34 6.34 0 0 0 10.82 4.5 6.3 6.3 0 0 0 1.96-4.49V8.41a8.16 8.16 0 0 0 4.81 1.56v-3.28z"/>
              </svg>
              <span>{resolvedTheme.ticketQrLabel || 'SÍGUENOS EN TIKTOK'}</span>
            </div>
            <img
              src={resolvedTheme.ticketQrUrl}
              alt="TikTok QR"
              style={{
                width: is80mm ? '28mm' : '23mm',
                height: is80mm ? '28mm' : '23mm',
                maxWidth: '70%',
                objectFit: 'contain',
                display: 'block',
                margin: '2px auto'
              }}
            />
            <div style={{
              fontSize: is80mm ? '8.5px' : '7.5px',
              fontWeight: 900,
              letterSpacing: '0.2px',
              color: '#000'
            }}>
              @loschunchesdecons
            </div>
          </div>
        )}

        {/* Powered by Reisbloc */}
        <div style={{
          marginTop: '6px',
          paddingTop: '3px',
          borderTop: '1px solid #000',
          width: '100%',
          textAlign: 'center',
          color: '#000'
        }}>
          <div style={{ fontSize: is80mm ? '8px' : '7px', fontWeight: 900, letterSpacing: '0.3px', textTransform: 'uppercase' }}>
            ⚡ {BRANDING.poweredBy} · store.reisbloc.com
          </div>
        </div>
      </div>
    </div>
  )
}
