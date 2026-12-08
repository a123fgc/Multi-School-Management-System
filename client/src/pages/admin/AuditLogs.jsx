import { useCallback, useEffect, useRef, useState } from 'react';
import { Search } from 'lucide-react';
import DataTable from '../../components/common/DataTable.jsx';
import PageIntro from '../../components/common/PageIntro.jsx';
import { useSchool } from '../../context/SchoolContext.jsx';
import { formatDateTime } from '../../utils/format.js';
import { getPhase10Error, phase10Service } from '../../services/phase10.service.js';

const pageSize = 25;

export default function TenantAuditLogsPage() {
  const { activeSchool } = useSchool();
  const [data, setData] = useState({ items: [], total: 0 });
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const requestId = useRef(0);

  const load = useCallback(async () => {
    const currentRequestId = ++requestId.current;
    if (!activeSchool?.id) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const result = await phase10Service.listAuditLogs(activeSchool.id, {
        page,
        pageSize,
        q: query || undefined,
      });
      if (currentRequestId === requestId.current) setData(result);
    } catch (requestError) {
      if (currentRequestId === requestId.current) {
        setError(getPhase10Error(requestError, 'School audit logs could not be loaded.'));
      }
    } finally {
      if (currentRequestId === requestId.current) setLoading(false);
    }
  }, [activeSchool?.id, page, query]);

  useEffect(() => {
    load();
    return () => { requestId.current += 1; };
  }, [load]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setPage(1);
      setQuery(search.trim());
    }, 300);
    return () => clearTimeout(timer);
  }, [search]);

  const columns = [
    { key: 'action', label: 'Event', render: (item) => <div className="table-person"><strong>{item.action.replaceAll('.', ' ')}</strong><span>{item.resourceType}{item.resourceId ? ` · ${item.resourceId}` : ''}</span></div> },
    { key: 'actorName', label: 'Performed by', render: (item) => item.actorName ?? `${item.actorRole ?? 'System'}${item.actorRef ? ` · ${item.actorRef}` : ''}` },
    { key: 'createdAt', label: 'Date', render: (item) => formatDateTime(item.createdAt) },
    { key: 'ipAddress', label: 'IP address', render: (item) => item.ipAddress ?? '—' },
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
      <PageIntro eyebrow="SCHOOL GOVERNANCE" title="School audit logs" description="Review changes made within the active school tenant." />
      {error && <div className="inline-error" role="alert"><span>{error}</span><button type="button" className="button button-secondary" onClick={load}>Retry</button></div>}
      <div className="panel list-panel">
        <div className="list-toolbar">
          <label className="search-field">
            <Search size={17} />
            <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search events, resources, or actors" aria-label="Search audit logs" />
          </label>
        </div>
        <DataTable columns={columns} rows={data.items} loading={loading} emptyTitle="No audit events found" emptyDescription="School changes will appear here as they occur." />
        <div className="phase10-pagination">
          <span>{data.total} event(s)</span>
          <div className="phase10-actions">
            <button type="button" className="button button-secondary" disabled={page <= 1 || loading} onClick={() => setPage((current) => current - 1)}>Previous</button>
            <span>Page {page}</span>
            <button type="button" className="button button-secondary" disabled={page * pageSize >= data.total || loading} onClick={() => setPage((current) => current + 1)}>Next</button>
          </div>
        </div>
      </div>
    </section>
  );
}
