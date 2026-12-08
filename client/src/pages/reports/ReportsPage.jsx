import { useCallback, useEffect, useRef, useState } from 'react';
import { ClipboardCheck, GraduationCap, RefreshCw, Users } from 'lucide-react';
import DataTable from '../../components/common/DataTable.jsx';
import PageIntro from '../../components/common/PageIntro.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { useOptionalSchool } from '../../context/SchoolContext.jsx';
import { formatNumber } from '../../utils/format.js';
import { getPhase10Error, phase10Service } from '../../services/phase10.service.js';

function amount(value, currency) {
  try {
    return new Intl.NumberFormat(undefined, { style: 'currency', currency }).format(Number(value ?? 0));
  } catch {
    return `${currency} ${Number(value ?? 0).toFixed(2)}`;
  }
}

export default function ReportsPage() {
  const { user } = useAuth();
  const schoolContext = useOptionalSchool();
  const schoolId = schoolContext?.activeSchool?.id ?? user?.school?.id;
  const [options, setOptions] = useState({ sessions: [], classes: [], currency: 'PKR' });
  const [filters, setFilters] = useState({ sessionId: '', classId: '', fromDate: '', toDate: '' });
  const [overview, setOverview] = useState(null);
  const [attendance, setAttendance] = useState([]);
  const [classes, setClasses] = useState([]);
  const [academics, setAcademics] = useState([]);
  const [pendingFees, setPendingFees] = useState([]);
  const [pendingFeesError, setPendingFeesError] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const requestId = useRef(0);

  useEffect(() => {
    let active = true;
    setOptions({ sessions: [], classes: [], currency: 'PKR' });
    setFilters({ sessionId: '', classId: '', fromDate: '', toDate: '' });
    if (!schoolId) {
      setLoading(false);
      setError('Choose an active school to view reports.');
      return () => { active = false; };
    }
    phase10Service.reportOptions(schoolId)
      .then((result) => {
        if (!active) return;
        setOptions(result);
        setFilters((current) => {
          const sessionId = result.sessions.some((session) => session.id === current.sessionId)
            ? current.sessionId
            : result.sessions.find((session) => session.isCurrent)?.id || '';
          return {
            ...current,
            sessionId,
            classId: result.classes.some((item) => (
              item.id === current.classId && item.academicSessionId === sessionId
            )) ? current.classId : '',
          };
        });
      })
      .catch((requestError) => {
        if (active) setError(getPhase10Error(requestError, 'Report filters could not be loaded.'));
      });
    return () => { active = false; };
  }, [schoolId]);

  const load = useCallback(async () => {
    const currentRequestId = ++requestId.current;
    if (!schoolId) return;
    setLoading(true);
    setError('');
    setPendingFeesError('');
    const query = {
      sessionId: filters.sessionId || undefined,
      classId: filters.classId || undefined,
      fromDate: filters.fromDate || undefined,
      toDate: filters.toDate || undefined,
    };
    try {
      const [overviewResult, attendanceResult, classResult, academicResult] = await Promise.all([
        phase10Service.overview(schoolId),
        phase10Service.attendanceReport(schoolId, query),
        phase10Service.classReport(schoolId, query),
        phase10Service.academicReport(schoolId, query),
      ]);
      if (currentRequestId !== requestId.current) return;
      setOverview(overviewResult);
      setAttendance(attendanceResult);
      setClasses(classResult);
      setAcademics(academicResult);
      try {
        const feesResult = await phase10Service.pendingFeesReport(schoolId, query);
        if (currentRequestId !== requestId.current) return;
        setPendingFees(feesResult);
        setPendingFeesError('');
      } catch (requestError) {
        if (currentRequestId !== requestId.current) return;
        if (requestError.response?.status === 403) {
          setPendingFees([]);
          setPendingFeesError('Pending fee reports require the principal “Manage fees” permission.');
        } else {
          setPendingFeesError(getPhase10Error(requestError, 'Pending fee report could not be loaded.'));
        }
      }
    } catch (requestError) {
      if (currentRequestId === requestId.current) {
        setError(getPhase10Error(requestError, 'Reports could not be loaded.'));
        setOverview(null);
        setAttendance([]);
        setClasses([]);
        setAcademics([]);
        setPendingFees([]);
        setPendingFeesError('');
      }
    } finally {
      if (currentRequestId === requestId.current) setLoading(false);
    }
  }, [filters, schoolId]);

  useEffect(() => {
    load();
    return () => { requestId.current += 1; };
  }, [load]);

  const selectedClasses = options.classes.filter((item) => !filters.sessionId || item.academicSessionId === filters.sessionId);
  const attendanceColumns = [
    { key: 'attendanceDate', label: 'Date' },
    { key: 'className', label: 'Class' },
    { key: 'total', label: 'Marked' },
    { key: 'present', label: 'Present' },
    { key: 'late', label: 'Late' },
    { key: 'absent', label: 'Absent' },
    { key: 'excused', label: 'Excused' },
  ];
  const classColumns = [
    { key: 'className', label: 'Class' },
    { key: 'sessionName', label: 'Academic session' },
    { key: 'sections', label: 'Sections' },
    { key: 'activeStudents', label: 'Active students' },
    { key: 'activeTeachers', label: 'Assigned teachers' },
  ];
  const academicColumns = [
    { key: 'className', label: 'Class' },
    { key: 'subjectName', label: 'Subject' },
    { key: 'exams', label: 'Exams' },
    { key: 'studentsAssessed', label: 'Students assessed' },
    { key: 'marksEntered', label: 'Marks entered' },
    { key: 'averagePercentage', label: 'Average', render: (item) => item.averagePercentage === null ? '—' : `${item.averagePercentage}%` },
  ];
  const feeColumns = [
    { key: 'className', label: 'Class' },
    { key: 'outstandingInvoices', label: 'Outstanding invoices' },
    { key: 'students', label: 'Students' },
    { key: 'outstanding', label: 'Outstanding', render: (item) => amount(item.outstanding, options.currency) },
  ];

  return (
    <section className="page-section">
      <PageIntro
        eyebrow="SCHOOL INSIGHTS"
        title="Reports & analytics"
        description="Review attendance, class strength, academic performance, and outstanding fees for the selected school."
        action={<button type="button" className="button button-secondary" onClick={load} disabled={loading}><RefreshCw size={15} /> Refresh</button>}
      />
      {error && <div className="inline-error" role="alert">{error}</div>}
      <div className="panel phase10-filter-panel">
        <label className="field">
          Academic session
          <select value={filters.sessionId} onChange={(event) => setFilters((current) => ({ ...current, sessionId: event.target.value, classId: '' }))}>
            <option value="">All sessions</option>
            {options.sessions.map((session) => <option key={session.id} value={session.id}>{session.name}{session.isCurrent ? ' (Current)' : ''}</option>)}
          </select>
        </label>
        <label className="field">
          Class
          <select value={filters.classId} onChange={(event) => setFilters((current) => ({ ...current, classId: event.target.value }))}>
            <option value="">All classes</option>
            {selectedClasses.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        </label>
        <label className="field">
          From date
          <input type="date" max={filters.toDate || undefined} value={filters.fromDate} onChange={(event) => setFilters((current) => ({ ...current, fromDate: event.target.value }))} />
        </label>
        <label className="field">
          To date
          <input type="date" min={filters.fromDate || undefined} value={filters.toDate} onChange={(event) => setFilters((current) => ({ ...current, toDate: event.target.value }))} />
        </label>
      </div>
      <div className="stats-grid phase10-stats">
        <article className="stat-card">
          <span className="stat-icon stat-icon-blue"><GraduationCap size={19} /></span>
          <div className="stat-copy"><span>Active students</span><strong>{formatNumber(overview?.activeStudents)}</strong></div>
        </article>
        <article className="stat-card">
          <span className="stat-icon stat-icon-green"><Users size={19} /></span>
          <div className="stat-copy"><span>Active teachers</span><strong>{formatNumber(overview?.activeTeachers)}</strong></div>
        </article>
        <article className="stat-card">
          <span className="stat-icon stat-icon-violet"><ClipboardCheck size={19} /></span>
          <div className="stat-copy"><span>Classes in current session</span><strong>{formatNumber(overview?.currentClasses)}</strong></div>
        </article>
        <article className="stat-card">
          <span className="stat-icon stat-icon-amber"><ClipboardCheck size={19} /></span>
          <div className="stat-copy">
            <span>Attendance today</span>
            <strong>{overview?.attendanceRateToday === null || !overview ? '—' : `${overview.attendanceRateToday}%`}</strong>
          </div>
        </article>
        {overview?.pendingFees && (
          <article className="stat-card">
            <span className="stat-icon stat-icon-rose"><GraduationCap size={19} /></span>
            <div className="stat-copy"><span>Pending fees</span><strong>{amount(overview.pendingFees.outstanding, options.currency)}</strong></div>
          </article>
        )}
      </div>
      <section className="panel phase10-report-panel">
        <header className="panel-heading"><div><h2>Attendance report</h2><p>Daily status totals, grouped by class.</p></div></header>
        <DataTable columns={attendanceColumns} rows={attendance} loading={loading} emptyTitle="No attendance records" />
      </section>
      <section className="panel phase10-report-panel">
        <header className="panel-heading"><div><h2>Class-wise report</h2><p>Sections, currently active enrollments, and assigned teachers.</p></div></header>
        <DataTable columns={classColumns} rows={classes} loading={loading} emptyTitle="No classes found" />
      </section>
      <section className="panel phase10-report-panel">
        <header className="panel-heading"><div><h2>Academic report</h2><p>Exam and marks coverage by class and subject.</p></div></header>
        <DataTable columns={academicColumns} rows={academics} loading={loading} emptyTitle="No exam results found" />
      </section>
      <section className="panel phase10-report-panel">
        <header className="panel-heading"><div><h2>Pending fee report</h2><p>Outstanding balances aggregated by class.</p></div></header>
        {pendingFeesError && <p className="phase10-inline-note" role="status">{pendingFeesError}</p>}
        <DataTable columns={feeColumns} rows={pendingFees} loading={loading} emptyTitle="No pending fees" />
      </section>
    </section>
  );
}
