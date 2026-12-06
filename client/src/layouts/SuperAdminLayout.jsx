import { useState } from 'react';
import {
  Activity,
  Building2,
  ChevronLeft,
  GraduationCap,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings,
  Shield,
  Users,
  X,
} from 'lucide-react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';

const navigation = [
  { label: 'Overview', path: '/super-admin', icon: LayoutDashboard, end: true },
  { label: 'Admins', path: '/super-admin/admins', icon: Users },
  { label: 'Schools', path: '/super-admin/schools', icon: Building2 },
  { label: 'Assignments', path: '/super-admin/assignments', icon: Shield },
  { label: 'Audit logs', path: '/super-admin/audit-logs', icon: Activity },
  { label: 'Platform settings', path: '/super-admin/settings', icon: Settings },
];

const titleByPath = {
  '/super-admin': 'Platform overview',
  '/super-admin/admins': 'Admin management',
  '/super-admin/schools': 'School directory',
  '/super-admin/assignments': 'Admin assignments',
  '/super-admin/audit-logs': 'Platform audit logs',
  '/super-admin/settings': 'Platform settings',
};

function initials(name = '') {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join('').toUpperCase();
}

export default function SuperAdminLayout() {
  const { user, logout } = useAuth();
  const { notify } = useToast();
  const location = useLocation();
  const navigate = useNavigate();
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  async function handleLogout() {
    try {
      await logout();
    } catch (error) {
      notify(error.response?.data?.message ?? 'Signed out locally; server logout could not be confirmed.', 'error');
    }
    navigate('/login', { replace: true });
  }

  return (
    <div className={`app-shell${sidebarCollapsed ? ' sidebar-is-collapsed' : ''}`}>
      {mobileOpen && <button className="mobile-scrim" onClick={() => setMobileOpen(false)} aria-label="Close navigation" />}
      <aside className={`sidebar${mobileOpen ? ' sidebar-open' : ''}`}>
        <div className="sidebar-brand">
          <span className="brand-mark"><GraduationCap size={21} /></span>
          <span className="sidebar-brand-copy">School<span>Suite</span></span>
          <button className="icon-button sidebar-mobile-close" onClick={() => setMobileOpen(false)} aria-label="Close navigation">
            <X size={18} />
          </button>
        </div>
        <div className="sidebar-section-label">PLATFORM</div>
        <nav className="sidebar-nav" aria-label="Super Admin navigation">
          {navigation.map(({ label, path, icon: Icon, end }) => (
            <NavLink
              key={path}
              to={path}
              end={end}
              onClick={() => setMobileOpen(false)}
              className={({ isActive }) => `sidebar-link${isActive ? ' sidebar-link-active' : ''}`}
            >
              <Icon size={18} strokeWidth={1.8} />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="sidebar-user">
            <span className="avatar">{initials(user?.fullName)}</span>
            <span className="sidebar-user-copy">
              <strong>{user?.fullName ?? 'Super Admin'}</strong>
              <small>Super Admin</small>
            </span>
          </div>
          <button className="sidebar-logout" onClick={handleLogout}>
            <LogOut size={17} /> <span>Sign out</span>
          </button>
          <button
            className="sidebar-collapse"
            onClick={() => setSidebarCollapsed((current) => !current)}
            aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            <ChevronLeft size={17} />
          </button>
        </div>
      </aside>

      <div className="main-shell">
        <header className="topbar">
          <div className="topbar-heading">
            <button className="icon-button mobile-menu-button" onClick={() => setMobileOpen(true)} aria-label="Open navigation">
              <Menu size={20} />
            </button>
            <div>
              <p className="breadcrumb">Platform <span>/</span> {titleByPath[location.pathname] ?? 'Workspace'}</p>
              <h1>{titleByPath[location.pathname] ?? 'Workspace'}</h1>
            </div>
          </div>
          <div className="topbar-user">
            <span className="topbar-user-name">{user?.fullName}</span>
            <span className="avatar avatar-light">{initials(user?.fullName)}</span>
          </div>
        </header>
        <main className="main-content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}