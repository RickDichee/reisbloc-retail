import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

const COMBOS_CAFE_ORG_ID = 'c0b05caf-e000-4a11-9000-202612050001'

function getOperatingContext(now = new Date()) {
  // Hora local Centro de México (UTC-6 aproximado)
  const mxNow = new Date(now.getTime() - 6 * 60 * 60 * 1000)
  const day = mxNow.getUTCDay() // 0 Dom, 1 Lun, 2 Mar, ..., 6 Sáb
  const hour = mxNow.getUTCHours()

  const isTianguisOpen =
    (day === 1 && hour >= 19) || // Lunes desde 7pm
    (day === 2 && hour < 14) ||  // Martes hasta 2pm
    (day === 6 && hour >= 7 && hour < 13) // Sábado 7am a 1pm

  return {
    mode: isTianguisOpen ? 'tianguis_texticuitzeo' : 'dark_kitchen',
    isTianguisOpen,
    location: 'Plaza Texticuitzeo (Frente al Pasillo 7), Sección Renovada de Ambulantes Local #26',
    schedule: 'Lunes 7pm a Martes 2pm · Sábado 7am a 1pm',
    whatsapp: '+52 1 445 195 1630',
  }
}

async function getMenu(supabase: any, orgId: string) {
  const { data, error } = await supabase
    .from('retail_products')
    .select('id, sku, name, price, category, description, current_stock, has_inventory, active')
    .eq('organization_id', orgId)
    .eq('active', true)
    .order('category', { ascending: true })
    .order('name', { ascending: true })

  if (error) throw error
  return (data || []).filter((p: any) => !p.has_inventory || Number(p.current_stock || 0) > 0)
}

async function quoteOrder(supabase: any, orgId: string, requestedItems: Array<{ productId?: string; sku?: string; quantity: number; notes?: string }>) {
  const menu = await getMenu(supabase, orgId)
  const resolvedItems: any[] = []
  let total = 0

  for (const req of requestedItems || []) {
    const qty = Math.max(1, Math.round(Number(req.quantity) || 1))
    const match = menu.find(
      (p: any) => p.id === req.productId || (req.sku && String(p.sku || '').toLowerCase() === String(req.sku).toLowerCase())
    )
    if (!match) {
      throw new Error(`Producto no encontrado o no disponible: ${req.productId || req.sku}`)
    }
    const unitPrice = Number(match.price || 0)
    const lineTotal = Math.round(unitPrice * qty * 100) / 100
    total = Math.round((total + lineTotal) * 100) / 100
    resolvedItems.push({
      id: match.id,
      productId: match.id,
      sku: match.sku,
      productName: match.name,
      quantity: qty,
      unitPrice,
      totalPrice: lineTotal,
      notes: req.notes || '',
    })
  }

  return { items: resolvedItems, total }
}

async function createAgentOrder(
  supabase: any,
  orgId: string,
  payload: {
    customerName: string
    customerPhone?: string
    deliveryMode: 'tianguis_local' | 'tianguis_pasillo' | 'dark_kitchen'
    deliveryAddress?: string
    items: Array<{ productId?: string; sku?: string; quantity: number; notes?: string }>
    notes?: string
  }
) {
  const quote = await quoteOrder(supabase, orgId, payload.items)
  if (quote.items.length === 0 || quote.total <= 0) {
    throw new Error('El pedido debe tener al menos un producto válido')
  }

  const addressText =
    payload.deliveryMode === 'tianguis_local'
      ? 'Recoger en Local #26 (Frente Pasillo 7)'
      : payload.deliveryAddress || 'Por confirmar ubicación'

  const composedNotes = [
    `[Agente WA] ${payload.customerName}${payload.customerPhone ? ` (${payload.customerPhone})` : ''}`,
    `Entrega: ${addressText}`,
    payload.notes || '',
  ]
    .filter(Boolean)
    .join(' | ')

  const { data, error } = await supabase
    .from('orders')
    .insert({
      organization_id: orgId,
      table_number: 1,
      items: quote.items,
      total: quote.total,
      status: 'pending_surtir',
      channel: 'whatsapp_agent',
      delivery_mode: payload.deliveryMode,
      delivery_address: addressText,
      notes: composedNotes,
      is_paid: false,
      payment_status: 'unpaid',
      paid_amount: 0,
      pending_balance: quote.total,
    })
    .select('id, total, status, created_at')
    .single()

  if (error) throw error
  return {
    orderId: data.id,
    folio: String(data.id).slice(0, 6).toUpperCase(),
    total: quote.total,
    items: quote.items,
    status: data.status,
  }
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    const supabase = createClient(supabaseUrl, supabaseServiceKey)

    const body = await req.json()
    const orgId = body.organizationId || COMBOS_CAFE_ORG_ID
    const action = body.action || 'chat'
    const opContext = getOperatingContext()

    if (action === 'get_menu') {
      const menu = await getMenu(supabase, orgId)
      return new Response(JSON.stringify({ context: opContext, menu }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    if (action === 'quote_order') {
      const quote = await quoteOrder(supabase, orgId, body.items || [])
      return new Response(JSON.stringify({ context: opContext, ...quote }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    if (action === 'create_order') {
      const created = await createAgentOrder(supabase, orgId, body)
      return new Response(JSON.stringify({ success: true, context: opContext, ...created }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    // Modo conversacional con Tool Calling estricto (OpenAI-compatible)
    const openAiKey = Deno.env.get('OPENAI_API_KEY')
    const menu = await getMenu(supabase, orgId)

    if (!openAiKey) {
      return new Response(
        JSON.stringify({
          reply: `¡Hola! Soy el asistente de Combos + Café ☕\nUbicación: ${opContext.location}\nHorario Tianguis: ${opContext.schedule}\n\nMenú disponible:\n${menu
            .slice(0, 8)
            .map((m: any) => `• ${m.name} - $${m.price} MXN`)
            .join('\n')}\n\n(Configura OPENAI_API_KEY en Supabase Secrets para activar el modo conversacional autónomo).`,
          context: opContext,
          menu,
        }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    const systemPrompt = `Eres el asistente de pedidos de "Combos + Café" (Buen Café + Combos accesibles).
Ubicación física en tianguis: ${opContext.location}.
Horario Tianguis: ${opContext.schedule}.
Modo actual detectado: ${opContext.isTianguisOpen ? 'TIANGUIS TEXTICUITZEO ABIERTO (recoger en Local #26 o llevar a pasillo/local en Texticuitzeo)' : 'DARK KITCHEN (fuera de horario de tianguis; confirmar envío o recolección)'}.
REGLAS ESTRICTAS:
1. NUNCA inventes precios, productos ni promociones. Usa únicamente el catálogo real devuelto por get_menu.
2. Para Combo Sopa / Maruchan pregunta si quiere Camarón o Pollo.
3. Antes de llamar create_agent_order, confirma: nombre del cliente, modalidad (recoger en Local #26, entrega en pasillo/local de Texticuitzeo, o envío), y resumen con total exacto.`

    const tools = [
      {
        type: 'function',
        function: {
          name: 'get_menu',
          description: 'Obtiene el menú activo y precios reales desde la base de datos.',
          parameters: { type: 'object', properties: {} },
        },
      },
      {
        type: 'function',
        function: {
          name: 'create_agent_order',
          description: 'Registra un pedido confirmado directamente en la cocina (KDS).',
          parameters: {
            type: 'object',
            properties: {
              customerName: { type: 'string' },
              customerPhone: { type: 'string' },
              deliveryMode: { type: 'string', enum: ['tianguis_local', 'tianguis_pasillo', 'dark_kitchen'] },
              deliveryAddress: { type: 'string' },
              notes: { type: 'string' },
              items: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    sku: { type: 'string' },
                    quantity: { type: 'number' },
                    notes: { type: 'string' },
                  },
                  required: ['sku', 'quantity'],
                },
              },
            },
            required: ['customerName', 'deliveryMode', 'items'],
          },
        },
      },
    ]

    const messages: any[] = [
      { role: 'system', content: systemPrompt },
      ...(Array.isArray(body.history) ? body.history : []),
      { role: 'user', content: String(body.message || 'Hola') },
    ]

    let llmRes = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${openAiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: Deno.env.get('OPENAI_MODEL') || 'gpt-4o-mini',
        messages,
        tools,
        temperature: 0.2,
      }),
    })

    let llmData = await llmRes.json()
    let choice = llmData.choices?.[0]?.message

    if (choice?.tool_calls?.length) {
      messages.push(choice)
      for (const tc of choice.tool_calls) {
        const args = JSON.parse(tc.function.arguments || '{}')
        let toolOutput: any
        if (tc.function.name === 'get_menu') {
          toolOutput = await getMenu(supabase, orgId)
        } else if (tc.function.name === 'create_agent_order') {
          toolOutput = await createAgentOrder(supabase, orgId, args)
        }
        messages.push({
          role: 'tool',
          tool_call_id: tc.id,
          content: JSON.stringify(toolOutput),
        })
      }

      llmRes = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${openAiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: Deno.env.get('OPENAI_MODEL') || 'gpt-4o-mini',
          messages,
          temperature: 0.2,
        }),
      })
      llmData = await llmRes.json()
      choice = llmData.choices?.[0]?.message
    }

    return new Response(
      JSON.stringify({
        reply: choice?.content || '¡Gracias por escribir a Combos + Café!',
        context: opContext,
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  } catch (err: any) {
    return new Response(JSON.stringify({ error: err?.message || 'Error interno' }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  }
})
