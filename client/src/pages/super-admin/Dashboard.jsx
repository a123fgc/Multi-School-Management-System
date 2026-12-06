import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Building2,
  Shield,
  Users,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import DataTable from '../../components/common/DataTable.jsx';
import PageIntro from '../../components/common/PageIntro.jsx';
import StatusBadge from '../../components/common/StatusBadge.jsx';
import { formatDate, formatDateTime, formatNumber } from '../../utils/format.js';
import { getApiErrorMessage, superAdminService } from '../../services/superAdmin.service.js';

const statDefinitions = [
  { key: 'totalSchools', label: 'Total schools', icon: Building2, tone: 'blue' },
  { key: 'activeSchools', label: 'Active schools', icon: Building2, tone: 'green' },
  { key: 'totalAdmins', label: 'Platform admins', icon: Users, tone: 'violet' },
  { key: 'totalAssignments', label: 'Admin assignments', icon: Shield, tone: 'amber' },
];

export default function DashboardPage() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setData(await superAdminService.getDashboard());
    } catch (requestError) {
      setError(getApiErrorMessage(requestError, 'Platform statistics could not be loaded.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  if (error && !data) {
    return (
      <section className="page-section">
        <PageIntro eyebrow="PLATFORM" title="Platform overview" description="Monitor schools, administrators, and platform activity." />
        <div className="inline-error" role="alert">
          <strong>Dashboard unavailable</strong><span>{error}</span>
          <button className="button button-secondary" onClick={load}>Try again</button>
        </div>
      </section>
    );
  }

  const stats = data?.stats ?? {};
  const schools = data?.recentSchools ?? [];
  const activity = data?.recentActivity ?? [];
  const schoolColumns = [
    { key: 'name', label: 'School', render: (school) => <strong className="table-primary">{school.name}</strong> },
    { key: 'schoolCode', label: 'School code' },
    { key: 'adminCount', label: 'Admins', render: (school) => formatNumber(school.adminCount) },
    { key: 'isActive', label: 'Status', render: (school) => <StatusBadge active={school.isActive} /> },
    { key: 'createdAt', label: 'Registered', render: (school) => formatDate(school.createdAt) },
  ];

  return (
    <section className="page-section">
      <PageIntro
        eyebrow="PLATFORM"
        title="Platform overview"
        description="Monitor school growth, administrator access, and platform activity."
        action={<button className="button button-secondary" onClick={load} disabled={loading}><Activity size={16} /> Refresh</button>}
      />

      {error && <div className="inline-warning" role="alert">{error}</div>}

      <div className="stats-grid">
        {statDefinitions.map(({ key, label, icon: Icon, tone }) => (
          <article className="stat-card" key={key}>
            <div className={`stat-icon stat-icon-${tone}`}><Icon size={19} /></div>
            <div className="stat-content">
              <span>{label}</span>
              <strong>{loading && !data ? '—' : formatNumber(stats[key])}</strong>
              {key === 'totalSchools' && (
                <small>{formatNumber(stats.inactiveSchools)} inactive</small>
              )}
            </div>
          </article>
        ))}
      </div>

      <div className="dashboard-grid">
        <article className="panel chart-panel">
          <div className="panel-heading">
            <div><h2>School registrations</h2><p>New schools registered over the last 12 months</p></div>
            <span className="panel-icon"><Building2 size={17} /></span>
          </div>
          {loading && !data
            ? <div className="chart-placeholder">Loading registration data…</div>
            : <div className="chart-area">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data?.schoolRegistrations ?? []} margin={{ top: 8, right: 12, left: -20, bottom: 0 }}>
                  <CartesianGrid stroke="#eef2f7" vertical={false} />
                  <XAxis dataKey="label" axisLine={false} tickLine={false} tick={{ fill: '#94a3b8', fontSize: 11 }} />
                  <YAxis allowDecimals={false} axisLine={false} tickLine={false} tick={{ fill: '#94a3b8', fontSize: 11 }} />
                  <Tooltip cursor={{ fill: '#f1f5f9' }} />
                  <Bar dataKey="count" name="Schools" fill="#2563eb" radius={[5, 5, 0, 0]} maxBarSize={34} />
                </BarChart>
              </ResponsiveContainer>
            </div>}
        </article>

        <article className="panel capacity-panel">
          <div className="panel-heading">
            <div><h2>Platform capacity</h2><p>Registered schools against the configured limit</p></div>
            <span className="panel-icon"><Shield size={17} /></span>
          </div>
          <div className="capacity-count">
            <strong>{formatNumber(stats.totalSchools)}</strong>
            <span>of {formatNumber(stats.maxSchools)} schools</span>
          </div>
          <progress
            className="capacity-progress"
            role="progressbar"
            aria-label="School capacity used"
            max={Number(stats.maxSchools) || 1}
            value={Number(stats.totalSchools) || 0}
          />
          <p className="capacity-note">{formatNumber(stats.activeAdmins)} active platform admins · {formatNumber(stats.inactiveSchools)} inactive schools</p>
        </article>
      </div>

      <article className="panel table-panel">
        <div className="panel-heading panel-heading-spread">
          <div><h2>Recently registered schools</h2><p>Latest additions to the platform</p></div>
        </div>
        <DataTable columns={schoolColumns} rows={schools} loading={loading && !data} emptyTitle="No schools registered" emptyDescription="School registrations will appear here." />
      </article>

      <article className="panel activity-panel">
        <div className="panel-heading panel-heading-spread">
          <div><h2>Recent platform activity</h2><p>Administrative changes recorded in the platform audit log</p></div>
          <span className="panel-icon"><Activity size={17} /></span>
        </div>
        {loading && !data
          ? <div className="chart-placeholder">Loading platform activity…</div>
          : activity.length === 0
            ? <div className="activity-empty">No platform activity has been recorded yet.</div>
            : <ul className="activity-list">
              {activity.map((item) => (
                <li key={item.id}>
                  <span className="activity-dot" />
                  <div className="activity-copy">
                    <strong>{item.action.replaceAll('.', ' ')}</strong>
                    <span>{item.actor_name ?? 'System'} · {item.school_name ?? item.resource_type}</span>
                  </div>
                  <time>{formatDateTime(item.created_at)}</time>
                </li>
              ))}
            </ul>}
      </article>
    </section>
  );
}