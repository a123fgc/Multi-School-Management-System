import { useState } from 'react';
import { GraduationCap, LockKeyhole } from 'lucide-react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { authService } from '../../services/auth.service.js';

export default function ResetPasswordPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const [token, setToken] = useState(searchParams.get('token') ?? '');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');
    if (newPassword !== confirmPassword) {
      setError('The passwords do not match.');
      return;
    }
    if (new TextEncoder().encode(newPassword).length > 72) {
      setError('The new password must not exceed 72 UTF-8 bytes.');
      return;
    }
    setBusy(true);
    try {
      await authService.resetPassword({ token, newPassword });
      navigate('/login', { replace: true, state: { passwordReset: true } });
    } catch (requestError) {
      setError(requestError.response?.data?.message ?? 'The password could not be reset. The link may have expired.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="login-shell">
      <section className="login-card">
        <Link className="login-brand" to="/login" aria-label="SchoolSuite sign in">
          <span className="brand-mark"><GraduationCap size={21} /></span>
          <span>School<span>Suite</span></span>
        </Link>
        <div className="login-heading">
          <span className="login-icon"><LockKeyhole size={19} /></span>
          <p className="eyebrow-label">ACCOUNT RECOVERY</p>
          <h1>Choose a new password</h1>
          <p>Reset links are single-use and expire after a short time.</p>
        </div>
        <form className="form-stack" onSubmit={handleSubmit}>
          <label className="field">
            <span>Reset token</span>
            <input
              type="text"
              autoComplete="off"
              value={token}
              onChange={(event) => setToken(event.target.value)}
              required
              minLength={64}
              maxLength={64}
              pattern="[a-fA-F0-9]{64}"
              title="Enter the 64-character token from your reset link."
            />
          </label>
          <label className="field">
            <span>New password</span>
            <input
              type="password"
              autoComplete="new-password"
              value={newPassword}
              onChange={(event) => setNewPassword(event.target.value)}
              required
              minLength={12}
              maxLength={72}
            />
            <small>Use at least 12 characters. Passwords are limited to 72 UTF-8 bytes.</small>
          </label>
          <label className="field">
            <span>Confirm new password</span>
            <input
              type="password"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
              required
              minLength={12}
              maxLength={72}
            />
          </label>
          {error && <p className="form-error" role="alert">{error}</p>}
          <button type="submit" className="button button-primary button-full" disabled={busy}>
            {busy ? 'Updating password…' : 'Reset password'}
          </button>
        </form>
        <p className="login-footnote"><Link to="/login">Back to sign in</Link></p>
      </section>
    </main>
  );
}