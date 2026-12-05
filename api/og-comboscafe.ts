/**
 * Open Graph metadata endpoint exclusivo para Combos + Café (comboscafe.reisbloc.com)
 * Sirve meta tags estáticos a crawlers de redes sociales (WhatsApp, Facebook, Twitter, etc.)
 * sin afectar al resto de tenants ni a los navegadores de usuarios.
 */
export default function handler(req: any, res: any) {
  const host = (req.headers?.host || 'comboscafe.reisbloc.com').toString()
  const origin = `https://${host}`
  const ogImage = `${origin}/images/combos-cafe/og-image.jpg`

  const html = `<!DOCTYPE html>
<html lang="es">
  <head>
    <meta charset="UTF-8" />
    <title>Combos + Café</title>
    <meta name="description" content="Combos + Café · Menú digital y pedidos en línea." />
    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="Combos + Café" />
    <meta property="og:url" content="${origin}/" />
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

  res.setHeader('Content-Type', 'text/html; charset=utf-8')
  res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=300')
  res.status(200).send(html)
}
