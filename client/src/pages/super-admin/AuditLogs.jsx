import { useCallback, useEffect, useState } from 'react';
import { Search } from 'lucide-react';
import DataTable from '../../components/common/DataTable.jsx';
import PageIntro from '../../components/common/PageIntro.jsx';
import Pagination from '../../components/common/Pagination.jsx';
import { formatDateTime } from '../../utils/format.js';
import { getApiErrorMessage, superAdminService } from '../../services/superAdmin.service.js';

const pageSize = 25;

const actionOptions = [
  ['all', 'All actions'],
  ['admin.created', 'Admin created'],
  ['admin.updated', 'Admin updated'],
  ['admin.activated', 'Admin activated'],
  ['admin.deactivated', 'Admin deactivated'],
  ['admin.deleted', 'Admin deleted'],
  ['school.activated', 'School activated'],
  ['school.deactivated', 'School deactivated'],
  ['school.admin_assigned', 'Admin assigned'],
  ['school.admin_unassigned', 'Admin unassigned'],
  ['school.deletion_started', 'School deletion started'],
  ['school.deletion_failed', 'School deletion failed'],
  ['school.deleted', 'School deleted'],
  ['platform.max_schools_updated', 'School limit updated'],
];

export default function AuditLogsPage() {
  const [data, setData] = useState({ items: [], total: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [action, setAction] = useState('all');
  const [page, setPage] = useState(1);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setData(await superAdminService.listAuditLogs({
        page,
        pageSize,
        q: query || undefined,
        action: action === 'all' ? undefined : action,
      }));
    } catch (requestError) {
      setError(getApiErrorMessage(requestError, 'Audit logs could not be loaded.'));
    } finally {
      setLoading(false);
    }
  }, [action, page, query]);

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

  const columns = [
    { key: 'action', label: 'Event', render: (item) => <div className="table-person"><strong>{item.action.replaceAll('.', ' ')}</strong><span>{item.resource_type}{item.resource_id ? ` · ${item.resource_id}` : ''}</span></div> },
    { key: 'actor_name', label: 'Performed by', render: (item) => item.actor_name ?? 'System' },
    { key: 'school_name', label: 'School', render: (item) => item.school_name ?? 'Platform' },
    { key: 'created_at', label: 'Date', render: (item) => formatDateTime(item.created_at) },
    {
      key: 'details',
      label: 'Details',
      render: (item) => (
        <details className="audit-details">
          <summary>View</summary>
          <pre>{JSON.stringify(item.details, null, 2)}</pre>
        </details>
      ),
    },
  ];

  return (
    <section className="page-section">
      <PageIntro
        eyebrow="PLATFORM GOVERNANCE"
        title="Audit logs"
        description="Review administrative changes recorded in the platform database."
      />
      {error && <div className="inline-error" role="alert"><span>{error}</span><button className="button button-secondary" onClick={load}>Retry</button></div>}
      <div className="panel list-panel">
        <div className="list-toolbar">
          <label className="search-field">
            <Search size={17} />
            <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search events, resources, or actors" aria-label="Search audit logs" />
          </label>
          <label className="filter-field">
            <span>Action</span>
            <select value={action} onChange={(event) => { setAction(event.target.value); setPage(1); }}>
              {actionOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
        </div>
        <DataTable columns={columns} rows={data.items} loading={loading} emptyTitle="No audit events found" emptyDescription="Administrative activity will appear here as it occurs." />
        <Pagination page={page} pageSize={pageSize} total={data.total} onPageChange={setPage} />
      </div>
    </section>
  );
}