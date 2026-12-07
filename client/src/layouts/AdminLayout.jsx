import { useState } from 'react';
import { Building2, ChevronLeft, GraduationCap, LogOut, Menu, X } from 'lucide-react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { useSchool } from '../context/SchoolContext.jsx';
import { useToast } from '../context/ToastContext.jsx';

function initials(name = '') {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join('').toUpperCase();
}

export default function AdminLayout() {
  const { user, logout } = useAuth();
  const { schools, activeSchool, loading, error, switchSchool } = useSchool();
  const { notify } = useToast();
  const navigate = useNavigate();
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  async function handleSchoolChange(event) {
    try {
      await switchSchool(event.target.value);
    } catch (requestError) {
      notify(requestError.response?.data?.message ?? 'School could not be opened.', 'error');
    }
  }

  async function handleLogout() {
    try {
      await logout();
    } catch (requestError) {
      notify(requestError.response?.data?.message ?? 'Signed out locally; server logout could not be confirmed.', 'error');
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
        <div className="sidebar-section-label">SCHOOL</div>
        <nav className="sidebar-nav" aria-label="Admin navigation">
          <NavLink
            to="/admin/schools"
            onClick={() => setMobileOpen(false)}
            className={({ isActive }) => `sidebar-link${isActive ? ' sidebar-link-active' : ''}`}
          >
            <Building2 size={18} strokeWidth={1.8} />
            <span>My schools</span>
          </NavLink>
        </nav>
        <div className="sidebar-bottom">
          <div className="sidebar-user">
            <span className="avatar">{initials(user?.fullName)}</span>
            <span className="sidebar-user-copy">
              <strong>{user?.fullName ?? 'Administrator'}</strong>
              <small>Platform admin</small>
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
              <p className="breadcrumb">Workspace <span>/</span> My schools</p>
              <h1>{activeSchool?.name ?? 'My schools'}</h1>
            </div>
          </div>
          <div className="topbar-user">
            {schools.length > 0 && (
              <label className="filter-field">
                <span>Active school</span>
                <select
                  aria-label="Switch active school"
                  value={activeSchool?.id ?? ''}
                  onChange={handleSchoolChange}
                  disabled={loading}
                >
                  <option value="" disabled>Select a school</option>
                  {schools.map((school) => (
                    <option key={school.id} value={school.id}>{school.name}</option>
                  ))}
                </select>
              </label>
            )}
            <span className="topbar-user-name">{user?.fullName}</span>
            <span className="avatar avatar-light">{initials(user?.fullName)}</span>
          </div>
        </header>
        <main className="main-content">
          {error && <div className="inline-error" role="alert">{error}</div>}
          <Outlet />
        </main>
      </div>
    </div>
  );
}