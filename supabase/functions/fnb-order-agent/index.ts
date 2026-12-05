import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

const COMBOS_CAFE_ORG_ID = 'c0b05caf-e000-4a11-9000-202612050001'
const DEFAULT_GEMINI_MODEL = 'gemini-2.5-flash'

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

async function quoteOrder(
  supabase: any,
  orgId: string,
  requestedItems: Array<{ productId?: string; sku?: string; quantity: number; notes?: string }>
) {
  const menu = await getMenu(supabase, orgId)
  const resolvedItems: any[] = []
  let total = 0

  for (const req of requestedItems || []) {
    const qty = Math.max(1, Math.round(Number(req.quantity) || 1))
    const match = menu.find(
      (p: any) =>
        p.id === req.productId ||
        (req.sku && String(p.sku || '').toLowerCase() === String(req.sku).toLowerCase())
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

async function runGeminiAgent(
  supabase: any,
  orgId: string,
  geminiApiKey: string,
  systemPrompt: string,
  history: any[],
  userMessage: string
): Promise<string> {
  const model = Deno.env.get('GEMINI_MODEL') || DEFAULT_GEMINI_MODEL
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${geminiApiKey}`

  const contents: any[] = [
    ...(Array.isArray(history)
      ? history.map((h: any) => ({
          role: h.role === 'assistant' ? 'model' : 'user',
          parts: [{ text: String(h.content || '') }],
        }))
      : []),
    { role: 'user', parts: [{ text: userMessage }] },
  ]

  const tools = [
    {
      functionDeclarations: [
        {
          name: 'get_menu',
          description: 'Obtiene el menú activo y precios reales desde la base de datos.',
          parameters: { type: 'OBJECT', properties: {} },
        },
        {
          name: 'create_agent_order',
          description: 'Registra un pedido confirmado directamente en la cocina (KDS).',
          parameters: {
            type: 'OBJECT',
            properties: {
              customerName: { type: 'STRING' },
              customerPhone: { type: 'STRING' },
              deliveryMode: { type: 'STRING', description: 'tianguis_local | tianguis_pasillo | dark_kitchen' },
              deliveryAddress: { type: 'STRING' },
              notes: { type: 'STRING' },
              items: {
                type: 'ARRAY',
                items: {
                  type: 'OBJECT',
                  properties: {
                    sku: { type: 'STRING' },
                    quantity: { type: 'NUMBER' },
                    notes: { type: 'STRING' },
                  },
                  required: ['sku', 'quantity'],
                },
              },
            },
            required: ['customerName', 'deliveryMode', 'items'],
          },
        },
      ],
    },
  ]

  const callGemini = async (conv: any[]) => {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents: conv,
        tools,
        generationConfig: { temperature: 0.2 },
      }),
    })
    return await res.json()
  }

  let data = await callGemini(contents)
  const modelContent = data?.candidates?.[0]?.content
  const functionCalls = (modelContent?.parts || []).filter((p: any) => p.functionCall)

  if (functionCalls.length > 0) {
    contents.push(modelContent)
    const responseParts: any[] = []
    for (const part of functionCalls) {
      const { name, args } = part.functionCall
      let result: any
      if (name === 'get_menu') {
        result = await getMenu(supabase, orgId)
      } else if (name === 'create_agent_order') {
        result = await createAgentOrder(supabase, orgId, args || {})
      }
      responseParts.push({
        functionResponse: {
          name,
          response: { result },
        },
      })
    }
    contents.push({ role: 'user', parts: responseParts })
    data = await callGemini(contents)
  }

  const textParts = (data?.candidates?.[0]?.content?.parts || [])
    .map((p: any) => p.text)
    .filter(Boolean)
  return textParts.join('\n') || '¡Gracias por escribir a Combos + Café!'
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

    const menu = await getMenu(supabase, orgId)
    const systemPrompt = `Eres el asistente de pedidos de "Combos + Café" (Buen Café + Combos accesibles).
Ubicación física en tianguis: ${opContext.location}.
Horario Tianguis: ${opContext.schedule}.
Modo actual detectado: ${opContext.isTianguisOpen ? 'TIANGUIS TEXTICUITZEO ABIERTO (recoger en Local #26 o llevar a pasillo/local en Texticuitzeo)' : 'DARK KITCHEN (fuera de horario de tianguis; confirmar envío o recolección)'}.
REGLAS ESTRICTAS:
1. NUNCA inventes precios, productos ni promociones. Usa únicamente el catálogo real devuelto por get_menu.
2. Para Combo Sopa / Maruchan pregunta si quiere Camarón o Pollo.
3. Antes de llamar create_agent_order, confirma: nombre del cliente, modalidad (recoger en Local #26, entrega en pasillo/local de Texticuitzeo, o envío), y resumen con total exacto.`

    // 1. Prioridad: GEMINI_API_KEY (Free tier Google AI Studio, ya usado en todo Reisbloc)
    const geminiApiKey = Deno.env.get('GEMINI_API_KEY')
    if (geminiApiKey) {
      const reply = await runGeminiAgent(
        supabase,
        orgId,
        geminiApiKey,
        systemPrompt,
        body.history || [],
        String(body.message || 'Hola')
      )
      return new Response(JSON.stringify({ reply, provider: 'gemini', context: opContext }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      })
    }

    // 2. Alternativa: Endpoint OpenAI-compatible (Groq free tier, Ollama en Ryzen 7 vía Tunnel, etc.)
    const llmApiKey = Deno.env.get('LLM_API_KEY') || Deno.env.get('GROQ_API_KEY') || ''
    const llmApiUrl = Deno.env.get('LLM_API_URL') || 'https://api.groq.com/openai/v1/chat/completions'
    if (llmApiKey) {
      const llmRes = await fetch(llmApiUrl, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${llmApiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: Deno.env.get('LLM_MODEL') || 'llama-3.3-70b-versatile',
          messages: [
            { role: 'system', content: `${systemPrompt}\n\nMenú:\n${JSON.stringify(menu)}` },
            ...(Array.isArray(body.history) ? body.history : []),
            { role: 'user', content: String(body.message || 'Hola') },
          ],
          temperature: 0.2,
        }),
      })
      const llmData = await llmRes.json()
      return new Response(
        JSON.stringify({
          reply: llmData?.choices?.[0]?.message?.content || '¡Gracias por escribir a Combos + Café!',
          provider: 'openai-compatible',
          context: opContext,
        }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    return new Response(
      JSON.stringify({
        reply: `¡Hola! Soy el asistente de Combos + Café ☕\nUbicación: ${opContext.location}\nHorario Tianguis: ${opContext.schedule}\n\nMenú disponible:\n${menu
          .slice(0, 8)
          .map((m: any) => `• ${m.name} - $${m.price} MXN`)
          .join('\n')}\n\n(Configura GEMINI_API_KEY en Supabase Secrets para activar el modo conversacional autónomo).`,
        context: opContext,
        menu,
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
