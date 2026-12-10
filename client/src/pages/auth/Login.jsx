import { useState } from 'react';
import { GraduationCap, LockKeyhole } from 'lucide-react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.jsx';

export default function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const passwordReset = Boolean(location.state?.passwordReset);

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      const user = await login({ email, password });
      const destinations = {
        super_admin: '/super-admin',
        admin: '/admin/schools',
        principal: '/principal/dashboard',
        teacher: '/teacher/dashboard',
        student: '/student/dashboard',
      };
      navigate(location.state?.from?.pathname ?? destinations[user.role] ?? '/unauthorized', { replace: true });
    } catch (requestError) {
      setError(requestError.response?.data?.message ?? 'Unable to sign in. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="login-shell">
      <section className="login-card">
        <a className="login-brand" href="/" aria-label="SchoolSuite">
          <span className="brand-mark"><GraduationCap size={21} /></span>
          <span>School<span>Suite</span></span>
        </a>
        <div className="login-heading">
          <span className="login-icon"><LockKeyhole size={19} /></span>
          <p className="eyebrow-label">PLATFORM ACCESS</p>
          <h1>Welcome back</h1>
          <p>Use your email and password. We’ll find your account and open the right workspace.</p>
        </div>
        <form className="form-stack" onSubmit={handleSubmit}>
          <label className="field">
            <span>Email address</span>
            <input
              type="email"
              autoComplete="username"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
              maxLength={254}
            />
          </label>
          <label className="field">
            <span>Password</span>
            <input
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
              maxLength={1024}
            />
          </label>
          {passwordReset && <p className="auth-success" role="status">Your password has been reset. Sign in with your new password.</p>}
          <p className="login-footnote">Need a password reset? Contact your school Admin or platform Super Admin.</p>
          {error && <p className="form-error" role="alert">{error}</p>}
          <button type="submit" className="button button-primary button-full" disabled={busy}>
            {busy ? 'Signing in…' : 'Sign in'}
          </button>
        </form>
        <p className="login-footnote">Protected access · Your role and school are verified securely.</p>
      </section>
    </main>
  );
}