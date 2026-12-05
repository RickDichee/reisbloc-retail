const BOT_UA_REGEX =
  /WhatsApp|facebookexternalhit|Facebot|Twitterbot|TelegramBot|Slackbot|LinkedInBot|Discordbot|Applebot|iMessage/i

export const config = {
  matcher: ['/', '/comboscafe', '/comboscafe/:path*'],
}

export default function middleware(request: Request): Response | undefined {
  const host = (request.headers.get('host') || '').toLowerCase()
  const url = new URL(request.url)
  const isCombosCafe =
    host.includes('comboscafe') ||
    host.includes('combos-cafe') ||
    url.pathname.startsWith('/comboscafe')

  if (!isCombosCafe) {
    return new Response(null, { headers: { 'x-middleware-next': '1' } })
  }

  const ua = request.headers.get('user-agent') || ''
  if (!BOT_UA_REGEX.test(ua)) {
    return new Response(null, { headers: { 'x-middleware-next': '1' } })
  }

  const origin = `https://${host || 'comboscafe.reisbloc.com'}`
  const ogImage = `${origin}/images/combos-cafe/og-image.jpg`

  const html = `<!DOCTYPE html>
<html lang="es">
  <head>
    <meta charset="UTF-8" />
    <title>Combos + Café</title>
    <meta name="description" content="Combos + Café · Menú digital y pedidos en línea." />
    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="Combos + Café" />
    <meta property="og:url" content="${origin}${url.pathname}" />
    <meta property="og:title" content="Combos + Café" />
    <meta property="og:description" content="Menú digital y pedidos en línea. Café, combos y antojos recién hechos." />
    <meta property="og:image" content="${ogImage}" />
    <meta property="og:image:secure_url" content="${ogImage}" />
    <meta property="og:image:type" content="image/jpeg" />
    <meta property="og:image:width" content="640" />
    <meta property="og:image:height" content="640" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="Combos + Café" />
    <meta name="twitter:description" content="Menú digital y pedidos en línea. Café, combos y antojos recién hechos." />
    <meta name="twitter:image" content="${ogImage}" />
  </head>
  <body>
    <p>Combos + Café</p>
  </body>
</html>`

  return new Response(html, {
    status: 200,
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'public, max-age=300, s-maxage=300',
    },
  })
}
