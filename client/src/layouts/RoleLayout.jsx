import { useState } from 'react';
import {
  BookOpen,
  CalendarDays,
  CircleDollarSign,
  ClipboardCheck,
  ClipboardList,
  GraduationCap,
  LogOut,
  Menu,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import NotificationBell from '../components/common/NotificationBell.jsx';

const linksByRole = {
  principal: [
    ['/principal/dashboard', 'Academic overview', ClipboardList],
    ['/principal/attendance', 'Student attendance', ClipboardCheck],
    ['/principal/teacher-attendance', 'Teacher attendance', Users],
    ['/principal/homework', 'Homework', BookOpen],
    ['/principal/exams', 'Examinations', CalendarDays],
    ['/principal/results', 'Student results', Trophy],
    ['/principal/fees', 'Fees & payments', CircleDollarSign],
    ['/principal/announcements', 'Announcements', BookOpen],
    ['/principal/reports', 'Reports & analytics', ClipboardList],
  ],
  teacher: [
    ['/teacher/dashboard', 'My dashboard', ClipboardList],
    ['/teacher/attendance', 'Student attendance', ClipboardCheck],
    ['/teacher/teacher-attendance', 'My attendance', Users],
    ['/teacher/homework', 'Homework', BookOpen],
    ['/teacher/exams', 'Examinations', CalendarDays],
    ['/teacher/marks', 'Marks entry', Trophy],
    ['/teacher/announcements', 'Announcements', BookOpen],
  ],
  student: [
    ['/student/dashboard', 'My dashboard', ClipboardList],
    ['/student/attendance', 'My attendance', ClipboardCheck],
    ['/student/homework', 'Homework', BookOpen],
    ['/student/exams', 'Examinations', CalendarDays],
    ['/student/results', 'My results', Trophy],
    ['/student/announcements', 'Announcements', BookOpen],
  ],
};

function initials(name = '') {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join('').toUpperCase();
}

export default function RoleLayout({ role }) {
  const { user, logout } = useAuth();
  const { notify } = useToast();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);
  const roleLinks = linksByRole[role] ?? [];
  const activeLabel = roleLinks.find(([path]) => window.location.pathname === path)?.[1] ?? 'School workspace';

  async function handleLogout() {
    try {
      await logout();
    } catch (error) {
      notify(error.response?.data?.message ?? 'Signed out locally; server logout could not be confirmed.', 'error');
    }
    navigate('/login', { replace: true });
  }

  return (
    <div className="app-shell">
      {mobileOpen && <button className="mobile-scrim" onClick={() => setMobileOpen(false)} aria-label="Close navigation" />}
      <aside className={`sidebar${mobileOpen ? ' sidebar-open' : ''}`}>
        <div className="sidebar-brand">
          <span className="brand-mark"><GraduationCap size={21} /></span>
          <span className="sidebar-brand-copy">School<span>Suite</span></span>
          <button className="icon-button sidebar-mobile-close" onClick={() => setMobileOpen(false)} aria-label="Close navigation">
            <X size={18} />
          </button>
        </div>
        <div className="sidebar-section-label">{role.toUpperCase()} WORKSPACE</div>
        <nav className="sidebar-nav" aria-label={`${role} navigation`}>
          {roleLinks.map(([to, label, Icon]) => (
            <NavLink
              key={to}
              to={to}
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
              <strong>{user?.fullName ?? role}</strong>
              <small>{user?.school?.code ?? role}</small>
            </span>
          </div>
          <button className="sidebar-logout" onClick={handleLogout}>
            <LogOut size={17} /> <span>Sign out</span>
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
              <p className="breadcrumb">{user?.school?.code ?? 'School'} <span>/</span> {role}</p>
              <h1>{activeLabel}</h1>
            </div>
          </div>
          <div className="topbar-user">
            <NotificationBell />
            <span className="topbar-user-name">{user?.fullName}</span>
            <span className="avatar avatar-light">{initials(user?.fullName)}</span>
          </div>
        </header>
        <main className="main-content"><Outlet /></main>
      </div>
    </div>
  );
}
