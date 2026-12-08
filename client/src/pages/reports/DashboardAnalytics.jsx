import { useCallback, useEffect, useRef, useState } from 'react';
import { BookOpen, CalendarDays, ClipboardCheck, GraduationCap, RefreshCw, Users } from 'lucide-react';
import PageIntro from '../../components/common/PageIntro.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { useOptionalSchool } from '../../context/SchoolContext.jsx';
import { getPhase10Error, phase10Service } from '../../services/phase10.service.js';
import { formatNumber } from '../../utils/format.js';

function amount(value, currency) {
  try {
    return new Intl.NumberFormat(undefined, { style: 'currency', currency }).format(Number(value ?? 0));
  } catch {
    return `${currency} ${Number(value ?? 0).toFixed(2)}`;
  }
}

export default function DashboardAnalytics() {
  const { user } = useAuth();
  const schoolContext = useOptionalSchool();
  const schoolId = schoolContext?.activeSchool?.id ?? user?.school?.id;
  const [data, setData] = useState(null);
  const [currency, setCurrency] = useState('PKR');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const requestId = useRef(0);

  const load = useCallback(async () => {
    const currentRequestId = ++requestId.current;
    if (!schoolId) {
      setLoading(false);
      setError('Choose an active school to view its dashboard.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const overview = await phase10Service.overview(schoolId);
      if (currentRequestId === requestId.current) {
        setData(overview);
        setCurrency(overview.currency ?? 'PKR');
      }
    } catch (requestError) {
      if (currentRequestId === requestId.current) {
        setData(null);
        setError(getPhase10Error(requestError, 'Dashboard analytics could not be loaded.'));
      }
    } finally {
      if (currentRequestId === requestId.current) setLoading(false);
    }
  }, [schoolId]);

  useEffect(() => {
    load();
    return () => { requestId.current += 1; };
  }, [load]);

  const metrics = [
    { label: 'Active students', value: formatNumber(data?.activeStudents), Icon: GraduationCap, color: 'blue' },
    { label: 'Active teachers', value: formatNumber(data?.activeTeachers), Icon: Users, color: 'green' },
    { label: 'Current classes', value: formatNumber(data?.currentClasses), Icon: BookOpen, color: 'violet' },
    {
      label: 'Attendance today',
      value: data?.attendanceRateToday === null || !data ? '—' : `${data.attendanceRateToday}%`,
      detail: data?.attendanceMarkedToday ? `${formatNumber(data.attendanceMarkedToday)} marked` : 'No records today',
      Icon: ClipboardCheck,
      color: 'amber',
    },
    { label: 'Upcoming exams', value: formatNumber(data?.upcomingExams), Icon: CalendarDays, color: 'blue' },
  ];

  return (
    <section className="page-section">
      <PageIntro
        eyebrow="SCHOOL OVERVIEW"
        title="Dashboard analytics"
        description="Live school-wide counts and today’s attendance summary for the active tenant."
        action={<button type="button" className="button button-secondary" onClick={load} disabled={loading}><RefreshCw size={15} /> Refresh</button>}
      />
      {error && <div className="inline-error" role="alert">{error}</div>}
      <div className="stats-grid phase10-stats">
        {metrics.map(({ label, value, detail, Icon, color }) => (
          <article className="stat-card" key={label} aria-busy={loading}>
            <span className={`stat-icon stat-icon-${color}`}><Icon size={19} /></span>
            <div className="stat-copy">
              <span>{label}</span>
              <strong>{loading ? '…' : value}</strong>
              {detail && <small>{detail}</small>}
            </div>
          </article>
        ))}
        {data?.pendingFees && (
          <article className="stat-card">
            <span className="stat-icon stat-icon-rose"><GraduationCap size={19} /></span>
            <div className="stat-copy">
              <span>Pending fees</span>
              <strong>{amount(data.pendingFees.outstanding, currency)}</strong>
              <small>{formatNumber(data.pendingFees.invoices)} outstanding invoices</small>
            </div>
          </article>
        )}
      </div>
    </section>
  );
}
