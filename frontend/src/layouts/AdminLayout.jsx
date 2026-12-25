import { useEffect, useMemo, useRef, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  Activity,
  ArrowLeftRight,
  Bell,
  CalendarClock,
  Check,
  ChevronDown,
  FileBarChart2,
  Gavel,
  Layers,
  LayoutDashboard,
  LogOut,
  Menu,
  Search,
  Send,
  Settings,
  ShieldCheck,
  Users,
  Wallet,
  WalletCards,
  X,
} from 'lucide-react';
import { NAV_ITEMS, APP_ROUTES } from '../constants/routes';
import { useDashboardData } from '../data/DashboardContext';
import { Dropdown, StatusBadge, useToast } from '../components/ui';
import { cn, formatCurrency, formatRelativeTime } from '../utils/formatters';

const NAV_ICON_MAP = {
  dashboard: LayoutDashboard,
  members: Users,
  'chit-groups': Layers,
  collections: CalendarClock,
  'initial-payments': WalletCards,
  auctions: Gavel,
  payouts: Wallet,
  notifications: Send,
  reports: FileBarChart2,
  transactions: ArrowLeftRight,
  'audit-logs': Activity,
  settings: Settings,
};

const NAV_GROUPS = [
  {
    label: 'Core',
    keys: ['dashboard', 'members', 'chit-groups'],
  },
  {
    label: 'Operations',
    keys: ['collections', 'initial-payments', 'auctions', 'payouts'],
  },
  {
    label: 'Ledger & Admin',
    keys: ['notifications', 'reports', 'transactions', 'audit-logs', 'settings'],
  },
];

function BrandMark() {
  return (
    <svg
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect width="24" height="24" rx="6" fill="#356AE6" />
      <path d="M7 8.5H17" stroke="#FFFFFF" strokeWidth="1.75" strokeLinecap="round" />
      <path d="M7 12H14" stroke="#FFFFFF" strokeWidth="1.75" strokeLinecap="round" />
      <path d="M7 15.5H11.5" stroke="#FFFFFF" strokeWidth="1.75" strokeLinecap="round" />
    </svg>
  );
}

export function AdminLayout({ children, onSelectSearchResult }) {
  const location = useLocation();
  const navigate = useNavigate();
  const { addToast } = useToast();
  const {
    admin,
    members,
    groups,
    openSchedules,
    transactions,
    notifications,
    unreadNotificationCount,
    markNotificationRead,
    markAllNotificationsRead,
  } = useDashboardData();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);

  const notifRef = useRef(null);
  const searchRef = useRef(null);

  const currentNav =
    location.pathname === APP_ROUTES.DIVIDENDS
      ? { label: 'Dividend Management' }
      : NAV_ITEMS.find((item) => item.path === location.pathname) || NAV_ITEMS[0];

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!mobileMenuOpen) return undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [mobileMenuOpen]);

  useEffect(() => {
    function handleOutside(event) {
      if (notifRef.current && !notifRef.current.contains(event.target)) {
        setNotifOpen(false);
      }
      if (searchRef.current && !searchRef.current.contains(event.target)) {
        setSearchOpen(false);
      }
    }
    function handleEsc(event) {
      if (event.key === 'Escape') {
        setNotifOpen(false);
        setSearchOpen(false);
        setMobileMenuOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, []);

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];

    const matches = [];

    transactions.forEach((txn) => {
      if (
        txn.memberName.toLowerCase().includes(q) ||
        txn.receiptNumber.toLowerCase().includes(q) ||
        txn.groupName.toLowerCase().includes(q)
      ) {
        matches.push({
          id: txn.id,
          type: 'transaction',
          title: `${txn.memberName} · ${txn.receiptNumber}`,
          subtitle: `${txn.groupName} · ${formatCurrency(txn.amount)}`,
          payload: txn,
        });
      }
    });

    openSchedules.forEach((sch) => {
      if (
        sch.memberName.toLowerCase().includes(q) ||
        sch.groupName.toLowerCase().includes(q) ||
        sch.memberPhone.toLowerCase().includes(q)
      ) {
        matches.push({
          id: sch.id,
          type: 'schedule',
          title: `${sch.memberName} · Cycle ${sch.cycleNumber}`,
          subtitle: `Due ${formatCurrency(sch.remainingAmount)} · ${sch.groupName}`,
          payload: sch,
        });
      }
    });

    const qDigits = q.replace(/\D/g, '');
    members.forEach((mem) => {
      const phoneDigits = `${mem.phone || ''} ${mem.alternatePhone || ''}`.replace(/\D/g, '');
      if (
        mem.fullName.toLowerCase().includes(q) ||
        mem.id.toLowerCase().includes(q) ||
        mem.phone.toLowerCase().includes(q) ||
        (qDigits.length >= 2 && phoneDigits.includes(qDigits))
      ) {
        matches.push({
          id: mem.id,
          type: 'member',
          title: `${mem.fullName} (${mem.id})`,
          subtitle: `${mem.phone} · ${mem.status === 'active' ? 'Active member' : 'Inactive'}`,
          payload: mem,
        });
      }
    });

    groups.forEach((grp) => {
      if (
        grp.name.toLowerCase().includes(q) ||
        grp.type.toLowerCase().includes(q) ||
        grp.id.toLowerCase().includes(q)
      ) {
        matches.push({
          id: grp.id,
          type: 'group',
          title: grp.name,
          subtitle: `${grp.type} Chit · ${grp.memberCount} members`,
          payload: grp,
        });
      }
    });

    return matches.slice(0, 8);
  }, [groups, members, openSchedules, searchQuery, transactions]);

  function handleResultPick(item) {
    setSearchOpen(false);
    setSearchQuery('');
    if (onSelectSearchResult) {
      onSelectSearchResult(item);
    } else if (item.type === 'group') {
      navigate(APP_ROUTES.CHIT_GROUPS);
    }
  }

  function renderSidebarContent(isMobile = false) {
    return (
      <div className="flex h-full flex-col bg-sidebar text-white">
        <div className="flex h-16 shrink-0 items-center justify-between border-b border-white/10 px-4">
          <div className="flex items-center gap-2.5">
            <BrandMark />
            <span className="text-[17px] font-semibold tracking-[-0.01em] text-white">
              ChitManager
            </span>
          </div>
          {isMobile ? (
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              aria-label="Close navigation"
              className="flex h-8 w-8 items-center justify-center rounded-control text-[#B8C3D4] hover:bg-white/10 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
            >
              <X className="h-4 w-4" strokeWidth={1.5} />
            </button>
          ) : null}
        </div>

        <nav
          aria-label="Primary navigation"
          className="flex-1 overflow-y-auto px-3 py-4"
        >
          {NAV_GROUPS.map((group, groupIdx) => (
            <div key={group.label} className={groupIdx > 0 ? 'mt-6' : ''}>
              <p className="px-3 pb-2 text-xs font-medium text-[#8A99B2]">
                {group.label}
              </p>
              <ul className="space-y-1">
                {group.keys.map((key) => {
                  const navItem = NAV_ITEMS.find((n) => n.key === key);
                  if (!navItem) return null;
                  const Icon = NAV_ICON_MAP[key] || LayoutDashboard;

                  return (
                    <li key={navItem.key}>
                      <NavLink
                        to={navItem.path}
                        end={navItem.path === APP_ROUTES.DASHBOARD}
                        className={({ isActive }) => {
                          const effectiveActive =
                            isActive ||
                            (navItem.key === 'auctions' &&
                              location.pathname === APP_ROUTES.DIVIDENDS);
                          return cn(
                            'group relative flex h-9 items-center gap-2.5 rounded-control px-3 text-sm font-medium transition-colors duration-150 ease-fintech focus:outline-none focus-visible:ring-2 focus-visible:ring-brand',
                            effectiveActive
                              ? 'bg-[#22334F] text-white'
                              : 'text-[#C2CDDE] hover:bg-white/[0.06] hover:text-white'
                          );
                        }}
                      >
                        {({ isActive }) => {
                          const effectiveActive =
                            isActive ||
                            (navItem.key === 'auctions' &&
                              location.pathname === APP_ROUTES.DIVIDENDS);
                          return (
                            <>
                              {effectiveActive ? (
                                <span
                                  className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r bg-brand"
                                  aria-hidden="true"
                                />
                              ) : null}
                              <span className="flex w-5 shrink-0 items-center justify-center">
                                <Icon
                                  className={cn(
                                    'h-[18px] w-[18px]',
                                    effectiveActive
                                      ? 'text-white'
                                      : 'text-[#96A5BE] group-hover:text-white'
                                  )}
                                  strokeWidth={1.5}
                                  aria-hidden="true"
                                />
                              </span>
                              <span className="truncate">{navItem.label}</span>
                            </>
                          );
                        }}
                      </NavLink>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>

        <div className="shrink-0 border-t border-white/10 p-4">
          <div className="flex items-center gap-2.5 rounded-control bg-white/[0.05] px-3 py-2.5">
            <ShieldCheck className="h-4 w-4 shrink-0 text-[#8FB0F7]" strokeWidth={1.5} />
            <div className="min-w-0">
              <p className="truncate text-xs font-medium text-white">Organizer Console</p>
              <p className="truncate text-[11px] text-[#96A5BE]">Single-admin ledger</p>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-canvas text-ink-primary">
      {/* Desktop Fixed Sidebar */}
      <aside className="hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:block lg:w-[248px]">
        {renderSidebarContent(false)}
      </aside>

      {/* Mobile/Tablet Slide-Over Sidebar */}
      {mobileMenuOpen ? (
        <div className="fixed inset-0 z-50 flex lg:hidden" role="dialog" aria-modal="true">
          <div
            className="fixed inset-0 bg-[#0F172A]/60"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 h-full w-[264px] max-w-[85vw] shadow-floating">
            {renderSidebarContent(true)}
          </aside>
        </div>
      ) : null}

      {/* Main Content Wrapper */}
      <div className="flex min-h-screen flex-col lg:pl-[248px]">
        {/* White Topbar */}
        <header className="sticky top-0 z-20 flex h-16 shrink-0 items-center justify-between gap-4 border-b border-border bg-surface px-4 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="flex h-9 w-9 items-center justify-center rounded-control border border-border bg-surface text-ink-primary hover:bg-canvas focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/30 lg:hidden"
            >
              <Menu className="h-4 w-4" strokeWidth={1.5} />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-2.5">
                <span className="truncate text-base font-semibold text-ink-primary">
                  {currentNav.label}
                </span>
                <span className="hidden whitespace-nowrap text-xs text-ink-secondary lg:inline">
                  December 2026
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2.5 sm:gap-3">
            {/* Search Interface */}
            <div ref={searchRef} className="relative hidden sm:block">
              <div className="relative flex items-center">
                <Search
                  className="pointer-events-none absolute left-3 h-4 w-4 text-ink-secondary"
                  strokeWidth={1.5}
                  aria-hidden="true"
                />
                <input
                  id="global-search"
                  name="globalSearch"
                  type="search"
                  value={searchQuery}
                  onFocus={() => setSearchOpen(true)}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setSearchOpen(true);
                  }}
                  placeholder="Search members or receipts"
                  aria-label="Search members, receipts, or groups"
                  className="h-9 w-56 rounded-control border border-border bg-canvas pl-9 pr-3 text-sm text-ink-primary placeholder:text-ink-secondary transition-[border-color,background-color,width] duration-150 focus:w-72 focus:border-brand focus:bg-surface focus:outline-none focus:ring-2 focus:ring-brand/20 md:w-64 lg:w-72"
                />
              </div>

              {searchOpen && searchQuery.trim().length > 0 ? (
                <div className="absolute right-0 top-full z-40 mt-1.5 w-80 rounded-control border border-border bg-surface py-1.5 shadow-floating">
                  {searchResults.length === 0 ? (
                    <p className="px-3.5 py-3 text-xs text-ink-secondary">
                      No matching members, receipts, or groups found.
                    </p>
                  ) : (
                    <>
                      <p className="px-3.5 py-1.5 text-xs font-medium text-ink-secondary">
                        Matches ({searchResults.length})
                      </p>
                      <ul>
                        {searchResults.map((item) => (
                          <li key={`${item.type}-${item.id}`}>
                            <button
                              type="button"
                              onClick={() => handleResultPick(item)}
                              className="flex w-full flex-col gap-0.5 px-3.5 py-2 text-left transition-colors hover:bg-canvas"
                            >
                              <span className="truncate text-[13px] font-medium text-ink-primary">
                                {item.title}
                              </span>
                              <span className="truncate text-xs text-ink-secondary">
                                {item.subtitle}
                              </span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    </>
                  )}
                </div>
              ) : null}
            </div>

            {/* Notification Panel */}
            <div ref={notifRef} className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen((prev) => !prev)}
                aria-label={`Notifications (${unreadNotificationCount} unread)`}
                aria-expanded={notifOpen}
                className="relative flex h-9 w-9 items-center justify-center rounded-control border border-border bg-surface text-ink-primary transition-colors hover:bg-canvas focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/30"
              >
                <Bell className="h-4 w-4 text-ink-secondary" strokeWidth={1.5} />
                {unreadNotificationCount > 0 ? (
                  <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-brand px-1 text-[10px] font-semibold text-white tabular-nums">
                    {unreadNotificationCount}
                  </span>
                ) : null}
              </button>

              {notifOpen ? (
                <div
                  role="dialog"
                  aria-label="Notification center"
                  className="absolute right-0 top-full z-40 mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-card border border-border bg-surface shadow-floating sm:w-96"
                >
                  <div className="flex items-center justify-between border-b border-border px-4 py-3">
                    <div>
                      <h3 className="text-sm font-semibold text-ink-primary">Notifications</h3>
                      <p className="text-xs text-ink-secondary">
                        {unreadNotificationCount} unread alerts
                      </p>
                    </div>
                    {unreadNotificationCount > 0 ? (
                      <button
                        type="button"
                        onClick={markAllNotificationsRead}
                        className="inline-flex items-center gap-1 rounded-control px-2 py-1 text-xs font-medium text-brand hover:bg-brand-subtle"
                      >
                        <Check className="h-3.5 w-3.5" strokeWidth={1.75} />
                        Mark all read
                      </button>
                    ) : null}
                  </div>

                  <div className="max-h-80 divide-y divide-border overflow-y-auto">
                    {notifications.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => markNotificationRead(item.id)}
                        className={cn(
                          'flex w-full items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-canvas',
                          !item.read ? 'bg-brand-subtle/35' : ''
                        )}
                      >
                        <span
                          className={cn(
                            'mt-1.5 h-2 w-2 shrink-0 rounded-full',
                            !item.read ? 'bg-brand' : 'bg-border-strong'
                          )}
                          aria-hidden="true"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <p className="truncate text-[13px] font-medium text-ink-primary">
                              {item.title}
                            </p>
                            {item.simulated ? (
                              <StatusBadge status="queued" label="Mock queue" />
                            ) : null}
                          </div>
                          <p className="mt-0.5 text-xs leading-4 text-ink-secondary">
                            {item.description}
                          </p>
                          <p className="mt-1 text-[11px] text-ink-secondary">
                            {formatRelativeTime(item.createdAt)}
                          </p>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>

            {/* Admin Profile Dropdown */}
            <Dropdown
              align="right"
              widthClass="w-56"
              trigger={({ open }) => (
                <button
                  type="button"
                  aria-expanded={open}
                  className="flex h-9 items-center gap-2.5 rounded-control border border-border bg-surface px-2.5 text-left transition-colors hover:bg-canvas focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/30"
                >
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-[6px] bg-sidebar text-xs font-semibold text-white">
                    {admin.initials}
                  </span>
                  <span className="hidden whitespace-nowrap text-left lg:block">
                    <span className="block text-[13px] font-medium leading-4 text-ink-primary">
                      {admin.name}
                    </span>
                  </span>
                  <ChevronDown
                    className="h-3.5 w-3.5 text-ink-secondary"
                    strokeWidth={1.5}
                    aria-hidden="true"
                  />
                </button>
              )}
            >
              {({ close }) => (
                <div>
                  <div className="border-b border-border px-3 py-2">
                    <p className="text-[13px] font-semibold text-ink-primary">{admin.name}</p>
                    <p className="text-xs text-ink-secondary">{admin.role}</p>
                    <p className="mt-0.5 truncate text-[11px] text-ink-secondary">{admin.email}</p>
                  </div>
                  <div className="py-1">
                    <button
                      type="button"
                      onClick={() => {
                        close();
                        navigate(APP_ROUTES.SETTINGS);
                      }}
                      className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-[13px] font-medium text-ink-primary hover:bg-canvas"
                    >
                      <Settings className="h-4 w-4 text-ink-secondary" strokeWidth={1.5} />
                      <span>Settings</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        close();
                        addToast({
                          title: 'Single-admin session active',
                          description:
                            'Full authentication and sign-out controls become active when connected to the server.',
                          variant: 'info',
                        });
                      }}
                      className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-[13px] font-medium text-status-danger hover:bg-status-danger-bg"
                    >
                      <LogOut className="h-4 w-4 text-status-danger" strokeWidth={1.5} />
                      <span>Sign out</span>
                    </button>
                  </div>
                </div>
              )}
            </Dropdown>
          </div>
        </header>

        {/* Main Workspace */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8">
          <div className="mx-auto w-full max-w-[1440px]">{children}</div>
        </main>
      </div>
    </div>
  );
}
