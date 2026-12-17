import { useEffect, lazy, Suspense } from 'react'
import { BrowserRouter as Router, Routes, Route, Navigate, useLocation } from 'react-router-dom'
import { Loader2 } from 'lucide-react'
import NavBar from '@/components/layout/NavBar'
import { supabase, forceAuthHeader } from '@/config/supabase'
import { BRANDING, checkIsModaMiel, checkIsLosChunches, checkIsJuguetes, checkIsCombosCafe, isSanJudasUserEmail, isCombosCafeUserEmail } from '@/config/branding'
import { useAppStore } from '@/store/appStore'
import supabaseService from '@/services/supabaseService'
import { getStoredToken } from '@/services/jwtService'
import OfflineIndicator from '@/components/common/OfflineIndicator'
import { useTenantTheme, resetTenantTheme } from '@/hooks/useTenantTheme'

// 🚀 Code Splitting: Carga diferida de páginas para optimización de bundle
const LandingPage = lazy(() => import('@/pages/LandingPage'))
const Register = lazy(() => import('@/pages/Register'))
const Login = lazy(() => import('@/pages/Login'))
const POS = lazy(() => import('@/pages/POS'))
const Admin = lazy(() => import('@/pages/Admin'))
const Inventory = lazy(() => import('@/pages/Inventory'))
const Closing = lazy(() => import('@/pages/Closing'))
const Clients = lazy(() => import('@/pages/Clients'))
const Settings = lazy(() => import('@/pages/Settings'))
const Reports = lazy(() => import('@/pages/Reports'))
const Purchases = lazy(() => import('@/pages/Purchases'))
const NotFound = lazy(() => import('@/pages/NotFound'))
const AuthCallback = lazy(() => import('@/pages/AuthCallback').then(m => ({ default: m.AuthCallback })))
const Payment = lazy(() => import('@/pages/Payment'))
const AcceptInvite = lazy(() => import('@/pages/AcceptInvite'))
const StoreFront = lazy(() => import('@/pages/StoreFront'))
const Ecommerce = lazy(() => import('@/pages/Ecommerce'))
const Help = lazy(() => import('@/pages/Help'))
const Marketing = lazy(() => import('@/pages/Marketing'))
const Agent = lazy(() => import('@/pages/Agent'))
const Analytics = lazy(() => import('@/pages/Analytics'))
const PrivacyPolicy = lazy(() => import('@/pages/PrivacyPolicy'))
const TermsOfService = lazy(() => import('@/pages/TermsOfService'))
const ModaMielBrandPage = lazy(() => import('@/pages/ModaMielBrandPage'))
const LosChunchesBrandPage = lazy(() => import('@/pages/LosChunchesBrandPage'))
const JuguetesBrandPage = lazy(() => import('@/pages/JuguetesBrandPage'))
const CombosCafeBrandPage = lazy(() => import('@/pages/CombosCafeBrandPage'))
const Kitchen = lazy(() => import('@/pages/Kitchen'))
const Recipes = lazy(() => import('@/pages/Recipes'))
const Pricing = lazy(() => import('@/pages/Pricing'))
const Branches = lazy(() => import('@/pages/Branches'))
const Schedules = lazy(() => import('@/pages/Schedules'))
const Onboarding = lazy(() => import('@/pages/Onboarding'))
const Invoicing = lazy(() => import('@/pages/Invoicing'))
const Referral = lazy(() => import('@/pages/Referral'))
const WholesaleCatalog = lazy(() => import('@/pages/WholesaleCatalog'))
const WholesaleDashboard = lazy(() => import('@/pages/WholesaleDashboard'))

function PageLoader() {
  return (
    <div className="min-h-[50vh] flex flex-col items-center justify-center p-8">
      <Loader2 className="w-8 h-8 text-indigo-500 animate-spin mb-3" />
      <p className="text-slate-400 font-mono text-xs tracking-wider uppercase">Cargando...</p>
    </div>
  )
}

// 🎨 Contenedor Principal con Layout Condicional
function AppLayout() {
  const { pathname } = useLocation()
  const { accessibility, currentUser } = useAppStore()
  const { isModaMiel, isLosChunches, isJuguetes, isCombosCafe } = useTenantTheme() // 🎨 Inyección dinámica de tema y tipografía multi-tenant

  // Ocultar NavBar en landing, login, registro, invitaciones, legales y portada de tienda
  const isPublicPage = 
    pathname === '/' || 
    pathname === '/login' || 
    pathname === '/register' || 
    pathname === '/auth/callback' || 
    pathname === '/accept-invite' || 
    pathname === '/privacy' || 
    pathname === '/terms' || 
    pathname === '/modamiel' || 
    pathname === '/modamielmx' || 
    pathname === '/modamielmxn' || 
    pathname === '/loschunches' || 
    pathname === '/los-chunches' || 
    pathname === '/juguetes' || 
    pathname === '/sanjudastadeo' || 
    pathname === '/comboscafe' || 
    pathname === '/combos-cafe' || 
    pathname.startsWith('/p/')
  const hideNavBar = isPublicPage


  // Aplicar clases de accesibilidad al body
  useEffect(() => {
    const root = document.documentElement
    if (accessibility.largeText) {
      root.classList.add('accessibility-large-text')
    } else {
      root.classList.remove('accessibility-large-text')
    }
    if (accessibility.highContrast) {
      root.classList.add('high-contrast')
    } else {
      root.classList.remove('high-contrast')
    }
  }, [accessibility.largeText, accessibility.highContrast])

  const isCapacitor = typeof (window as any).Capacitor !== 'undefined' || !!(window as any).Capacitor?.isNativePlatform?.()
  const adminRoles = ['admin', 'owner', 'superadmin', 'manager']
  const homeTarget = currentUser ? (adminRoles.includes(currentUser.role) ? '/admin' : '/pos') : '/login'

  return (
    <>
      {!hideNavBar && <NavBar />}
      <Suspense fallback={<PageLoader />}>
        <Routes>
          {/* 🌐 Rutas Públicas */}
          <Route 
            path="/" 
            element={
              isCapacitor ? (
                <Navigate to={homeTarget} replace />
              ) : isModaMiel ? (
                <ModaMielBrandPage />
              ) : isJuguetes ? (
                <JuguetesBrandPage />
              ) : isLosChunches ? (
                <LosChunchesBrandPage />
              ) : isCombosCafe ? (
                <CombosCafeBrandPage />
              ) : (
                <LandingPage />
              )
            } 
          />
          <Route path="/register" element={<Register />} />
          <Route path="/login" element={<Login />} />
          <Route path="/auth/callback" element={<AuthCallback />} />
          <Route path="/p/:slug" element={<StoreFront />} />
          <Route path="/accept-invite" element={<AcceptInvite />} />
          <Route path="/privacy" element={<PrivacyPolicy />} />
          <Route path="/terms" element={<TermsOfService />} />
          <Route path="/modamiel" element={<ModaMielBrandPage />} />
          <Route path="/modamielmx" element={<ModaMielBrandPage />} />
          <Route path="/modamielmxn" element={<ModaMielBrandPage />} />
          <Route path="/loschunches" element={<LosChunchesBrandPage />} />
          <Route path="/los-chunches" element={<LosChunchesBrandPage />} />
          <Route path="/juguetes" element={<JuguetesBrandPage />} />
          <Route path="/sanjudastadeo" element={<JuguetesBrandPage />} />
          <Route path="/comboscafe" element={<CombosCafeBrandPage />} />
          <Route path="/combos-cafe" element={<CombosCafeBrandPage />} />
          <Route path="/pricing" element={<Pricing />} />
          <Route path="/payment" element={<Payment />} />
          <Route path="/upgrade" element={<Pricing />} />
          <Route path="/onboarding" element={<Onboarding />} />

          {/* 🛒 Operación del POS Retail y KDS */}
          <Route path="/pos" element={<POS />} />
          <Route path="/kitchen" element={<Kitchen />} />
          <Route path="/recipes" element={<Recipes />} />

          {/* ⚙️ Administración */}
          <Route path="/admin" element={<Admin />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="/branches" element={<Branches />} />
          <Route path="/schedules" element={<Schedules />} />
          <Route path="/inventory" element={<Inventory />} />
          <Route path="/purchases" element={<Purchases />} />
          <Route path="/reports" element={<Reports />} />
          <Route path="/closing" element={<Closing />} />
          <Route path="/clients" element={<Clients />} />
          <Route path="/ecommerce" element={<Ecommerce />} />
          <Route path="/help" element={<Help />} />

          {/* 🤖 IA & Marketing */}
          <Route path="/marketing" element={<Marketing />} />
          <Route path="/wholesale" element={<WholesaleCatalog />} />
          <Route path="/wholesale-dashboard" element={<WholesaleDashboard />} />
          <Route path="/agent" element={<Agent />} />
          <Route path="/analytics" element={<Analytics />} />
          <Route path="/invoicing" element={<Invoicing />} />
          <Route path="/referral" element={<Referral />} />

          {/* 🚫 Manejo de errores */}
          <Route path="/404" element={<NotFound />} />
          <Route path="*" element={<Navigate to="/404" replace />} />
        </Routes>
      </Suspense>
    </>
  )
}

export default function App() {
  const { setCurrentUser, setAuthenticated, isInitializing, setInitializing } = useAppStore()

  useEffect(() => {
    // Actualizar título y favicon de forma dinámica según la marca/dominio activo
    document.title = BRANDING.appWithBrand

    const favicon = document.querySelector("link[rel*='icon']") as HTMLLinkElement
    if (favicon) {
      favicon.href = BRANDING.logoUrl
      favicon.type = BRANDING.logoUrl.endsWith('.svg') ? 'image/svg+xml' : 'image/jpeg'
    }

    const appleIcon = document.querySelector("link[rel*='apple-touch-icon']") as HTMLLinkElement
    if (appleIcon) {
      appleIcon.href = BRANDING.logoUrl
    }
  }, [])

  useEffect(() => {
    // 🛡️ Si el navegador llega con tokens de OAuth en cualquier ruta (ej. / o /#access_token=... o /?code=...),
    // redirigir de inmediato a /auth/callback para procesar la sesión y navegar al POS/Admin.
    if (typeof window !== 'undefined') {
      const isCallbackRoute = window.location.pathname.startsWith('/auth/callback')
      if (!isCallbackRoute) {
        if (window.location.hash && window.location.hash.includes('access_token')) {
          window.location.replace('/auth/callback' + window.location.search + window.location.hash)
          return
        }
        if (window.location.search && window.location.search.includes('code=')) {
          window.location.replace('/auth/callback' + window.location.search + window.location.hash)
          return
        }
      }
    }

    const restoreSession = async () => {
      // 🛡️ Si estamos en /auth/callback, dejar que AuthCallback maneje el handshake sin interferencia
      if (typeof window !== 'undefined' && window.location.pathname.startsWith('/auth/callback')) {
        setInitializing(false)
        return
      }

      const runRestore = async () => {
        try {
          // 🛡️ HARDENING: Auto-sanación preventiva de caché local de iPhone / Safari para San Judas Tadeo
          try {
            if (typeof window !== 'undefined' && window.localStorage) {
              const rawStore = window.localStorage.getItem('app-store')
              if (rawStore) {
                const parsed = JSON.parse(rawStore)
                const userEmail = parsed?.state?.currentUser?.email
                if (isSanJudasUserEmail(userEmail)) {
                  const jgOrgId = '324fd41f-b8af-4aef-9ea6-2f954350775a'
                  if (parsed.state?.currentUser && parsed.state.currentUser.organizationId !== jgOrgId) {
                    parsed.state.currentUser.organizationId = jgOrgId
                    window.localStorage.setItem('app-store', JSON.stringify(parsed))
                    window.localStorage.setItem('current_org_id', jgOrgId)
                  }
                }
              }
            }
          } catch { /* ignore */ }

          const { data: { session: supabaseSession }, error: sessionError } = await supabase.auth.getSession()
          let session = supabaseSession

          if (sessionError) {
            console.error('❌ Error obteniendo sesión de Supabase:', sessionError)
          }

          if (!session) {
            const tokenData = getStoredToken()
            if (tokenData && tokenData.accessToken) {
              if (tokenData.refreshToken) {
                try {
                  const { data, error: setSessionError } = await supabase.auth.setSession({
                    access_token: tokenData.accessToken,
                    refresh_token: tokenData.refreshToken
                  })
                  if (!setSessionError && data?.session) {
                    session = data.session
                  }
                } catch (err) {
                  console.warn('Error restaurando sesión con refreshToken:', err)
                }
              }
              if (!session) {
                forceAuthHeader(tokenData.accessToken)
              }
            }
          }

          if (session?.user) {
            let user = await supabaseService.getUserById(session.user.id)

            // Fallback 1: Buscar por email si no se encontró por ID
            if (!user && session.user.email) {
              try {
                const { data: userByEmail } = await supabase
                  .from('users')
                  .select('*')
                  .ilike('email', session.user.email)
                  .maybeSingle()

                if (userByEmail) {
                  // Sincronizar auth_uid para futuros accesos directos
                  try {
                    await supabase.from('users').update({ auth_uid: session.user.id }).eq('id', userByEmail.id)
                  } catch (syncErr) {
                    console.error('Error sincronizando auth_uid:', syncErr)
                  }
                  user = {
                    ...userByEmail,
                    username: userByEmail.name,
                    organizationId: userByEmail.organization_id
                  } as any
                }
              } catch (lookupErr) {
                console.warn('Error buscando usuario por email en restoreSession:', lookupErr)
              }
            }

            // Fallback 2: Sincronización atómica backend con handle_auth_callback_sync
            if (!user) {
              try {
                const emailClean = (session.user.email || '').toLowerCase().trim()
                const isSanJudas = isSanJudasUserEmail(emailClean) ||
                  checkIsJuguetes(window.location.hostname, window.location.search, window.location.hash, '', emailClean)
                const isMM = checkIsModaMiel(window.location.hostname, window.location.search, window.location.hash) ||
                  emailClean.includes('lu.velazquez') || emailClean.includes('modamiel')
                const isLC = checkIsLosChunches(window.location.hostname, window.location.search, window.location.hash) ||
                  emailClean.includes('loschunchesdecons') || emailClean.includes('chunches')
                const isCC = isCombosCafeUserEmail(emailClean) ||
                  checkIsCombosCafe(window.location.hostname, window.location.search, window.location.hash)
                const isJG = isSanJudas

                const hostnameToPass = isMM ? 'modamiel' : isJG ? 'sanjudastadeo' : isCC ? 'comboscafe' : (isLC ? 'loschunches' : window.location.hostname)

                const { data: rpcData } = await supabase.rpc('handle_auth_callback_sync', {
                  p_auth_uid: session.user.id,
                  p_email: emailClean,
                  p_name: session.user.user_metadata?.full_name || session.user.email?.split('@')[0] || 'Usuario',
                  p_hostname: hostnameToPass
                })
                if (rpcData?.success && rpcData?.user) {
                  user = {
                    ...rpcData.user,
                    username: rpcData.user.name,
                    organizationId: rpcData.user.organization_id || rpcData.user.organizationId,
                    pin: '',
                    active: rpcData.user.active ?? true,
                    createdAt: new Date()
                  } as any
                }
              } catch (rpcErr) {
                console.warn('Error en fallback handle_auth_callback_sync en restoreSession:', rpcErr)
              }
            }

            if (user) {
              // 🛡️ HARDENING: Auto-sanación de tenant para colaboradores de San Judas Tadeo
              const sessionEmail = (session.user.email || user.email || '').toLowerCase().trim()
              const isSanJudas = isSanJudasUserEmail(sessionEmail)
              const jgOrgId = '324fd41f-b8af-4aef-9ea6-2f954350775a'

              if (isSanJudas && user.organizationId !== jgOrgId) {
                console.log('🛡️ Auto-sanando organización San Judas Tadeo para:', sessionEmail)
                user.organizationId = jgOrgId
                try {
                  await supabase.from('users').update({ organization_id: jgOrgId }).eq('id', user.id)
                } catch (patchErr) {
                  console.warn('Error actualizando organization_id en DB:', patchErr)
                }
              }

              setCurrentUser(user)
              setAuthenticated(true)
              if (user.organizationId) {
                localStorage.setItem('reisbloc_auth_token', JSON.stringify({
                  accessToken: session.access_token,
                  refreshToken: session.refresh_token || undefined,
                  userId: user.id,
                  organizationId: user.organizationId,
                  expiresAt: (session.expires_at || 0) * 1000
                }))
                localStorage.setItem('current_org_id', user.organizationId)

                // 🛡️ Pre-cargar configuración de la organización para el Layout
                try {
                  let org = await supabaseService.getOrganizationById(user.organizationId)
                  if (!org && isSanJudas) {
                    org = {
                      id: jgOrgId,
                      name: 'Juguetes y Novedades San Judas Tadeo',
                      slug: 'sanjudastadeo',
                      logo_url: '/images/juguetes-san-judas-logo.jpeg',
                      settings: {
                        businessName: 'Juguetes y Novedades San Judas Tadeo',
                        tagline: '¡El juguete de tus sueños te espera!',
                        ticketLogoUrl: '/images/sanjudas-ticket-logo.png',
                        ticketPhone: '(442) 600-3500',
                        ticketAddress: 'SAN JUDAS TADEO'
                      }
                    }
                  }

                  if (org && org.id === user.organizationId) {
                    const mergedSettings = {
                      ...(org.settings || {}),
                      id: org.id,
                      name: org.name,
                      businessName: org.settings?.businessName || org.name,
                      slug: org.slug,
                      logoUrl: org.logo_url
                    }
                    useAppStore.getState().setOrganizationSettings(mergedSettings)
                  }
                  // Cargar plan y plan_note al store global
                  if (org?.plan) {
                    useAppStore.getState().setOrgPlan(org.plan, org.settings?.plan_note ?? null)
                  }
                } catch (orgError) {
                  console.warn('⚠️ No se pudo cargar la configuración de la organización:', orgError)
                }
              }
            } else {
              // Resiliencia: si ya teníamos un usuario en el store que coincide, conservarlo
              const persistedUser = useAppStore.getState().currentUser
              if (persistedUser && (persistedUser.email === session.user.email || persistedUser.id === session.user.id)) {
                setAuthenticated(true)
              } else {
                // Usuario sin registro en public.users
                useAppStore.getState().logout()
                resetTenantTheme()
              }
            }
          } else {
            // Si no hay sesión activa en Supabase pero tenemos un usuario persistido localmente y token válido (offline mode)
            const tokenData = getStoredToken()
            const currentStoreUser = useAppStore.getState().currentUser
            if (currentStoreUser && tokenData && (!tokenData.expiresAt || tokenData.expiresAt > Date.now())) {
              setAuthenticated(true)
            } else {
              // 🛡️ AISLAMIENTO: Sin sesión activa ni token válido -> purgar
              useAppStore.getState().logout()
              resetTenantTheme()
            }
          }
        } catch (globalError) {
          console.error('❌ Error crítico en restoreSession:', globalError)
        }
      }

      const timeoutPromise = new Promise<void>((resolve) => setTimeout(resolve, 3500))
      try {
        await Promise.race([runRestore(), timeoutPromise])
      } finally {
        setInitializing(false)
      }
    }

    restoreSession()

    // 🛡️ Sincronización reactiva del estado de autenticación
    const { data: { subscription } } = supabase.auth.onAuthStateChange(async (event, session) => {
      if (event === 'SIGNED_OUT') {
        useAppStore.getState().logout()
        resetTenantTheme()
      } else if ((event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED') && session?.user) {
        const currentStoredUser = useAppStore.getState().currentUser
        if (!currentStoredUser || currentStoredUser.id !== session.user.id) {
          await restoreSession()
        }
      }
    })

    return () => {
      subscription.unsubscribe()
    }
  }, [setCurrentUser, setAuthenticated, setInitializing])

  if (isInitializing) {
    return (
      <div className="min-h-screen bg-slate-900 flex flex-col items-center justify-center">
        <Loader2 className="w-10 h-10 text-emerald-500 animate-spin mb-4" />
        <p className="text-white font-mono text-sm tracking-widest uppercase">Inicializando Sesión...</p>
      </div>
    )
  }

  return (
    <Router future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <OfflineIndicator />
      <AppLayout />
    </Router>
  )
}