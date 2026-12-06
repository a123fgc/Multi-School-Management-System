import { useCallback, useEffect, useState } from 'react';
import { Link2, Plus, Search, Trash2 } from 'lucide-react';
import ConfirmDialog from '../../components/common/ConfirmDialog.jsx';
import DataTable from '../../components/common/DataTable.jsx';
import Modal from '../../components/common/Modal.jsx';
import PageIntro from '../../components/common/PageIntro.jsx';
import Pagination from '../../components/common/Pagination.jsx';
import StatusBadge from '../../components/common/StatusBadge.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { formatDateTime } from '../../utils/format.js';
import { getApiErrorMessage, superAdminService } from '../../services/superAdmin.service.js';

const pageSize = 20;

export default function AssignmentsPage() {
  const { notify } = useToast();
  const [data, setData] = useState({ items: [], total: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('all');
  const [page, setPage] = useState(1);
  const [modalOpen, setModalOpen] = useState(false);
  const [admins, setAdmins] = useState([]);
  const [schools, setSchools] = useState([]);
  const [adminSearch, setAdminSearch] = useState('');
  const [schoolSearch, setSchoolSearch] = useState('');
  const [adminId, setAdminId] = useState('');
  const [schoolId, setSchoolId] = useState('');
  const [optionsError, setOptionsError] = useState('');
  const [saving, setSaving] = useState(false);
  const [removing, setRemoving] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setData(await superAdminService.listAssignments({ page, pageSize, q: query || undefined, status }));
    } catch (requestError) {
      setError(getApiErrorMessage(requestError, 'Assignments could not be loaded.'));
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

  async function reloadAfterUnassignment() {
    if (data.items.length === 1 && page > 1) {
      setPage((currentPage) => currentPage - 1);
      return;
    }
    await load();
  }

  useEffect(() => {
    if (!modalOpen) {
      return undefined;
    }
    let active = true;
    const timer = setTimeout(async () => {
      setOptionsError('');
      try {
        const [adminResults, schoolResults] = await Promise.all([
          superAdminService.listAdmins({
            page: 1,
            pageSize: 100,
            status: 'active',
            q: adminSearch.trim() || undefined,
          }),
          superAdminService.listSchools({
            page: 1,
            pageSize: 100,
            status: 'active',
            q: schoolSearch.trim() || undefined,
          }),
        ]);
        if (active) {
          setAdmins(adminResults.items);
          setSchools(schoolResults.items);
        }
      } catch (requestError) {
        if (active) {
          setOptionsError(getApiErrorMessage(requestError, 'Assignment options could not be loaded.'));
        }
      }
    }, 200);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [adminSearch, modalOpen, schoolSearch]);

  function openAssign() {
    setAdmins([]);
    setSchools([]);
    setAdminSearch('');
    setSchoolSearch('');
    setAdminId('');
    setSchoolId('');
    setOptionsError('');
    setModalOpen(true);
  }

  async function handleAssign(event) {
    event.preventDefault();
    setSaving(true);
    try {
      await superAdminService.createAssignment({ adminId, schoolId });
      notify('Admin assigned to school.');
      setModalOpen(false);
      await load();
    } catch (requestError) {
      setOptionsError(getApiErrorMessage(requestError, 'The assignment could not be created.'));
    } finally {
      setSaving(false);
    }
  }

  async function handleUnassign() {
    if (!removing) {
      return;
    }
    setBusy(true);
    try {
      await superAdminService.deleteAssignment(removing.school_id, removing.admin_id);
      notify('Admin unassigned from school.');
      setRemoving(null);
      await reloadAfterUnassignment();
    } catch (requestError) {
      notify(getApiErrorMessage(requestError, 'Assignment could not be removed.'), 'error');
    } finally {
      setBusy(false);
    }
  }

  const columns = [
    { key: 'school_name', label: 'School', render: (item) => <div className="table-person"><strong>{item.school_name}</strong><span>{item.school_code}</span></div> },
    { key: 'admin_name', label: 'Assigned admin', render: (item) => <div className="table-person"><strong>{item.admin_name}</strong><span>{item.admin_email}</span></div> },
    { key: 'school_active', label: 'School status', render: (item) => <StatusBadge active={item.school_active} /> },
    { key: 'admin_active', label: 'Admin status', render: (item) => <StatusBadge active={item.admin_active} /> },
    { key: 'assigned_at', label: 'Assigned', render: (item) => formatDateTime(item.assigned_at) },
    {
      key: 'actions',
      label: 'Actions',
      render: (item) => (
        <button type="button" className="button button-quiet button-text-danger" onClick={() => setRemoving(item)}>
          <Trash2 size={15} /> Unassign
        </button>
      ),
    },
  ];

  return (
    <section className="page-section">
      <PageIntro
        eyebrow="SCHOOL ACCESS"
        title="Admin assignments"
        description="Control which active platform administrators can access each school."
        action={<button className="button button-primary" onClick={openAssign}><Plus size={17} /> Assign admin</button>}
      />
      {error && <div className="inline-error" role="alert"><span>{error}</span><button className="button button-secondary" onClick={load}>Retry</button></div>}
      <div className="panel list-panel">
        <div className="list-toolbar">
          <label className="search-field">
            <Search size={17} />
            <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search schools and admins" aria-label="Search assignments" />
          </label>
          <label className="filter-field">
            <span>Pair status</span>
            <select value={status} onChange={(event) => { setStatus(event.target.value); setPage(1); }}>
              <option value="all">All assignments</option>
              <option value="active">Both active</option>
              <option value="inactive">At least one inactive</option>
            </select>
          </label>
        </div>
        <DataTable columns={columns} rows={data.items} rowKey="school_id" loading={loading} emptyTitle="No assignments found" emptyDescription="Assign an admin to a school to grant platform access." />
        <Pagination page={page} pageSize={pageSize} total={data.total} onPageChange={setPage} />
      </div>

      <Modal open={modalOpen} title="Assign admin to school" description="Only active admin accounts and active schools can be assigned." onClose={() => !saving && setModalOpen(false)}>
        <form className="modal-form" onSubmit={handleAssign}>
          <label className="field">
            <span>Find admin</span>
            <input value={adminSearch} onChange={(event) => { setAdminSearch(event.target.value); setAdminId(''); }} placeholder="Search by name or email" />
          </label>
          <label className="field">
            <span>Administrator</span>
            <select value={adminId} onChange={(event) => setAdminId(event.target.value)} required>
              <option value="">Select an admin</option>
              {admins.map((admin) => <option key={admin.id} value={admin.id}>{admin.fullName} · {admin.email}</option>)}
            </select>
          </label>
          <label className="field">
            <span>Find school</span>
            <input value={schoolSearch} onChange={(event) => { setSchoolSearch(event.target.value); setSchoolId(''); }} placeholder="Search by school name or code" />
          </label>
          <label className="field">
            <span>School</span>
            <select value={schoolId} onChange={(event) => setSchoolId(event.target.value)} required>
              <option value="">Select a school</option>
              {schools.map((school) => <option key={school.id} value={school.id}>{school.name} · {school.schoolCode}</option>)}
            </select>
          </label>
          {admins.length === 0 && !optionsError && <p className="field-hint"><Link2 size={14} /> No matching active admins found.</p>}
          {schools.length === 0 && !optionsError && <p className="field-hint"><Link2 size={14} /> No matching active schools found.</p>}
          {optionsError && <p className="form-error" role="alert">{optionsError}</p>}
          <div className="modal-actions">
            <button type="button" className="button button-secondary" onClick={() => setModalOpen(false)} disabled={saving}>Cancel</button>
            <button type="submit" className="button button-primary" disabled={saving || !adminId || !schoolId}>{saving ? 'Assigning…' : 'Create assignment'}</button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(removing)}
        title="Remove this assignment?"
        description={removing ? `${removing.admin_name} will no longer be assigned to ${removing.school_name}.` : ''}
        confirmLabel="Unassign admin"
        onCancel={() => !busy && setRemoving(null)}
        onConfirm={handleUnassign}
        busy={busy}
      />
    </section>
  );
}