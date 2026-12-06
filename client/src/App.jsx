import { useEffect, useState } from 'react';
import { ArrowUpRight, GraduationCap, Server, ShieldCheck } from 'lucide-react';
import api from './services/api.js';

const initialHealth = { api: 'checking', database: 'checking' };

function StatusIndicator({ status }) {
  const isConnected = status === 'connected' || status === 'ok';
  const isChecking = status === 'checking';

  return (
    <span
      className={`status-indicator ${
        isConnected ? 'status-connected' : isChecking ? 'status-checking' : 'status-disconnected'
      }`}
      aria-label={isChecking ? 'Checking connection' : isConnected ? 'Connected' : 'Not connected'}
    />
  );
}

export default function App() {
  const [health, setHealth] = useState(initialHealth);

  useEffect(() => {
    let active = true;

    api.get('/health')
      .then(({ data }) => {
        if (active) {
          setHealth({
            api: 'connected',
            database: data.database?.status ?? 'unknown',
          });
        }
      })
      .catch((error) => {
        if (active) {
          const responseData = error.response?.data;
          const apiReached = responseData?.service === 'school-management-api';
          setHealth({
            api: apiReached ? 'connected' : 'unavailable',
            database: responseData?.database?.status ?? 'unavailable',
          });
        }
      });

    return () => {
      active = false;
    };
  }, []);

  const allSystemsConnected = health.api === 'connected' && health.database === 'connected';
  const healthLabel = allSystemsConnected
    ? 'Systems online'
    : health.api === 'checking'
      ? 'Connecting'
      : health.api === 'unavailable'
        ? 'API unavailable'
        : 'Database unavailable';
  const services = [
    { name: 'Web application', detail: 'React and Vite', status: 'ok', icon: GraduationCap },
    { name: 'API server', detail: 'Express on port 5000', status: health.api, icon: Server },
    { name: 'PostgreSQL', detail: 'Platform database connection', status: health.database, icon: ShieldCheck },
  ];

  return (
    <main className="page-shell">
      <div className="ambient ambient-one" aria-hidden="true" />
      <div className="ambient ambient-two" aria-hidden="true" />

      <header className="topbar">
        <a className="brand" href="/" aria-label="School Management System home">
          <span className="brand-mark"><GraduationCap size={21} strokeWidth={2.2} /></span>
          <span className="brand-name">School<span>Suite</span></span>
        </a>
        <span className="phase-label"><span /> FOUNDATION · PHASE 01</span>
      </header>

      <section className="hero" aria-labelledby="welcome-heading">
        <div className="eyebrow"><span className="eyebrow-line" /> ONE PLATFORM. EVERY SCHOOL.</div>
        <h1 id="welcome-heading">A better way to<br /><span>run your school.</span></h1>
        <p className="hero-copy">
          Your multi-school management workspace is taking shape.
          The development foundation is up and ready for the next phase.
        </p>
        <a className="roadmap-link transition-colors" href="#environment-check">
          Built for the whole school community <ArrowUpRight size={16} />
        </a>
      </section>

      <section className="status-card" id="environment-check" aria-labelledby="status-heading">
        <div className="status-header">
          <div>
            <p className="section-kicker">ENVIRONMENT CHECK</p>
            <h2 id="status-heading">
              {allSystemsConnected ? 'Your foundation is ready' : 'Foundation status'}
            </h2>
          </div>
          <span className={`health-pill ${allSystemsConnected ? 'health-good' : 'health-pending'}`}>
            <StatusIndicator status={allSystemsConnected ? 'connected' : health.api} />
            {healthLabel}
          </span>
        </div>

        <div className="service-list">
          {services.map(({ name, detail, status, icon: Icon }) => (
            <div className="service-row" key={name}>
              <span className="service-icon"><Icon size={18} strokeWidth={1.8} /></span>
              <div className="service-copy">
                <span className="service-name">{name}</span>
                <span className="service-detail">{detail}</span>
              </div>
              <span className="service-state">
                <StatusIndicator status={status} />
                {status === 'ok' || status === 'connected'
                  ? 'Connected'
                  : status === 'checking'
                    ? 'Checking'
                    : 'Unavailable'}
              </span>
            </div>
          ))}
        </div>
      </section>

      <footer className="page-footer">
        <span>Designed for schools that move learning forward.</span>
        <span>SchoolSuite <span className="footer-dot">·</span> Development</span>
      </footer>
    </main>
  );
}
