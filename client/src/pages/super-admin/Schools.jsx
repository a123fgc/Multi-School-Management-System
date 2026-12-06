import { useCallback, useEffect, useState } from 'react';
import { Info, Search, ShieldCheck, ShieldOff, Trash2 } from 'lucide-react';
import ConfirmDialog from '../../components/common/ConfirmDialog.jsx';
import DataTable from '../../components/common/DataTable.jsx';
import PageIntro from '../../components/common/PageIntro.jsx';
import Pagination from '../../components/common/Pagination.jsx';
import StatusBadge from '../../components/common/StatusBadge.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { formatDate, formatNumber } from '../../utils/format.js';
import { getApiErrorMessage, superAdminService } from '../../services/superAdmin.service.js';

const pageSize = 20;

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
      />
      <div className="notice-banner"><Info size={17} /><span>School provisioning is handled in Phase 05. This panel manages registered schools and their platform access.</span></div>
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