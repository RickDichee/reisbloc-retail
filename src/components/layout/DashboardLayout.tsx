import React, { useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAppStore } from '@/store/appStore';
import { BRANDING, isSanJudasUserEmail } from '@/config/branding';
import { tenantHasFeature } from '@/config/tenantFeatures';
import {
    Shield,
    Users,
    Package,
    LogOut,
    Menu,
    X,
    Store,
    BarChart3,
    DollarSign,
    ChevronLeft,
    ChevronRight,
    Settings,
    Banknote,
    Coins,
    Megaphone,
    Bot,
    TrendingUp,
    Building2,
    ChefHat,
    UtensilsCrossed
} from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { usePlanLimits } from '@/hooks/usePlanLimits';
import OrganizationSwitcherModal from './OrganizationSwitcherModal';

interface DashboardLayoutProps {
    children: React.ReactNode;
}

export const DashboardLayout: React.FC<DashboardLayoutProps> = ({ children }) => {
    const navigate = useNavigate();
    const location = useLocation();
    const { t } = useTranslation();
    const { currentUser, organizationSettings, accessibility } = useAppStore();
    const { logout } = useAuth();
    const { planName } = usePlanLimits();
    const [isSidebarOpen, setIsSidebarOpen] = useState(false);
    const [showOrgSwitcher, setShowOrgSwitcher] = useState(false);
    const [isMini, setIsMini] = useState(() => {
        const saved = localStorage.getItem('sidebar_mini');
        if (saved !== null) return saved === 'true';
        return typeof window !== 'undefined' ? window.innerWidth < 1280 : false;
    });

    const toggleMini = () => {
        const newState = !isMini;
        setIsMini(newState);
        localStorage.setItem('sidebar_mini', String(newState));
    };

    const rawRole = (currentUser?.role || 'employee').toLowerCase();
    const userRole = ['superadmin', 'owner'].includes(rawRole) ? 'admin' : rawRole;
    const activeOrgId = currentUser?.organizationId || organizationSettings?.id || null;
    const isJuguetesTenant = BRANDING.isJuguetes || activeOrgId === '324fd41f-b8af-4aef-9ea6-2f954350775a' || isSanJudasUserEmail(currentUser?.email) || (typeof window !== 'undefined' && window.location.hostname.includes('sanjudas'));
    const isCombosCafeTenant = BRANDING.isCombosCafe || activeOrgId === 'c0b05caf-e000-4a11-9000-202612050001';
    const isBrandedTenant = BRANDING.isModaMiel || isJuguetesTenant || BRANDING.isLosChunches || isCombosCafeTenant;
    const isPosPage = location.pathname === '/pos' || location.pathname.startsWith('/pos');
    const canShowOnlineStore = !isJuguetesTenant && (activeOrgId ? tenantHasFeature(activeOrgId, 'onlineStoreModule') : false);
    const canShowAiModules = tenantHasFeature(activeOrgId, 'aiModules');
    const canShowKds = tenantHasFeature(activeOrgId, 'kdsModule') || BRANDING.isCombosCafe;
    const canShowRecipes = tenantHasFeature(activeOrgId, 'recipesModule');

    const sections = [
        {
            titleKey: 'registerOps',
            title: t('nav.sections.registerOps'),
            roles: ['admin', 'manager', 'cashier', 'employee', 'supervisor'],
            items: [
                { label: t('nav.pos'), desc: t('nav.desc.pos'), icon: Banknote, path: '/pos', color: 'bg-emerald-50 text-emerald-600 border-emerald-200', roles: ['admin', 'manager', 'cashier', 'employee', 'supervisor'] },
                { label: t('nav.kitchen'), desc: t('nav.desc.kitchen'), icon: ChefHat, path: '/kitchen', color: 'bg-amber-50 text-amber-700 border-amber-200', roles: ['admin', 'manager', 'cashier', 'employee', 'supervisor'] },
                { label: t('nav.closing'), desc: t('nav.desc.closing'), icon: DollarSign, path: '/closing', color: 'bg-amber-50 text-amber-600 border-amber-200', roles: ['admin', 'manager', 'cashier', 'supervisor'] },
                { label: t('nav.ecommerce'), desc: t('nav.desc.ecommerce'), icon: Store, path: '/ecommerce', color: 'bg-cyan-50 text-cyan-600 border-cyan-200', roles: ['admin', 'manager'] }
            ]
        },
        {
            titleKey: 'inventoryCatalog',
            title: t('nav.sections.inventoryCatalog'),
            roles: ['admin', 'manager', 'supervisor', 'cashier'],
            items: [
                { label: t('nav.inventory'), desc: t('nav.desc.inventory'), icon: Package, path: '/inventory', color: 'bg-blue-50 text-blue-600 border-blue-200', roles: ['admin', 'manager', 'supervisor', 'cashier'] },
                { label: t('nav.recipes'), desc: t('nav.desc.recipes'), icon: UtensilsCrossed, path: '/recipes', color: 'bg-amber-50 text-amber-700 border-amber-200', roles: ['admin', 'manager', 'supervisor'] },
                { label: t('nav.purchases'), desc: t('nav.desc.purchases'), icon: Coins, path: '/purchases', color: 'bg-orange-50 text-orange-600 border-orange-200', roles: ['admin', 'manager'] }
            ]
        },
        {
            titleKey: 'clientsFinance',
            title: t('nav.sections.clientsFinance'),
            roles: ['admin', 'manager', 'supervisor'],
            items: [
                { label: t('nav.clients'), desc: t('nav.desc.clients'), icon: Users, path: '/clients', color: 'bg-purple-50 text-purple-600 border-purple-200', roles: ['admin', 'manager', 'supervisor'] },
                { label: t('nav.reports'), desc: t('nav.desc.reports'), icon: BarChart3, path: '/reports', color: 'bg-teal-50 text-teal-600 border-teal-200', roles: ['admin', 'manager', 'supervisor'] }
            ]
        },
        {
            titleKey: 'ai',
            title: t('nav.sections.ai'),
            roles: ['admin', 'manager'],
            items: [
                { label: t('nav.marketing'), desc: t('nav.desc.marketing'), icon: Megaphone, path: '/marketing', color: 'bg-fuchsia-50 text-fuchsia-600 border-fuchsia-200', roles: ['admin', 'manager'] },
                { label: t('nav.agent'), desc: t('nav.desc.agent'), icon: Bot, path: '/agent', color: 'bg-sky-50 text-sky-600 border-sky-200', roles: ['admin', 'manager'] },
                { label: t('nav.analytics'), desc: t('nav.desc.analytics'), icon: TrendingUp, path: '/analytics', color: 'bg-emerald-50 text-emerald-600 border-emerald-200', roles: ['admin', 'manager'] }
            ]
        },
        {
            titleKey: 'settingsSystem',
            title: t('nav.sections.settingsSystem'),
            roles: ['admin', 'manager'],
            items: [
                { label: t('nav.admin'), desc: t('nav.desc.admin'), icon: Shield, path: '/admin', color: 'bg-rose-50 text-rose-600 border-rose-200', roles: ['admin'] },
                { label: t('nav.settings'), desc: t('nav.desc.settings'), icon: Settings, path: '/settings', color: 'bg-slate-100 text-slate-600 border-slate-200', roles: ['admin', 'manager'] }
            ]
        }
    ];

    const visibleSections = sections.filter(sec => sec.roles.includes(userRole));
    const finalMenuItems = visibleSections.flatMap(sec => {
        const visibleItems = sec.items.filter(item => {
            if (item.path === '/ecommerce' && !canShowOnlineStore) return false;
            if (item.path === '/kitchen') return canShowKds;
            if (item.path === '/recipes') return canShowRecipes;
            if ((item.path === '/marketing' || item.path === '/agent' || item.path === '/analytics') && !canShowAiModules) return false;
            if (item.path === '/admin' || item.path === '/settings') return true;
            const favSidebar = organizationSettings?.favorites?.sidebar || ['/pos', '/inventory', '/clients', '/reports', '/purchases', '/closing'];
            return favSidebar.includes(item.path) || location.pathname === item.path;
        });
        if (visibleItems.length === 0) return [];
        return [
            { label: (sec as any).titleKey === 'ai' && !canShowAiModules ? t('nav.sections.analyticsProjections') : sec.title, isHeader: true },
            ...visibleItems
        ];
    });

    const handleLogout = async () => {
        await logout();
        navigate('/');
    };

    // 4 core mobile bottom items (+ botón Menú)
    const mobileBottomItems = canShowKds
        ? [
            { label: t('nav.posShort'), icon: Banknote, path: '/pos' },
            { label: t('nav.kitchenShort'), icon: ChefHat, path: '/kitchen' },
            { label: t('nav.inventoryShort'), icon: Package, path: '/inventory' },
            { label: t('nav.closingShort'), icon: DollarSign, path: '/closing' },
        ]
        : [
            { label: t('nav.posShort'), icon: Banknote, path: '/pos' },
            { label: t('nav.inventoryShort'), icon: Package, path: '/inventory' },
            { label: t('nav.clients'), icon: Users, path: '/clients' },
            { label: t('nav.closingShort'), icon: DollarSign, path: '/closing' },
        ];

    // En móvil/drawer abierto NUNCA colapsar labels (isMini solo aplica en desktop)
    const isCollapsed = isMini && !isSidebarOpen;

    return (
        <div className="flex h-dvh bg-[var(--bg-canvas)] overflow-hidden transition-colors duration-200 pt-[calc(3.25rem+env(safe-area-inset-top,0px))] sm:pt-[calc(3.75rem+env(safe-area-inset-top,0px))]">
            {/* Sidebar Overlay for Mobile */}
            <div
                className={`fixed inset-0 z-[65] bg-black/60 backdrop-blur-sm md:hidden transition-opacity duration-300 ${
                    isSidebarOpen ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
                }`}
                onClick={() => setIsSidebarOpen(false)}
            />

            {/* Sidebar (Desktop static / Mobile slide-over drawer) */}
            <aside
                className={`fixed md:static z-[70] inset-y-0 left-0 bg-[var(--bg-surface)] border-r border-[var(--border-light)] transition-all duration-300 ease-in-out flex flex-col pt-[env(safe-area-inset-top,0px)] md:pt-0 shrink-0 ${
                    isSidebarOpen ? 'translate-x-0 w-[280px] shadow-2xl' : '-translate-x-full md:translate-x-0'
                } ${isMini ? 'md:w-[76px]' : 'md:w-64'}`}
            >
                {/* Logo Area / Mobile Header */}
                <div className={`px-4 py-3.5 border-b border-[var(--border-light)] flex items-center justify-between gap-3 ${isCollapsed ? 'justify-center px-2 overflow-hidden' : ''}`}>
                    <div className="flex items-center gap-2.5 min-w-0">
                        <div
                            className="p-0.5 rounded-xl shrink-0 flex items-center justify-center w-9 h-9 overflow-hidden border shadow-xs"
                            style={{
                                backgroundColor: 'var(--primary-soft)',
                                borderColor: 'var(--primary-soft-border)'
                            }}
                        >
                            {organizationSettings?.logoUrl ? (
                                <img src={organizationSettings.logoUrl} alt="Logo" className="w-full h-full object-cover rounded-[10px]" />
                            ) : (
                                <img src={BRANDING.logoUrl} alt="Logo" className="w-full h-full object-cover rounded-[10px]" />
                            )}
                        </div>
                        {!isCollapsed && (
                            <div className="animate-fadeIn min-w-0">
                                <h1 className="text-sm font-extrabold tracking-tight truncate leading-tight" style={{ color: 'var(--text-main)' }}>
                                    {organizationSettings?.businessName || BRANDING.appName}
                                </h1>
                                <p className="text-[11px] font-medium truncate mt-0.5" style={{ color: 'var(--text-secondary)' }}>{BRANDING.receiptTagline}</p>
                            </div>
                        )}
                    </div>

                    {/* Close button for mobile drawer */}
                    <button
                        type="button"
                        onClick={() => setIsSidebarOpen(false)}
                        className="md:hidden p-1.5 rounded-lg transition-colors hover:bg-[var(--surface-muted)]"
                        style={{ color: 'var(--text-secondary)' }}
                        aria-label="Cerrar barra lateral"
                    >
                        <X size={18} />
                    </button>
                </div>

                {/* Clean Modular Navigation List */}
                <div className="px-2.5 py-3 overflow-y-auto flex-1 custom-scrollbar">
                    <nav className="space-y-0.5" aria-label="Navegación principal">
                        {finalMenuItems.map((item, idx) => {
                            if (item.isHeader) {
                                return (
                                    <div key={idx} className={`px-2.5 pt-4 first:pt-1 pb-1.5 ${isCollapsed ? 'flex justify-center px-0' : ''}`}>
                                        {isCollapsed ? (
                                            <div className="h-px w-7" style={{ backgroundColor: 'var(--border-light)' }} />
                                        ) : (
                                            <p
                                                className="text-[11px] font-semibold uppercase tracking-wider"
                                                style={{ color: 'var(--text-secondary)' }}
                                            >
                                                {item.label}
                                            </p>
                                        )}
                                    </div>
                                );
                            }

                            const isActive = item.path ? (location.pathname === item.path || (item.path !== '/' && location.pathname.startsWith(item.path))) : false;

                            return (
                                <button
                                    key={item.path || idx}
                                    type="button"
                                    onClick={() => {
                                        if (item.path) {
                                            navigate(item.path);
                                            setIsSidebarOpen(false);
                                        }
                                    }}
                                    title={isMini ? `${item.label} - ${(item as any).desc || ''}` : ''}
                                    aria-current={isActive ? 'page' : undefined}
                                    className={`w-full flex items-center rounded-xl transition-all duration-150 group relative ${
                                        isMini ? 'justify-center p-2' : 'px-2.5 py-2 gap-2.5'
                                    } ${isActive ? 'font-semibold' : 'hover:bg-[var(--surface-muted)]'}`}
                                    style={isActive ? {
                                        backgroundColor: 'var(--primary-soft)',
                                        color: 'var(--primary)'
                                    } : {
                                        color: 'var(--text-main)'
                                    }}
                                >
                                    {isActive && !isMini && (
                                        <span
                                            className="absolute left-0 top-2.5 bottom-2.5 w-[3px] rounded-r-full"
                                            style={{ backgroundColor: 'var(--primary)' }}
                                        />
                                    )}

                                    {item.icon && (
                                        <div
                                            className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 transition-colors"
                                            style={isActive ? {
                                                backgroundColor: 'var(--primary)',
                                                color: '#FFFFFF'
                                            } : {
                                                backgroundColor: 'transparent',
                                                color: 'var(--text-secondary)'
                                            }}
                                        >
                                            <item.icon size={17} strokeWidth={isActive ? 2.25 : 1.9} />
                                        </div>
                                    )}
                                    {!isCollapsed && (
                                        <div className="flex-1 text-left min-w-0">
                                            <span
                                                className={`block text-[13.5px] truncate leading-snug transition-colors ${
                                                    isActive ? 'font-bold' : 'font-semibold'
                                                }`}
                                                style={{ color: isActive ? 'var(--primary)' : 'var(--text-main)' }}
                                            >
                                                {item.label}
                                            </span>
                                            {(item as any).desc && (
                                                <p
                                                    className="text-[11px] truncate leading-tight mt-0.5 font-normal"
                                                    style={{ color: 'var(--text-secondary)' }}
                                                >
                                                    {(item as any).desc}
                                                </p>
                                            )}
                                        </div>
                                    )}
                                </button>
                            );
                        })}
                    </nav>
                </div>

                {/* User Footer & Actions */}
                <div className="mt-auto p-2.5 border-t border-[var(--border-light)]" style={{ backgroundColor: 'var(--bg-canvas)' }}>
                    <div
                        className={`flex items-center gap-2.5 px-2.5 py-2 mb-2 rounded-xl border ${isCollapsed ? 'justify-center px-0' : ''}`}
                        style={{
                            backgroundColor: 'var(--bg-surface)',
                            borderColor: 'var(--border-light)'
                        }}
                    >
                        <div
                            className="h-8 w-8 rounded-lg flex items-center justify-center font-bold text-xs shrink-0 text-white"
                            style={{ backgroundColor: 'var(--primary)' }}
                        >
                            {currentUser?.username?.charAt(0).toUpperCase() || 'U'}
                        </div>
                        {!isCollapsed && (
                            <div className="overflow-hidden animate-fadeIn min-w-0">
                                <p className="text-xs font-bold truncate" style={{ color: 'var(--text-main)' }}>{currentUser?.username || 'Usuario'}</p>
                                <div className="flex items-center gap-1.5 mt-0.5">
                                    <span className="text-[11px] uppercase font-medium tracking-wide" style={{ color: 'var(--text-secondary)' }}>{currentUser?.role || 'Staff'}</span>
                                    <span className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>&middot; {planName}</span>
                                </div>
                            </div>
                        )}
                    </div>

                    {!isCollapsed && !isBrandedTenant && (
                        <button
                            type="button"
                            onClick={() => setShowOrgSwitcher(true)}
                            className="w-full flex items-center rounded-xl text-amber-800 bg-amber-50 hover:bg-amber-100 transition-colors text-xs font-semibold border border-amber-200/80 gap-2 px-3 py-2 mb-1.5"
                        >
                            <Building2 size={15} className="shrink-0" />
                            <span className="truncate">{t('nav.switchOrg')}</span>
                        </button>
                    )}

                    <button
                        type="button"
                        onClick={handleLogout}
                        className={`w-full flex items-center rounded-xl text-rose-600 bg-white hover:bg-rose-50 transition-colors text-xs font-semibold border border-[var(--border-light)] hover:border-rose-200 ${
                            isCollapsed ? 'justify-center p-2' : 'gap-2 px-3 py-2'
                        }`}
                    >
                        <LogOut size={15} className="shrink-0" />
                        {!isCollapsed && <span className="animate-fadeIn">{t('auth.logout')}</span>}
                    </button>

                    {/* Collapse Toggle Button (Desktop Only) */}
                    <button
                        type="button"
                        onClick={toggleMini}
                        className="hidden lg:flex mt-2 w-full items-center justify-center p-1.5 rounded-xl bg-white border border-[var(--border-light)] hover:bg-[var(--surface-muted)] transition-colors"
                        style={{ color: 'var(--text-secondary)' }}
                        title={isMini ? t('nav.expandSidebar') : t('nav.collapseSidebar')}
                        aria-label={isMini ? t('nav.expandSidebar') : t('nav.collapseSidebar')}
                    >
                        {isMini ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
                    </button>
                </div>
            </aside>

            {/* Main Content */}
            <main className={`flex-1 flex flex-col h-full overflow-hidden relative ${accessibility.largeText ? 'text-lg' : ''} ${accessibility.highContrast ? 'high-contrast-mode' : ''}`}>
                <div className={`flex-1 overflow-auto p-2 sm:p-3 ${isPosPage ? 'pb-[calc(5.5rem+env(safe-area-inset-bottom,0px))] md:pb-5' : 'pb-[calc(6rem+env(safe-area-inset-bottom,0px))] scroll-pb-[calc(6rem+env(safe-area-inset-bottom,0px))]'} md:pb-6 lg:p-5 ${accessibility.largeText ? 'text-lg' : ''}`}>
                    <div className="w-full max-w-[1720px] mx-auto h-full">
                        {children}
                    </div>
                </div>

                {/* Mobile Sticky Bottom Navigation (Accessible thumb bar) - Oculto en POS para no obstruir la barra de venta y cobro */}
                {!isPosPage && (
                    <div
                        className="md:hidden fixed bottom-0 left-0 right-0 z-40 min-h-[4.25rem] backdrop-blur-md border-t flex items-center justify-around py-1 safe-bottom w-full"
                        style={{
                            backgroundColor: 'rgba(255, 255, 255, 0.94)',
                            borderTopColor: 'var(--border-light)',
                            boxShadow: '0 -4px 16px rgba(15, 23, 42, 0.05)'
                        }}
                    >
                        {mobileBottomItems.map((item) => {
                            const Icon = item.icon;
                            const isActive = location.pathname === item.path || (item.path !== '/' && location.pathname.startsWith(item.path));
                            return (
                                <button
                                    key={item.path}
                                    type="button"
                                    onClick={() => navigate(item.path)}
                                    className="flex flex-col items-center justify-center gap-0.5 px-2.5 py-1.5 min-w-[56px] min-h-[46px] rounded-xl transition-all active:scale-95"
                                    style={isActive ? {
                                        color: 'var(--primary)',
                                        backgroundColor: 'var(--primary-soft)'
                                    } : {
                                        color: 'var(--text-secondary)'
                                    }}
                                >
                                    <Icon size={18} strokeWidth={isActive ? 2.3 : 1.9} />
                                    <span className={`text-[11px] tracking-tight text-center ${isActive ? 'font-bold' : 'font-medium'}`}>{item.label}</span>
                                </button>
                            );
                        })}
                        <button
                            type="button"
                            onClick={() => setIsSidebarOpen(true)}
                            className="flex flex-col items-center justify-center gap-0.5 px-2.5 py-1.5 min-w-[56px] min-h-[46px] rounded-xl active:scale-95"
                            style={{ color: 'var(--text-secondary)' }}
                        >
                            <Menu size={18} />
                            <span className="text-[11px] tracking-tight text-center font-medium">{t('nav.menu')}</span>
                        </button>
                    </div>
                )}
            </main>

            {/* Modal para alternar organizaciones / negocios */}
            {showOrgSwitcher && (
                <OrganizationSwitcherModal
                    isOpen={showOrgSwitcher}
                    onClose={() => setShowOrgSwitcher(false)}
                />
            )}
        </div>
    );
};

export default DashboardLayout;
