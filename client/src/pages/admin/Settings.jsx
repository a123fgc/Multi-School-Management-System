import { useCallback, useEffect, useRef, useState } from 'react';
import { Save } from 'lucide-react';
import PageIntro from '../../components/common/PageIntro.jsx';
import { useSchool } from '../../context/SchoolContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import {
  getManagementErrorMessage,
  schoolManagementService,
} from '../../services/schoolManagement.service.js';

const permissionFields = [
  ['manageTeachers', 'Manage teachers', 'Create, update and deactivate teacher accounts.'],
  ['manageStudents', 'Manage students', 'Create, update and deactivate student accounts.'],
  ['manageAcademics', 'Manage academics', 'Manage sessions, classes, sections, subjects, assignments and timetable.'],
  ['manageEnrollments', 'Manage enrollments', 'View and manage student enrollment records.'],
];

const defaults = Object.fromEntries(permissionFields.map(([key]) => [key, false]));

export default function SettingsPage() {
  const { activeSchool } = useSchool();
  const activeSchoolId = activeSchool?.id;
  const activeSchoolIdRef = useRef(activeSchoolId);
  activeSchoolIdRef.current = activeSchoolId;
  const { notify } = useToast();
  const [permissions, setPermissions] = useState(defaults);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const requestId = useRef(0);

  const load = useCallback(async () => {
    const currentRequestId = ++requestId.current;
    if (!activeSchool?.id) {
      setPermissions(defaults);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const result = await schoolManagementService.getPrincipalPermissions(activeSchool.id);
      if (currentRequestId === requestId.current) setPermissions(result);
    } catch (requestError) {
      if (currentRequestId === requestId.current) {
        setError(getManagementErrorMessage(requestError, 'Principal permissions could not be loaded.'));
      }
    } finally {
      if (currentRequestId === requestId.current) setLoading(false);
    }
  }, [activeSchool?.id]);

  useEffect(() => {
    setPermissions(defaults);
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

  return (
    <section className="page-section">
      <PageIntro
        eyebrow="SCHOOL SETTINGS"
        title="Principal permissions"
        description="Choose which school-management actions principals may perform. All permissions are denied by default."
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
    </section>
  );
}
