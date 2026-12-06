import { ShieldAlert } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { useNavigate } from 'react-router-dom';

export default function UnauthorizedPage() {
  const { logout, user } = useAuth();
  const navigate = useNavigate();
  async function handleLogout() {
    try {
      await logout();
    } finally {
      navigate('/login', { replace: true });
    }
  }
  return (
    <main className="login-shell">
      <section className="login-card unauthorized-card">
        <span className="login-icon"><ShieldAlert size={20} /></span>
        <p className="eyebrow-label">ACCESS RESTRICTED</p>
        <h1>This workspace is not available</h1>
        <p>Your current account does not have Super Admin permissions.</p>
        {user
          ? <button className="button button-secondary button-full" onClick={handleLogout}>Sign out</button>
          : <Link className="button button-primary button-full" to="/login">Return to sign in</Link>}
      </section>
    </main>
  );
}
