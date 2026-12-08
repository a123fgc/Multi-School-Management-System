import { useState } from 'react';
import { GraduationCap, LockKeyhole } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.jsx';

export default function LoginPage() {
  const { login, loginSchool } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [scope, setScope] = useState('platform');
  const [schoolCode, setSchoolCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      const user = scope === 'platform'
        ? await login({ email, password })
        : await loginSchool({ schoolCode, email, password });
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
          <p>Sign in with your platform or school account.</p>
        </div>
        <div className="login-scope-switch" role="group" aria-label="Account type">
          <button
            type="button"
            className={scope === 'platform' ? 'button button-primary' : 'button button-secondary'}
            onClick={() => setScope('platform')}
          >
            Platform admin
          </button>
          <button
            type="button"
            className={scope === 'school' ? 'button button-primary' : 'button button-secondary'}
            onClick={() => setScope('school')}
          >
            School account
          </button>
        </div>
        <form className="form-stack" onSubmit={handleSubmit}>
          {scope === 'school' && (
            <label className="field">
              <span>School code</span>
              <input
                type="text"
                autoComplete="organization"
                value={schoolCode}
                onChange={(event) => setSchoolCode(event.target.value)}
                required
                maxLength={52}
              />
            </label>
          )}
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
            {busy ? 'Signing in…' : `Sign in to ${scope === 'platform' ? 'platform' : 'school'}`}
          </button>
        </form>
        <p className="login-footnote">Protected access · Platform database</p>
      </section>
    </main>
  );
}