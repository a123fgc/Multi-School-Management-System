import { useCallback, useEffect, useState } from 'react';
import { Plus, Search, ShieldCheck, ShieldOff, Trash2 } from 'lucide-react';
import ConfirmDialog from '../../components/common/ConfirmDialog.jsx';
import DataTable from '../../components/common/DataTable.jsx';
import Modal from '../../components/common/Modal.jsx';
import PageIntro from '../../components/common/PageIntro.jsx';
import Pagination from '../../components/common/Pagination.jsx';
import StatusBadge from '../../components/common/StatusBadge.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { formatDate, formatNumber } from '../../utils/format.js';
import { getApiErrorMessage, superAdminService } from '../../services/superAdmin.service.js';

const pageSize = 20;
const emptySchoolForm = {
  name: '',
  email: '',
  phone: '',
  address: '',
  adminId: '',
  principalEnabled: false,
  principalFullName: '',
  principalEmail: '',
  principalPassword: '',
  principalPhone: '',
};

export default function SchoolsPage() {
  const { notify } = useToast();
  const [data, setData] = useState({ items: [], total: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('all');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState(null);
  const [busyId, setBusyId] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [admins, setAdmins] = useState([]);
  const [adminsError, setAdminsError] = useState('');
  const [schoolForm, setSchoolForm] = useState(emptySchoolForm);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setData(await superAdminService.listSchools({ page, pageSize, q: query || undefined, status }));
    } catch (requestError) {
      setError(getApiErrorMessage(requestError, 'Schools could not be loaded.'));
    } finally {
      setLoading(false);
    }
  }, [page, query, status]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!createOpen) {
      return undefined;
    }
    let active = true;
    superAdminService.listAdmins({ page: 1, pageSize: 100, status: 'active' })
      .then((result) => {
        if (active) {
          setAdmins(result.items);
          setSchoolForm((formValue) => ({
            ...formValue,
            adminId: formValue.adminId || result.items[0]?.id || '',
          }));
          setAdminsError('');
        }
      })
      .catch((requestError) => {
        if (active) {
          setAdminsError(getApiErrorMessage(requestError, 'Active admins could not be loaded.'));
        }
      });
    return () => {
      active = false;
    };
  }, [createOpen]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setPage(1);
      setQuery(search.trim());
    }, 300);
    return () => clearTimeout(timer);
  }, [search]);

  async function reloadAfterMutation(removesCurrentItem = false) {
    if (removesCurrentItem && data.items.length === 1 && page > 1) {
      setPage((currentPage) => currentPage - 1);
      return;
    }
    await load();
  }

  async function handleStatus(school) {
    setBusyId(school.id);
    try {
      await superAdminService.setSchoolActive(school.id, !school.isActive);
      notify(`School ${school.isActive ? 'deactivated' : 'activated'}.`);
      await reloadAfterMutation(status !== 'all');
    } catch (requestError) {
      notify(getApiErrorMessage(requestError, 'School status could not be changed.'), 'error');
    } finally {
      setBusyId('');
    }
  }

  async function handleDelete() {
    if (!selected) {
      return;
    }
    setBusyId(selected.id);
    try {
      await superAdminService.deleteSchool(selected.id, selected.schoolCode);
      notify('School and its tenant database were deleted.');
      setSelected(null);
      await reloadAfterMutation(true);
    } catch (requestError) {
      notify(getApiErrorMessage(requestError, 'School deletion failed. The school may have been deactivated for safety.'), 'error');
    } finally {
      setBusyId('');
    }
  }

  function openCreate() {
    setSchoolForm(emptySchoolForm);
    setAdmins([]);
    setAdminsError('');
    setFormError('');
    setCreateOpen(true);
  }

  async function handleCreate(event) {
    event.preventDefault();
    setSaving(true);
    setFormError('');
    const input = {
      name: schoolForm.name.trim(),
      adminId: schoolForm.adminId,
    };
    for (const field of ['email', 'phone', 'address']) {
      const value = schoolForm[field].trim();
      if (value) {
        input[field] = value;
      }
    }
    if (schoolForm.principalEnabled) {
      input.principal = {
        fullName: schoolForm.principalFullName.trim(),
        email: schoolForm.principalEmail.trim(),
        password: schoolForm.principalPassword,
      };
      if (schoolForm.principalPhone.trim()) {
        input.principal.phone = schoolForm.principalPhone.trim();
      }
    }
    try {
      const school = await superAdminService.createSchool(input);
      notify(`School created. School code: ${school.schoolCode}`);
      setCreateOpen(false);
      setSchoolForm(emptySchoolForm);
      setPage(1);
      await load();
    } catch (requestError) {
      setFormError(getApiErrorMessage(requestError, 'School creation failed.'));
    } finally {
      setSaving(false);
    }
  }

  function updateSchoolForm(field, value) {
    setSchoolForm((current) => ({ ...current, [field]: value }));
  }

  const columns = [
    { key: 'name', label: 'School', render: (school) => <div className="table-person"><strong>{school.name}</strong><span>{school.schoolCode}</span></div> },
    { key: 'email', label: 'Contact', render: (school) => <div className="table-person"><span>{school.email || '—'}</span><span>{school.phone || 'No phone'}</span></div> },
    { key: 'adminCount', label: 'Assigned admins', render: (school) => formatNumber(school.adminCount) },
    { key: 'isActive', label: 'Status', render: (school) => <StatusBadge active={school.isActive} /> },
    { key: 'createdAt', label: 'Registered', render: (school) => formatDate(school.createdAt) },
    {
      key: 'actions',
      label: 'Actions',
      render: (school) => (
        <div className="table-actions">
          <button type="button" className="button button-quiet" onClick={() => handleStatus(school)} disabled={busyId === school.id}>
            {school.isActive ? <ShieldOff size={15} /> : <ShieldCheck size={15} />}
            {school.isActive ? 'Deactivate' : 'Activate'}
          </button>
          <button type="button" className="button button-quiet button-text-danger" onClick={() => setSelected(school)}>
            <Trash2 size={15} /> Delete
          </button>
        </div>
      ),
    },
  ];

  return (
    <section className="page-section">
      <PageIntro
        eyebrow="SCHOOL DIRECTORY"
        title="Schools"
        description="Review school status, platform assignments, and registration details."
        action={<button className="button button-primary" onClick={openCreate}><Plus size={17} /> Create school</button>}
      />
      {error && <div className="inline-error" role="alert"><span>{error}</span><button className="button button-secondary" onClick={load}>Retry</button></div>}

      <div className="panel list-panel">
        <div className="list-toolbar">
          <label className="search-field">
            <Search size={17} />
            <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search schools or codes" aria-label="Search schools" />
          </label>
          <label className="filter-field">
            <span>Status</span>
            <select value={status} onChange={(event) => { setStatus(event.target.value); setPage(1); }}>
              <option value="all">All schools</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </select>
          </label>
        </div>
        <DataTable columns={columns} rows={data.items} loading={loading} emptyTitle="No schools found" emptyDescription="Registered schools will appear here." />
        <Pagination page={page} pageSize={pageSize} total={data.total} onPageChange={setPage} />
      </div>

      <Modal
        open={createOpen}
        title="Create school"
        description="A unique school code and isolated PostgreSQL database will be provisioned automatically."
        onClose={() => !saving && setCreateOpen(false)}
        size="large"
      >
        <form className="modal-form" onSubmit={handleCreate}>
          <label className="field">
            <span>School name</span>
            <input required minLength={2} maxLength={160} value={schoolForm.name} onChange={(event) => updateSchoolForm('name', event.target.value)} />
          </label>
          <div className="form-grid">
            <label className="field">
              <span>Contact email <small>Optional</small></span>
              <input type="email" maxLength={254} value={schoolForm.email} onChange={(event) => updateSchoolForm('email', event.target.value)} />
            </label>
            <label className="field">
              <span>Phone <small>Optional</small></span>
              <input maxLength={32} value={schoolForm.phone} onChange={(event) => updateSchoolForm('phone', event.target.value)} />
            </label>
          </div>
          <label className="field">
            <span>Address <small>Optional</small></span>
            <textarea rows="2" maxLength={500} value={schoolForm.address} onChange={(event) => updateSchoolForm('address', event.target.value)} />
          </label>
          <label className="field">
            <span>Assign platform admin</span>
            <select required value={schoolForm.adminId} onChange={(event) => updateSchoolForm('adminId', event.target.value)} disabled={admins.length === 0}>
              {admins.length === 0 && <option value="">No active admins available</option>}
              {admins.map((admin) => <option key={admin.id} value={admin.id}>{admin.fullName} ({admin.email})</option>)}
            </select>
          </label>
          {adminsError && <p className="form-error" role="alert">{adminsError}</p>}
          <label className="checkbox-field">
            <input
              type="checkbox"
              checked={schoolForm.principalEnabled}
              onChange={(event) => updateSchoolForm('principalEnabled', event.target.checked)}
            />
            <span>Create the first principal account</span>
          </label>
          {schoolForm.principalEnabled && (
            <>
              <div className="form-grid">
                <label className="field">
                  <span>Principal full name</span>
                  <input required minLength={2} maxLength={120} value={schoolForm.principalFullName} onChange={(event) => updateSchoolForm('principalFullName', event.target.value)} />
                </label>
                <label className="field">
                  <span>Principal email</span>
                  <input required type="email" maxLength={254} value={schoolForm.principalEmail} onChange={(event) => updateSchoolForm('principalEmail', event.target.value)} />
                </label>
              </div>
              <div className="form-grid">
                <label className="field">
                  <span>Temporary password</span>
                  <input required type="password" minLength={12} maxLength={72} value={schoolForm.principalPassword} onChange={(event) => updateSchoolForm('principalPassword', event.target.value)} />
                </label>
                <label className="field">
                  <span>Phone <small>Optional</small></span>
                  <input maxLength={32} value={schoolForm.principalPhone} onChange={(event) => updateSchoolForm('principalPhone', event.target.value)} />
                </label>
              </div>
            </>
          )}
          {formError && <p className="form-error" role="alert">{formError}</p>}
          <div className="modal-actions">
            <button type="button" className="button button-secondary" onClick={() => setCreateOpen(false)} disabled={saving}>Cancel</button>
            <button type="submit" className="button button-primary" disabled={saving || admins.length === 0}>
              {saving ? 'Provisioning…' : 'Create school'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(selected)}
        title="Permanently delete this school?"
        description="This removes the school record, admin assignments, and the tenant PostgreSQL database. The school will first be deactivated. This action cannot be undone."
        confirmationValue={selected?.schoolCode}
        confirmationLabel={`Type ${selected?.schoolCode} to confirm database deletion`}
        confirmLabel="Delete school and database"
        onCancel={() => !busyId && setSelected(null)}
        onConfirm={handleDelete}
        busy={Boolean(busyId)}
      />
    </section>
  );
}