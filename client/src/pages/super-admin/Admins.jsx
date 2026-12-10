import { useCallback, useEffect, useState } from 'react';
import { Edit3, Eye, KeyRound, Plus, Search, ShieldCheck, ShieldOff, Trash2 } from 'lucide-react';
import ConfirmDialog from '../../components/common/ConfirmDialog.jsx';
import DataTable from '../../components/common/DataTable.jsx';
import Modal from '../../components/common/Modal.jsx';
import PageIntro from '../../components/common/PageIntro.jsx';
import Pagination from '../../components/common/Pagination.jsx';
import StatusBadge from '../../components/common/StatusBadge.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { formatDate, formatDateTime, formatNumber } from '../../utils/format.js';
import { getApiErrorMessage, superAdminService } from '../../services/superAdmin.service.js';
import { authService } from '../../services/auth.service.js';

const pageSize = 20;
const emptyForm = { fullName: '', email: '', password: '' };

export default function AdminsPage() {
  const { notify } = useToast();
  const [data, setData] = useState({ items: [], total: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('all');
  const [page, setPage] = useState(1);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(null);
  const [viewing, setViewing] = useState(null);
  const [busyId, setBusyId] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setData(await superAdminService.listAdmins({ page, pageSize, q: query || undefined, status }));
    } catch (requestError) {
      setError(getApiErrorMessage(requestError, 'Admins could not be loaded.'));
    } finally {
      setLoading(false);
    }
  }, [page, query, status]);

  useEffect(() => {
    load();
  }, [load]);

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

  function openCreate() {
    setEditing(null);
    setForm(emptyForm);
    setFormError('');
    setModalOpen(true);
  }

  function openEdit(admin) {
    setEditing(admin);
    setForm({ fullName: admin.fullName, email: admin.email, password: '' });
    setFormError('');
    setModalOpen(true);
  }

  async function openView(admin) {
    setViewing({ loading: true, data: null, error: '' });
    try {
      const details = await superAdminService.getAdmin(admin.id);
      setViewing({ loading: false, data: details, error: '' });
    } catch (requestError) {
      setViewing({
        loading: false,
        data: null,
        error: getApiErrorMessage(requestError, 'Admin details could not be loaded.'),
      });
    }
  }

  async function handleSave(event) {
    event.preventDefault();
    setSaving(true);
    setFormError('');
    try {
      if (editing) {
        await superAdminService.updateAdmin(editing.id, {
          fullName: form.fullName,
          email: form.email,
        });
        notify('Admin details updated.');
      } else {
        await superAdminService.createAdmin(form);
        notify('Admin account created.');
      }
      setModalOpen(false);
      await load();
    } catch (requestError) {
      setFormError(getApiErrorMessage(requestError, 'The admin could not be saved.'));
    } finally {
      setSaving(false);
    }
  }

  async function handleStatus(admin) {
    setBusyId(admin.id);
    try {
      await superAdminService.setAdminActive(admin.id, !admin.isActive);
      notify(`Admin ${admin.isActive ? 'deactivated' : 'activated'}.`);
      await reloadAfterMutation(status !== 'all');
    } catch (requestError) {
      notify(getApiErrorMessage(requestError, 'Admin status could not be changed.'), 'error');
    } finally {
      setBusyId('');
    }
  }

  async function handlePasswordReset(admin) {
    setBusyId(admin.id);
    try {
      await authService.initiatePasswordReset(admin.id);
      notify(`Password reset link sent to ${admin.email}.`);
    } catch (requestError) {
      notify(getApiErrorMessage(requestError, 'Password reset could not be initiated.'), 'error');
    } finally {
      setBusyId('');
    }
  }

  async function handleDelete() {
    if (!deleting) {
      return;
    }
    setBusyId(deleting.id);
    try {
      await superAdminService.deleteAdmin(deleting.id, deleting.email);
      notify('Admin account deleted.');
      setDeleting(null);
      await reloadAfterMutation(true);
    } catch (requestError) {
      notify(getApiErrorMessage(requestError, 'Admin account could not be deleted.'), 'error');
    } finally {
      setBusyId('');
    }
  }

  const columns = [
    { key: 'fullName', label: 'Administrator', render: (admin) => <div className="table-person"><strong>{admin.fullName}</strong><span>{admin.email}</span></div> },
    { key: 'schoolCount', label: 'Assigned schools', render: (admin) => formatNumber(admin.schoolCount) },
    { key: 'isActive', label: 'Status', render: (admin) => <StatusBadge active={admin.isActive} /> },
    { key: 'lastLoginAt', label: 'Last sign in', render: (admin) => formatDateTime(admin.lastLoginAt) },
    { key: 'createdAt', label: 'Created', render: (admin) => formatDate(admin.createdAt) },
    {
      key: 'actions',
      label: 'Actions',
      render: (admin) => (
        <div className="table-actions">
          <button type="button" className="button button-quiet" onClick={() => openView(admin)} aria-label={`View ${admin.fullName}`}>
            <Eye size={15} /> View
          </button>
          <button type="button" className="button button-quiet" onClick={() => openEdit(admin)} aria-label={`Edit ${admin.fullName}`}>
            <Edit3 size={15} /> Edit
          </button>
          <button
            type="button"
            className="button button-quiet"
            disabled={busyId === admin.id}
            onClick={() => handlePasswordReset(admin)}
            aria-label={`Send password reset link to ${admin.fullName}`}
          >
            <KeyRound size={15} /> Reset password
          </button>
          <button
            type="button"
            className="button button-quiet"
            disabled={busyId === admin.id}
            onClick={() => handleStatus(admin)}
            aria-label={`${admin.isActive ? 'Deactivate' : 'Activate'} ${admin.fullName}`}
          >
            {admin.isActive ? <ShieldOff size={15} /> : <ShieldCheck size={15} />}
            {admin.isActive ? 'Deactivate' : 'Activate'}
          </button>
          <button type="button" className="button button-quiet button-text-danger" onClick={() => setDeleting(admin)}>
            <Trash2 size={15} /> Delete
          </button>
        </div>
      ),
    },
  ];

  return (
    <section className="page-section">
      <PageIntro
        eyebrow="ACCESS MANAGEMENT"
        title="Platform admins"
        description="Create platform administrators and control their access to assigned schools."
        action={<button className="button button-primary" onClick={openCreate}><Plus size={17} /> Add admin</button>}
      />
      {error && <div className="inline-error" role="alert"><span>{error}</span><button className="button button-secondary" onClick={load}>Retry</button></div>}

      <div className="panel list-panel">
        <div className="list-toolbar">
          <label className="search-field">
            <Search size={17} />
            <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search name or email" aria-label="Search admins" />
          </label>
          <label className="filter-field">
            <span>Status</span>
            <select value={status} onChange={(event) => { setStatus(event.target.value); setPage(1); }}>
              <option value="all">All admins</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </select>
          </label>
        </div>
        <DataTable columns={columns} rows={data.items} loading={loading} emptyTitle="No admins found" emptyDescription="Add an administrator or adjust your filters." />
        <Pagination page={page} pageSize={pageSize} total={data.total} onPageChange={setPage} />
      </div>

      <Modal
        open={modalOpen}
        title={editing ? 'Edit administrator' : 'Create administrator'}
        description={editing ? 'Update platform account details.' : 'Create an admin account. Share the temporary password securely.'}
        onClose={() => !saving && setModalOpen(false)}
      >
        <form className="modal-form" onSubmit={handleSave}>
          <label className="field">
            <span>Full name</span>
            <input value={form.fullName} onChange={(event) => setForm({ ...form, fullName: event.target.value })} required minLength={2} maxLength={120} />
          </label>
          <label className="field">
            <span>Email address</span>
            <input type="email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} required maxLength={254} />
          </label>
          {!editing && (
            <label className="field">
              <span>Temporary password</span>
              <input type="password" value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} required minLength={12} maxLength={72} autoComplete="new-password" />
              <small>At least 12 characters. Passwords are never displayed after creation.</small>
            </label>
          )}
          {formError && <p className="form-error" role="alert">{formError}</p>}
          <div className="modal-actions">
            <button type="button" className="button button-secondary" onClick={() => setModalOpen(false)} disabled={saving}>Cancel</button>
            <button type="submit" className="button button-primary" disabled={saving}>{saving ? 'Saving…' : editing ? 'Save changes' : 'Create admin'}</button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(viewing)}
        title={viewing?.data?.fullName || 'Administrator details'}
        description="Platform account and assigned school access."
        onClose={() => setViewing(null)}
      >
        {viewing?.loading && <div className="loading-state compact-loading">Loading administrator details…</div>}
        {viewing?.error && <p className="form-error detail-error" role="alert">{viewing.error}</p>}
        {viewing?.data && (
          <div className="admin-details">
            <dl className="detail-grid">
              <div><dt>Email</dt><dd>{viewing.data.email}</dd></div>
              <div><dt>Account status</dt><dd><StatusBadge active={viewing.data.isActive} /></dd></div>
              <div><dt>Last sign in</dt><dd>{formatDateTime(viewing.data.lastLoginAt)}</dd></div>
              <div><dt>Created</dt><dd>{formatDate(viewing.data.createdAt)}</dd></div>
            </dl>
            <div className="detail-section">
              <h3>Assigned schools</h3>
              {viewing.data.schools.length ? (
                <ul className="assigned-school-list">
                  {viewing.data.schools.map((school) => (
                    <li key={school.id}>
                      <span>{school.name}<small>{school.school_code}</small></span>
                      <StatusBadge active={school.is_active} />
                    </li>
                  ))}
                </ul>
              ) : <p className="detail-muted">No schools are assigned to this admin.</p>}
            </div>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(deleting)}
        title="Delete admin account?"
        description="This permanently removes the account and its school assignments. Existing refresh tokens will be deleted."
        confirmationValue={deleting?.email}
        confirmationLabel={`Type ${deleting?.email} to confirm`}
        confirmLabel="Delete admin"
        onCancel={() => !busyId && setDeleting(null)}
        onConfirm={handleDelete}
        busy={Boolean(busyId)}
      />
    </section>
  );
}