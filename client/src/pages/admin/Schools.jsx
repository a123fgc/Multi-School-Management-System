import { Building2, Database, RefreshCw } from 'lucide-react';
import PageIntro from '../../components/common/PageIntro.jsx';
import StatusBadge from '../../components/common/StatusBadge.jsx';
import { useSchool } from '../../context/SchoolContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';

export default function AdminSchoolsPage() {
  const { schools, activeSchool, loading, error, switchSchool, refreshSchools } = useSchool();
  const { notify } = useToast();

  async function handleSwitch(schoolId) {
    try {
      await switchSchool(schoolId);
    } catch (requestError) {
      notify(requestError.response?.data?.message ?? 'School could not be opened.', 'error');
    }
  }

  return (
    <section className="page-section">
      <PageIntro
        eyebrow="SCHOOL WORKSPACE"
        title="My schools"
        description="Switch between the schools assigned to your admin account. Each school opens its own tenant database."
        action={(
          <button className="button button-secondary" onClick={refreshSchools} disabled={loading}>
            <RefreshCw size={16} /> Refresh
          </button>
        )}
      />

      {error && <div className="inline-error" role="alert">{error}</div>}
      {!loading && schools.length === 0 && (
        <div className="panel empty-state">
          <Building2 size={24} />
          <h3>No schools assigned</h3>
          <p>Ask a Super Admin to assign one or more schools to your account.</p>
        </div>
      )}
      {activeSchool && (
        <div className="panel list-panel">
          <div className="page-intro">
            <div>
              <p className="eyebrow-label">ACTIVE SCHOOL</p>
              <h2>{activeSchool.name}</h2>
              <p>School code: <strong>{activeSchool.schoolCode}</strong></p>
            </div>
            <StatusBadge active>Database connected</StatusBadge>
          </div>
          <div className="school-switcher-grid">
            {schools.map((school) => (
              <article className={`school-switcher-card${activeSchool.id === school.id ? ' school-switcher-card-active' : ''}`} key={school.id}>
                <div className="school-switcher-card-heading">
                  <span className="brand-mark"><Building2 size={18} /></span>
                  <div>
                    <h3>{school.name}</h3>
                    <p>{school.schoolCode}</p>
                  </div>
                </div>
                <button
                  className={activeSchool.id === school.id ? 'button button-secondary' : 'button button-primary'}
                  type="button"
                  onClick={() => handleSwitch(school.id)}
                  disabled={loading || activeSchool.id === school.id}
                >
                  <Database size={15} />
                  {activeSchool.id === school.id ? 'Currently active' : 'Open school'}
                </button>
              </article>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}