import { useState, useEffect } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useAppStore } from '@/store/appStore'
import { BRANDING, isSanJudasUserEmail } from '@/config/branding'
import { tenantHasFeature } from '@/config/tenantFeatures'
import { useAuth } from '@/hooks/useAuth'
import { usePermissions } from '@/hooks/usePermissions'
import { normalizeRole } from '@/config/roles'
import { changeLanguage, normalizeLanguage } from '@/i18n'
import {
  ShoppingCart,
  BarChart3,
  Shield,
  Settings,
  LogOut,
  DollarSign,
  Package,
  Maximize,
  Minimize,
  ShoppingBag,
  LifeBuoy,
  Users,
  Megaphone,
  Bot,
  TrendingUp,
  Receipt,
  Gift,
  Store,
  Menu,
  X,
  ChevronRight,
  Building2
} from 'lucide-react'
import OrganizationSwitcherModal from './OrganizationSwitcherModal'

export default function NavBar() {
  const location = useLocation()
  const navigate = useNavigate()
  const { currentUser, organizationSettings } = useAppStore()
  const { logout } = useAuth()
  const { currentRole } = usePermissions()
  const navRole = normalizeRole(currentUser?.role)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [supportsFullscreen, setSupportsFullscreen] = useState(true)
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false)
  const [showOrgSwitcher, setShowOrgSwitcher] = useState(false)

  const { t, i18n } = useTranslation()
  const activeLang = normalizeLanguage(i18n.resolvedLanguage || i18n.language)
  const isEs = activeLang === 'es'

  useEffect(() => {
    setSupportsFullscreen(!!document.documentElement.requestFullscreen)
  }, [])

  const toggleFullScreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch((e) => {
        console.error(`Error al activar pantalla completa: ${e.message}`)
      })
    } else {
      if (document.exitFullscreen) {
        document.exitFullscreen()
      }
    }
  }

  useEffect(() => {
    const handleFsChange = () => setIsFullscreen(!!document.fullscreenElement)
    document.addEventListener('fullscreenchange', handleFsChange)
    return () => document.removeEventListener('fullscreenchange', handleFsChange)
  }, [])

  // Cerrar menú móvil al cambiar de ruta
  useEffect(() => {
    setIsMobileMenuOpen(false)
  }, [location.pathname])

  if (location.pathname === '/login' || !currentUser) {
    return null
  }

  const handleLogout = async () => {
    if (confirm(t('auth.logoutConfirm'))) {
      await logout()
    }
  }

  const allNavCategories = [
    {
      title: t('nav.sections.dailyOps'),
      items: [
        { path: '/pos', label: t('nav.pos'), desc: t('nav.desc.pos'), icon: ShoppingCart, color: 'bg-emerald-50 text-emerald-600 border-emerald-200', roles: ['admin', 'manager', 'supervisor', 'cashier', 'employee'] },
        { path: '/closing', label: t('nav.closing'), desc: t('nav.desc.closing'), icon: DollarSign, color: 'bg-amber-50 text-amber-600 border-amber-200', roles: ['admin', 'manager', 'supervisor', 'cashier'] },
        { path: '/ecommerce', label: t('nav.ecommerce'), desc: t('nav.desc.ecommerce'), icon: ShoppingBag, color: 'bg-cyan-50 text-cyan-600 border-cyan-200', roles: ['admin', 'manager', 'supervisor'] },
      ]
    },
    {
      title: t('nav.sections.inventoryCatalog'),
      items: [
        { path: '/inventory', label: t('nav.inventory'), desc: t('nav.desc.inventory'), icon: Package, color: 'bg-blue-50 text-blue-600 border-blue-200', roles: ['admin', 'manager', 'supervisor', 'cashier'] },
        { path: '/purchases', label: t('nav.purchases'), desc: t('nav.desc.purchases'), icon: ShoppingBag, color: 'bg-orange-50 text-orange-600 border-orange-200', roles: ['admin', 'manager'] },
        { path: '/wholesale', label: t('nav.wholesale'), desc: t('nav.desc.wholesale'), icon: Package, color: 'bg-indigo-50 text-indigo-600 border-indigo-200', roles: ['admin', 'manager'] },
        { path: '/wholesale-dashboard', label: t('nav.wholesaleDashboard'), desc: t('nav.desc.wholesaleDashboard'), icon: Store, color: 'bg-indigo-50 text-indigo-600 border-indigo-200', roles: ['admin', 'manager', 'wholesaler'] },
      ]
    },
    {
      title: t('nav.sections.commercialMgmt'),
      items: [
        { path: '/clients', label: t('nav.clientsFull'), desc: t('nav.desc.clients'), icon: Users, color: 'bg-purple-50 text-purple-600 border-purple-200', roles: ['admin', 'manager', 'supervisor', 'cashier'] },
        { path: '/reports', label: t('nav.reportsFull'), desc: t('nav.desc.reports'), icon: BarChart3, color: 'bg-teal-50 text-teal-600 border-teal-200', roles: ['admin', 'manager', 'supervisor'] },
        { path: '/invoicing', label: t('nav.invoicing'), desc: t('nav.desc.invoicing'), icon: Receipt, color: 'bg-rose-50 text-rose-600 border-rose-200', roles: ['admin'] },
      ]
    },
    {
      title: t('nav.sections.ai'),
      items: [
        { path: '/agent', label: t('nav.agent'), desc: t('nav.desc.agent'), icon: Bot, color: 'bg-sky-50 text-sky-600 border-sky-200', roles: ['admin', 'manager', 'supervisor'] },
        { path: '/marketing', label: t('nav.marketing'), desc: t('nav.desc.marketing'), icon: Megaphone, color: 'bg-fuchsia-50 text-fuchsia-600 border-fuchsia-200', roles: ['admin', 'manager'] },
        { path: '/analytics', label: t('nav.analytics'), desc: t('nav.desc.analytics'), icon: TrendingUp, color: 'bg-emerald-50 text-emerald-600 border-emerald-200', roles: ['admin', 'manager'] },
      ]
    },
    {
      title: t('nav.sections.adminSettings'),
      items: [
        { path: '/admin', label: t('nav.admin'), desc: t('nav.desc.admin'), icon: Shield, color: 'bg-rose-50 text-rose-600 border-rose-200', roles: ['admin'] },
        { path: '/branches', label: t('nav.branches'), desc: t('nav.desc.branches'), icon: Store, color: 'bg-amber-50 text-amber-600 border-amber-200', roles: ['admin'] },
        { path: '/settings', label: t('nav.settings'), desc: t('nav.desc.settings'), icon: Settings, color: 'bg-slate-100 text-slate-600 border-slate-200', roles: ['admin', 'manager'] },
        { path: '/referral', label: t('nav.referral'), desc: t('nav.desc.referral'), icon: Gift, color: 'bg-amber-50 text-amber-600 border-amber-200', roles: ['admin', 'manager'] },
      ]
    }
  ]

  const isMM = BRANDING.isModaMiel
  const isJG = BRANDING.isJuguetes || currentUser?.organizationId === '324fd41f-b8af-4aef-9ea6-2f954350775a' || isSanJudasUserEmail(currentUser?.email) || (typeof window !== 'undefined' && window.location.hostname.includes('sanjudas'))
  const isLC = BRANDING.isLosChunches
  const isCC = BRANDING.isCombosCafe || currentUser?.organizationId === 'c0b05caf-e000-4a11-9000-202612050001'
  // isBranded: true cuando el tenant tiene colores propios (no el default oscuro)
  const isBranded = isMM || isJG || isLC || isCC
  const activeOrgId = currentUser?.organizationId || organizationSettings?.id || null
  const canShowOnlineStore = !isJG && (activeOrgId ? tenantHasFeature(activeOrgId, 'onlineStoreModule') : false)
  const canShowAiModules = tenantHasFeature(activeOrgId, 'aiModules')
  const canShowWholesale = tenantHasFeature(activeOrgId, 'wholesaleModule')
  const canShowInvoicing = tenantHasFeature(activeOrgId, 'invoicingModule')
  const canShowBranches = tenantHasFeature(activeOrgId, 'branchesModule')

  const filterItemByTenant = (item: any) => {
    if (item.path === '/ecommerce' && !canShowOnlineStore) return false
    if ((item.path === '/marketing' || item.path === '/agent' || item.path === '/analytics') && !canShowAiModules) return false
    if ((item.path === '/wholesale' || item.path === '/wholesale-dashboard') && !canShowWholesale) return false
    if (item.path === '/invoicing' && !canShowInvoicing) return false
    if (item.path === '/branches' && !canShowBranches) return false
    if (item.path === '/referral' && isBranded) return false
    return true
  }

  // Desktop quick favorites
  const favNavbar = organizationSettings?.favorites?.navbar || ['/pos', '/inventory', '/clients', '/reports', '/closing']
  const desktopQuickItems = allNavCategories
    .flatMap(cat => cat.items)
    .filter(item => {
      if (!filterItemByTenant(item)) return false
      return item.roles.includes(navRole) && favNavbar.includes(item.path)
    })

  return (
    <>
      <nav
        className="fixed top-0 left-0 right-0 z-50 border-b backdrop-blur-md transition-colors duration-200 pt-[env(safe-area-inset-top,0px)]"
        style={{
          backgroundColor: 'rgba(255, 255, 255, 0.92)',
          borderBottomColor: 'var(--border-light)',
          color: 'var(--text-main)'
        }}
      >
        <div className="max-w-7xl mx-auto px-2.5 sm:px-4">
          <div className="flex items-center justify-between min-h-[3.25rem] sm:min-h-[3.75rem] py-1 sm:py-0 gap-2">

            {/* Left Section: Mobile Menu Trigger + Brand Logo */}
            <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
              {/* Mobile Hamburger Button */}
              <button
                type="button"
                onClick={() => setIsMobileMenuOpen(true)}
                className="lg:hidden p-2 rounded-lg transition-colors active:scale-95 hover:bg-[var(--surface-muted)]"
                style={{ color: 'var(--text-main)' }}
                title="Abrir menú de navegación"
                aria-label="Abrir menú"
              >
                <Menu size={21} />
              </button>

              <Link to="/pos" className="flex items-center gap-2 group">
                <div
                  className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl overflow-hidden flex items-center justify-center shrink-0 border p-0.5"
                  style={{
                    backgroundColor: 'var(--primary-soft)',
                    borderColor: 'var(--primary-soft-border)'
                  }}
                >
                  {currentUser?.avatar_url ? (
                    <img src={currentUser.avatar_url} alt="Logo" className="w-full h-full object-cover rounded-[8px]" />
                  ) : (
                    <img src={BRANDING.logoUrl} alt="Logo" className="w-full h-full object-cover rounded-[8px]" />
                  )}
                </div>
                <div className="hidden xs:block">
                  <h1 className="font-extrabold text-xs sm:text-sm tracking-tight leading-none truncate max-w-[140px] sm:max-w-[190px]" style={{ color: 'var(--text-main)' }}>
                    {organizationSettings?.businessName || currentUser?.businessName || BRANDING.appName}
                  </h1>
                  <span
                    className="text-[11px] font-semibold block tracking-tight mt-0.5"
                    style={{ color: 'var(--primary)' }}
                  >
                    {BRANDING.whiteLabelName}
                  </span>
                </div>
              </Link>
            </div>

            {/* Desktop Navigation Links */}
            <div className="hidden lg:flex items-center gap-1 flex-1 justify-start ml-4">
              {desktopQuickItems.map(item => {
                const Icon = item.icon
                const isActive = location.pathname === item.path || (item.path !== '/' && location.pathname.startsWith(item.path))
                return (
                  <Link
                    key={item.path}
                    to={item.path}
                    aria-current={isActive ? 'page' : undefined}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl transition-all whitespace-nowrap text-xs sm:text-[13px] ${
                      isActive ? 'font-bold' : 'font-semibold hover:bg-[var(--surface-muted)]'
                    }`}
                    style={isActive ? {
                      backgroundColor: 'var(--primary-soft)',
                      color: 'var(--primary)'
                    } : {
                      color: 'var(--text-secondary)'
                    }}
                  >
                    <Icon size={15} strokeWidth={isActive ? 2.3 : 1.9} />
                    <span>{item.label}</span>
                  </Link>
                )
              })}
            </div>

            {/* Right Action Icons */}
            <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
              <Link
                to="/help"
                className="p-2 rounded-lg transition-colors hover:bg-[var(--surface-muted)]"
                style={{ color: 'var(--text-secondary)' }}
                title={t('nav.helpCenter')}
                aria-label={t('nav.helpCenter')}
              >
                <LifeBuoy size={18} />
              </Link>

              {supportsFullscreen && (
                <button
                  type="button"
                  onClick={toggleFullScreen}
                  className="p-2 rounded-lg transition-colors hover:bg-[var(--surface-muted)] hidden sm:flex"
                  style={{ color: 'var(--text-secondary)' }}
                  title={isFullscreen ? t('nav.fullscreenExit') : t('nav.fullscreenEnter')}
                  aria-label={isFullscreen ? t('nav.fullscreenExit') : t('nav.fullscreenEnter')}
                >
                  {isFullscreen ? <Minimize size={18} /> : <Maximize size={18} />}
                </button>
              )}

              <button
                type="button"
                onClick={() => changeLanguage(isEs ? 'en' : 'es')}
                className="px-2.5 py-1.5 min-h-[34px] text-[11px] font-bold rounded-lg border transition-colors hover:bg-[var(--surface-muted)] flex items-center gap-1"
                style={{
                  borderColor: 'var(--border-light)',
                  color: 'var(--text-main)'
                }}
                title={t('common.switchLanguage')}
                aria-label={t('common.switchLanguage')}
              >
                <span style={{ color: 'var(--primary)' }}>{isEs ? 'ES' : 'EN'}</span>
                <span className="opacity-40">/</span>
                <span className="opacity-60">{isEs ? 'EN' : 'ES'}</span>
              </button>

              {/* User Profile Menu */}
              <div className="relative group">
                <button
                  type="button"
                  onClick={() => navigate('/settings')}
                  className="flex items-center gap-2 p-1 sm:pr-2.5 rounded-xl border transition-colors hover:bg-[var(--surface-muted)]"
                  style={{ borderColor: 'var(--border-light)' }}
                >
                  <div
                    className="w-7 h-7 rounded-lg flex items-center justify-center font-bold text-xs text-white"
                    style={{ backgroundColor: 'var(--primary)' }}
                  >
                    {currentUser?.username?.charAt(0).toUpperCase() || 'U'}
                  </div>
                  <div className="text-left hidden md:block">
                    <div className="text-[11px] font-semibold uppercase tracking-wide leading-none mb-0.5" style={{ color: 'var(--text-secondary)' }}>
                      {currentRole}
                    </div>
                    <div className="text-xs font-bold leading-none truncate max-w-[96px]" style={{ color: 'var(--text-main)' }}>
                      {currentUser?.username}
                    </div>
                  </div>
                </button>

                {/* Dropdown Menu Desktop */}
                <div
                  className="absolute right-0 mt-2 w-52 bg-white border rounded-2xl opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all duration-150 translate-y-1 group-hover:translate-y-0 z-[60] overflow-hidden"
                  style={{
                    borderColor: 'var(--border-light)',
                    boxShadow: 'var(--shadow-elevated)'
                  }}
                >
                  <div className="p-1.5 space-y-0.5">
                    {!isBranded && (
                      <button
                        type="button"
                        onClick={() => setShowOrgSwitcher(true)}
                        className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-semibold text-amber-800 hover:bg-amber-50 rounded-xl transition-colors text-left"
                      >
                        <Building2 size={15} className="text-amber-600 shrink-0" />
                        <span>{t('nav.switchOrg')}</span>
                      </button>
                    )}
                    <Link to="/settings" className="flex items-center gap-2.5 px-3 py-2 text-xs font-semibold hover:bg-[var(--surface-muted)] rounded-xl transition-colors" style={{ color: 'var(--text-main)' }}>
                      <Settings size={15} style={{ color: 'var(--text-secondary)' }} className="shrink-0" />
                      <span>{t('nav.settings')}</span>
                    </Link>
                    <button
                      type="button"
                      onClick={handleLogout}
                      className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-semibold text-rose-600 hover:bg-rose-50 rounded-xl transition-colors text-left"
                    >
                      <LogOut size={15} className="shrink-0" />
                      <span>{t('auth.logout')}</span>
                    </button>
                  </div>
                </div>
              </div>

            </div>
          </div>
        </div>
      </nav>

      {/* ========================================================================= */}
      {/* MOBILE NAVIGATION DRAWER (Slide-Over Sheet) */}
      {/* ========================================================================= */}
      {isMobileMenuOpen && (
        <div className="lg:hidden fixed inset-0 z-[100] flex">
          {/* Backdrop */}
          <div 
            className="fixed inset-0 bg-black/60 backdrop-blur-sm transition-opacity"
            onClick={() => setIsMobileMenuOpen(false)}
          />

          {/* Drawer Content */}
          <div className="relative w-[290px] max-w-[85vw] bg-white text-slate-900 border-r border-slate-200 flex flex-col h-full shadow-2xl z-10 animate-fadeIn">
            {/* Drawer Header */}
            <div className="p-3.5 border-b border-slate-200 flex items-center justify-between gap-3 bg-[var(--bg-canvas)]">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className={`w-9 h-9 rounded-xl overflow-hidden border shrink-0 ${
                  isBranded ? 'border-[var(--primary)]/30 bg-[var(--primary)]' : 'border-amber-500/30 bg-slate-900'
                }`}>
                  <img src={BRANDING.logoUrl} alt="Logo" className="w-full h-full object-cover" />
                </div>
                <div className="min-w-0">
                  <h3 className="font-black text-xs text-slate-900 truncate">
                    {organizationSettings?.businessName || BRANDING.appName}
                  </h3>
                  <div className="flex items-center gap-1.5 mt-0.5">
                    <span className={`text-[11px] font-mono uppercase px-1.5 py-0.2 rounded border font-bold ${
                      isBranded
                        ? 'bg-[var(--primary)]/10 text-[var(--primary)] border-[var(--primary)]/30'
                        : 'bg-teal-50 text-teal-700 border-teal-200'
                    }`}>
                      {currentRole}
                    </span>
                    <span className="text-[11px] text-slate-600 font-semibold truncate">
                      {currentUser?.username}
                    </span>
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsMobileMenuOpen(false)}
                className="p-1.5 text-slate-600 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors"
                aria-label="Cerrar menú"
              >
                <X size={18} />
              </button>
            </div>

            {/* Drawer Body (Navigation List) */}
            <div className="flex-1 overflow-y-auto p-2.5 space-y-3.5 custom-scrollbar">
              {allNavCategories.map((category, catIdx) => {
                const userFilteredItems = category.items.filter(item => {
                  if (!filterItemByTenant(item)) return false
                  return item.roles.includes(navRole)
                })
                if (userFilteredItems.length === 0) return null

                return (
                  <div key={catIdx} className="space-y-1">
                    <p className="text-[11px] font-black uppercase tracking-widest text-slate-600 px-2.5 py-0.5 font-mono">
                      {category.title === t('nav.sections.ai') && !canShowAiModules ? t('nav.sections.analyticsProjections') : category.title}
                    </p>
                    <div className="space-y-1">
                      {userFilteredItems.map((item) => {
                        const Icon = item.icon
                        const isActive = location.pathname === item.path || (item.path !== '/' && location.pathname.startsWith(item.path))
                        return (
                          <Link
                            key={item.path}
                            to={item.path}
                            onClick={() => setIsMobileMenuOpen(false)}
                            className={`flex items-center justify-between px-2.5 py-2 rounded-xl transition-colors ${
                              isActive ? 'font-semibold' : 'hover:bg-[var(--surface-muted)]'
                            }`}
                            style={isActive ? {
                              backgroundColor: 'var(--primary-soft)',
                              color: 'var(--primary)'
                            } : {
                              color: 'var(--text-main)'
                            }}
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <div
                                className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 transition-colors"
                                style={isActive ? {
                                  backgroundColor: 'var(--primary)',
                                  color: '#FFFFFF'
                                } : {
                                  color: 'var(--text-secondary)'
                                }}
                              >
                                <Icon size={17} strokeWidth={isActive ? 2.25 : 1.9} />
                              </div>
                              <div className="min-w-0 text-left">
                                <span
                                  className={`block text-[13.5px] truncate leading-snug ${isActive ? 'font-bold' : 'font-semibold'}`}
                                  style={{ color: isActive ? 'var(--primary)' : 'var(--text-main)' }}
                                >
                                  {item.label}
                                </span>
                                {(item as any).desc && (
                                  <p className="text-[11px] truncate leading-tight mt-0.5 font-normal" style={{ color: 'var(--text-secondary)' }}>
                                    {(item as any).desc}
                                  </p>
                                )}
                              </div>
                            </div>
                            {!isActive && (
                              <ChevronRight size={14} style={{ color: 'var(--text-secondary)' }} className="shrink-0 ml-1 opacity-60" />
                            )}
                          </Link>
                        )
                      })}
                    </div>
                  </div>
                )
              })}
            </div>

            {/* Drawer Footer */}
            <div className="p-3 border-t border-slate-200 bg-slate-50 space-y-2 safe-bottom">
              {!isBranded && (
                <button
                  type="button"
                  onClick={() => {
                    setIsMobileMenuOpen(false)
                    setShowOrgSwitcher(true)
                  }}
                  className="w-full flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-700 border border-amber-200 text-xs font-bold transition-colors"
                >
                  <Building2 size={16} />
                  <span>{t('nav.switchOrgFull')}</span>
                </button>
              )}

              <button
                type="button"
                onClick={handleLogout}
                className="w-full flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl bg-white hover:bg-red-50 text-red-600 border border-slate-200 hover:border-red-200 text-xs font-bold transition-colors"
              >
                <LogOut size={16} />
                <span>{t('auth.logout')}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal para cambiar de organización / negocio */}
      {showOrgSwitcher && (
        <OrganizationSwitcherModal
          isOpen={showOrgSwitcher}
          onClose={() => setShowOrgSwitcher(false)}
        />
      )}
    </>
  )
}
