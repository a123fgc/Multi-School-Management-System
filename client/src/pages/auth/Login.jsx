import { useState } from 'react';
import { GraduationCap, LockKeyhole } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.jsx';

export default function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      const user = await login({ email, password });
      if (user.role === 'admin') {
        navigate('/admin/schools', { replace: true });
        return;
      }
      if (user.role !== 'super_admin') {
        navigate('/unauthorized', { replace: true });
        return;
      }
      navigate(location.state?.from?.pathname ?? '/super-admin', { replace: true });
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
          <p>Sign in with your Super Admin or assigned platform admin account.</p>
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
          {error && <p className="form-error" role="alert">{error}</p>}
          <button type="submit" className="button button-primary button-full" disabled={busy}>
            {busy ? 'Signing in…' : 'Sign in to platform'}
          </button>
        </form>
        <p className="login-footnote">Protected access · Platform database</p>
      </section>
    </main>
  );
}