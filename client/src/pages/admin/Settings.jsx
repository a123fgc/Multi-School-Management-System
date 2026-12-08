import { useCallback, useEffect, useRef, useState } from 'react';
import { Save } from 'lucide-react';
import PageIntro from '../../components/common/PageIntro.jsx';
import { useSchool } from '../../context/SchoolContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import {
  getManagementErrorMessage,
  schoolManagementService,
} from '../../services/schoolManagement.service.js';
import { getPhase10Error, phase10Service } from '../../services/phase10.service.js';

const permissionFields = [
  ['manageTeachers', 'Manage teachers', 'Create, update and deactivate teacher accounts.'],
  ['manageStudents', 'Manage students', 'Create, update and deactivate student accounts.'],
  ['manageAcademics', 'Manage academics', 'Manage sessions, classes, sections, subjects, assignments and timetable.'],
  ['manageEnrollments', 'Manage enrollments', 'View and manage student enrollment records.'],
  ['manageFees', 'Manage fees', 'Create fee structures, generate fees, record payments and view financial reports.'],
  ['manageAnnouncements', 'Manage announcements', 'Create, edit, publish and remove school announcements.'],
];

const defaults = Object.fromEntries(permissionFields.map(([key]) => [key, false]));
const defaultSchoolSettings = {
  contactEmail: '',
  contactPhone: '',
  address: '',
  website: '',
  timezone: 'Asia/Karachi',
  currency: 'PKR',
  dateFormat: 'DD/MM/YYYY',
};

export default function SettingsPage() {
  const { activeSchool } = useSchool();
  const activeSchoolId = activeSchool?.id;
  const activeSchoolIdRef = useRef(activeSchoolId);
  activeSchoolIdRef.current = activeSchoolId;
  const { notify } = useToast();
  const [permissions, setPermissions] = useState(defaults);
  const [schoolSettings, setSchoolSettings] = useState(defaultSchoolSettings);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savingSchoolSettings, setSavingSchoolSettings] = useState(false);
  const [error, setError] = useState('');
  const [settingsError, setSettingsError] = useState('');
  const requestId = useRef(0);

  const load = useCallback(async () => {
    const currentRequestId = ++requestId.current;
    if (!activeSchool?.id) {
      setPermissions(defaults);
      setSchoolSettings(defaultSchoolSettings);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const [permissionResult, settingsResult] = await Promise.all([
        schoolManagementService.getPrincipalPermissions(activeSchool.id),
        phase10Service.getSchoolSettings(activeSchool.id),
      ]);
      if (currentRequestId === requestId.current) {
        setPermissions(permissionResult);
        setSchoolSettings({ ...defaultSchoolSettings, ...settingsResult });
      }
    } catch (requestError) {
      if (currentRequestId === requestId.current) {
        setError(getManagementErrorMessage(requestError, 'School settings could not be loaded.'));
      }
    } finally {
      if (currentRequestId === requestId.current) setLoading(false);
    }
  }, [activeSchool?.id]);

  useEffect(() => {
    setPermissions(defaults);
    setSchoolSettings(defaultSchoolSettings);
    load();
  }, [load]);

  async function savePermissions(event) {
    event.preventDefault();
    if (!activeSchool?.id) return;
    const schoolId = activeSchool.id;
    setSaving(true);
    setError('');
    try {
      const result = await schoolManagementService.updatePrincipalPermissions(schoolId, permissions);
      if (activeSchoolIdRef.current === schoolId) setPermissions(result);
      notify('Principal permissions updated.');
    } catch (requestError) {
      if (activeSchoolIdRef.current === schoolId) {
        setError(getManagementErrorMessage(requestError, 'Principal permissions could not be saved.'));
      }
    } finally {
      setSaving(false);
    }
  }

  async function saveSchoolSettings(event) {
    event.preventDefault();
    if (!activeSchool?.id) return;
    const schoolId = activeSchool.id;
    setSavingSchoolSettings(true);
    setSettingsError('');
    try {
      const result = await phase10Service.updateSchoolSettings(schoolId, schoolSettings);
      if (activeSchoolIdRef.current === schoolId) {
        setSchoolSettings({ ...defaultSchoolSettings, ...result });
      }
      notify('School settings updated.');
    } catch (requestError) {
      if (activeSchoolIdRef.current === schoolId) {
        setSettingsError(getPhase10Error(requestError, 'School settings could not be saved.'));
      }
    } finally {
      setSavingSchoolSettings(false);
    }
  }

  return (
    <section className="page-section">
      <PageIntro
        eyebrow="SCHOOL SETTINGS"
        title="School settings"
        description="Manage school contact and regional preferences, and choose which actions principals may perform."
      />
      {error && <div className="inline-error" role="alert">{error}</div>}
      {!activeSchool && <div className="inline-error" role="status">Choose an active school to configure its permissions.</div>}
      <form className="panel modal-form" onSubmit={savePermissions}>
        {permissionFields.map(([key, label, description]) => (
          <label className="permission-setting" key={key}>
            <span>
              <strong>{label}</strong>
              <small>{description}</small>
            </span>
            <input
              type="checkbox"
              checked={Boolean(permissions[key])}
              disabled={loading || saving || !activeSchool}
              onChange={(event) => setPermissions((current) => ({ ...current, [key]: event.target.checked }))}
            />
          </label>
        ))}
        <div className="modal-actions">
          <button type="button" className="button button-secondary" onClick={load} disabled={loading || saving}>
            Refresh
          </button>
          <button type="submit" className="button button-primary" disabled={loading || saving || !activeSchool}>
            <Save size={16} /> {saving ? 'Saving…' : 'Save permissions'}
          </button>
        </div>
      </form>
      <form className="panel modal-form phase10-settings-form" onSubmit={saveSchoolSettings}>
        <div>
          <h3>School profile & regional settings</h3>
          <p>These details are available to school administrators only.</p>
        </div>
        {settingsError && <div className="inline-error" role="alert">{settingsError}</div>}
        <div className="form-grid">
          <label className="field">
            Contact email
            <input type="email" maxLength={254} value={schoolSettings.contactEmail ?? ''} onChange={(event) => setSchoolSettings((current) => ({ ...current, contactEmail: event.target.value }))} />
          </label>
          <label className="field">
            Contact phone
            <input maxLength={32} value={schoolSettings.contactPhone ?? ''} onChange={(event) => setSchoolSettings((current) => ({ ...current, contactPhone: event.target.value }))} />
          </label>
          <label className="field">
            Website
            <input type="url" maxLength={2048} value={schoolSettings.website ?? ''} onChange={(event) => setSchoolSettings((current) => ({ ...current, website: event.target.value }))} placeholder="https://example.edu" />
          </label>
          <label className="field">
            Time zone
            <input required maxLength={64} value={schoolSettings.timezone} onChange={(event) => setSchoolSettings((current) => ({ ...current, timezone: event.target.value }))} />
          </label>
          <label className="field">
            Currency
            <input required minLength={3} maxLength={3} pattern="[A-Z]{3}" value={schoolSettings.currency} onChange={(event) => setSchoolSettings((current) => ({ ...current, currency: event.target.value.toUpperCase() }))} />
          </label>
          <label className="field">
            Date format
            <select value={schoolSettings.dateFormat} onChange={(event) => setSchoolSettings((current) => ({ ...current, dateFormat: event.target.value }))}>
              <option value="DD/MM/YYYY">DD/MM/YYYY</option>
              <option value="YYYY-MM-DD">YYYY-MM-DD</option>
              <option value="MM/DD/YYYY">MM/DD/YYYY</option>
            </select>
          </label>
        </div>
        <label className="field">
          Address
          <textarea maxLength={500} rows={3} value={schoolSettings.address ?? ''} onChange={(event) => setSchoolSettings((current) => ({ ...current, address: event.target.value }))} />
        </label>
        <div className="modal-actions">
          <button type="submit" className="button button-primary" disabled={loading || savingSchoolSettings || !activeSchool}>
            <Save size={16} /> {savingSchoolSettings ? 'Saving…' : 'Save school settings'}
          </button>
        </div>
      </form>
    </section>
  );
}
