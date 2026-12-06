import { useCallback, useEffect, useState } from 'react';
import { Save, ShieldCheck } from 'lucide-react';
import Loader from '../../components/common/Loader.jsx';
import PageIntro from '../../components/common/PageIntro.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { formatDate, formatNumber } from '../../utils/format.js';
import { getApiErrorMessage, superAdminService } from '../../services/superAdmin.service.js';

export default function SettingsPage() {
  const { notify } = useToast();
  const [settings, setSettings] = useState(null);
  const [maxSchools, setMaxSchools] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const current = await superAdminService.getSettings();
      setSettings(current);
      setMaxSchools(String(current.maxSchools));
    } catch (requestError) {
      setError(getApiErrorMessage(requestError, 'Platform settings could not be loaded.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function handleSubmit(event) {
    event.preventDefault();
    const value = Number(maxSchools);
    if (!Number.isInteger(value) || value < Number(settings.schoolCount)) {
      setError(`The limit must be a whole number at least as large as the current ${settings.schoolCount} schools.`);
      return;
    }
    setSaving(true);
    setError('');
    try {
      const updated = await superAdminService.updateSettings(value);
      setSettings((current) => ({ ...current, ...updated }));
      setMaxSchools(String(updated.maxSchools));
      notify('Maximum school limit updated.');
    } catch (requestError) {
      setError(getApiErrorMessage(requestError, 'Platform settings could not be saved.'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="page-section">
      <PageIntro
        eyebrow="PLATFORM CONFIGURATION"
        title="Platform settings"
        description="Manage system-wide limits and review the current platform capacity."
      />
      {error && <div className="inline-error" role="alert"><span>{error}</span>{!settings && <button className="button button-secondary" onClick={load}>Retry</button>}</div>}
      {loading && !settings
        ? <div className="panel settings-panel"><Loader label="Loading platform settings…" /></div>
        : settings && (
          <div className="settings-grid">
            <article className="panel settings-panel">
              <div className="settings-heading">
                <span className="stat-icon stat-icon-blue"><ShieldCheck size={19} /></span>
                <div><h2>School capacity</h2><p>Set the maximum number of school accounts on this platform.</p></div>
              </div>
              <div className="settings-capacity">
                <div><strong>{formatNumber(settings.schoolCount)}</strong><span>registered</span></div>
                <div><strong>{formatNumber(settings.maxSchools)}</strong><span>maximum</span></div>
              </div>
              <progress
                className="capacity-progress"
                max={Math.max(1, settings.maxSchools)}
                value={settings.schoolCount}
                aria-label="Current platform school capacity"
              />
              <form className="settings-form" onSubmit={handleSubmit}>
                <label className="field">
                  <span>Maximum schools</span>
                  <input
                    type="number"
                    min={Math.max(1, settings.schoolCount)}
                    max={1000000}
                    step={1}
                    value={maxSchools}
                    onChange={(event) => setMaxSchools(event.target.value)}
                    required
                  />
                  <small>Existing inactive schools count toward this limit. New registrations will be blocked when the limit is reached.</small>
                </label>
                <button type="submit" className="button button-primary" disabled={saving || Number(maxSchools) === settings.maxSchools}>
                  <Save size={16} /> {saving ? 'Saving…' : 'Save limit'}
                </button>
              </form>
              <p className="settings-footnote">Last updated {formatDate(settings.updatedAt)}{settings.updatedBy ? ` by ${settings.updatedBy}` : ''}.</p>
            </article>
            <aside className="panel settings-note">
              <h2>Enforcement</h2>
              <p>The platform database checks this limit transactionally for every new school record, including future provisioning flows.</p>
              <p>To lower the limit, first ensure it remains at or above the current registered school count.</p>
            </aside>
          </div>
        )}
    </section>
  );
}