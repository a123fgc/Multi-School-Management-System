import { useCallback, useEffect, useRef, useState } from 'react';
import { Megaphone, Plus, RefreshCw, Save, Send, Trash2 } from 'lucide-react';
import DataTable from '../../components/common/DataTable.jsx';
import PageIntro from '../../components/common/PageIntro.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { phase10Service, getPhase10Error } from '../../services/phase10.service.js';
import { formatDateTime } from '../../utils/format.js';

const pageSize = 20;
const emptyForm = { title: '', body: '', audience: 'all', expiresAt: '' };
const audienceLabels = {
  all: 'Everyone',
  principals: 'Principals',
  teachers: 'Teachers',
  students: 'Students',
};

function localDateTime(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 16);
}

export default function AnnouncementsPage({ schoolId }) {
  const { notify } = useToast();
  const [data, setData] = useState({ items: [], total: 0, canManage: false });
  const [form, setForm] = useState(emptyForm);
  const [editing, setEditing] = useState(null);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const requestId = useRef(0);

  const load = useCallback(async () => {
    const currentRequestId = ++requestId.current;
    if (!schoolId) {
      setLoading(false);
      setError('Choose an active school to view announcements.');
      return;
    }
    setLoading(true);
    try {
      const result = await phase10Service.listAnnouncements(schoolId, {
        page,
        pageSize,
        q: search.trim() || undefined,
      });
      if (currentRequestId === requestId.current) {
        setData(result);
        setError('');
      }
    } catch (requestError) {
      if (currentRequestId === requestId.current) {
        setError(getPhase10Error(requestError, 'Announcements could not be loaded.'));
      }
    } finally {
      if (currentRequestId === requestId.current) setLoading(false);
    }
  }, [page, schoolId, search]);

  useEffect(() => {
    load();
    return () => { requestId.current += 1; };
  }, [load]);

  function resetForm() {
    setForm(emptyForm);
    setEditing(null);
  }

  async function save(event) {
    event.preventDefault();
    if (!schoolId) return;
    setSaving(true);
    setError('');
    const input = {
      ...form,
      expiresAt: form.expiresAt ? new Date(form.expiresAt).toISOString() : null,
    };
    try {
      if (editing) {
        await phase10Service.updateAnnouncement(schoolId, editing.id, input);
        notify('Announcement updated.');
      } else {
        await phase10Service.createAnnouncement(schoolId, input);
        notify('Draft announcement created.');
      }
      resetForm();
      await load();
    } catch (requestError) {
      setError(getPhase10Error(requestError, 'Announcement could not be saved.'));
    } finally {
      setSaving(false);
    }
  }

  function startEdit(item) {
    setEditing(item);
    setForm({
      title: item.title,
      body: item.body,
      audience: item.audience,
      expiresAt: localDateTime(item.expiresAt),
    });
  }

  async function publish(item) {
    try {
      const result = await phase10Service.publishAnnouncement(schoolId, item.id);
      notify(`Announcement published to ${result.notificationCount} account(s).`);
      await load();
    } catch (requestError) {
      setError(getPhase10Error(requestError, 'Announcement could not be published.'));
    }
  }

  async function unpublish(item) {
    try {
      await phase10Service.unpublishAnnouncement(schoolId, item.id);
      notify('Announcement unpublished and its pending notifications were removed.');
      await load();
    } catch (requestError) {
      setError(getPhase10Error(requestError, 'Announcement could not be unpublished.'));
    }
  }

  async function remove(item) {
    if (!window.confirm(`Delete the draft "${item.title}"?`)) return;
    try {
      await phase10Service.deleteAnnouncement(schoolId, item.id);
      notify('Announcement deleted.');
      await load();
    } catch (requestError) {
      setError(getPhase10Error(requestError, 'Announcement could not be deleted.'));
    }
  }

  const columns = [
    {
      key: 'title',
      label: 'Announcement',
      render: (item) => (
        <div className="table-person">
          <strong>{item.title}</strong>
          <span>{item.body.length > 150 ? `${item.body.slice(0, 150)}…` : item.body}</span>
        </div>
      ),
    },
    { key: 'audience', label: 'Audience', render: (item) => audienceLabels[item.audience] ?? item.audience },
    { key: 'createdAt', label: 'Created', render: (item) => formatDateTime(item.createdAt) },
    { key: 'publishedAt', label: 'Status', render: (item) => item.publishedAt ? 'Published' : 'Draft' },
    {
      key: 'actions',
      label: 'Actions',
      render: (item) => data.canManage && (
        <div className="phase10-actions">
          {item.publishedAt ? (
            <button type="button" className="button button-secondary" onClick={() => unpublish(item)}>
              Unpublish
            </button>
          ) : (
            <>
              <button type="button" className="button button-quiet" onClick={() => startEdit(item)} aria-label={`Edit ${item.title}`}>
                Edit
              </button>
              <button type="button" className="button button-primary" onClick={() => publish(item)}>
                <Send size={14} /> Publish
              </button>
              <button type="button" className="button button-text-danger" onClick={() => remove(item)} aria-label={`Delete ${item.title}`}>
                <Trash2 size={14} />
              </button>
            </>
          )}
        </div>
      ),
    },
  ];

  return (
    <section className="page-section">
      <PageIntro
        eyebrow="SCHOOL COMMUNICATION"
        title="Announcements"
        description="Publish updates to everyone or target principals, teachers, or students. Recipients receive in-app notifications."
        action={data.canManage && (
          <button type="button" className="button button-primary" onClick={resetForm}>
            <Plus size={16} /> New announcement
          </button>
        )}
      />
      {error && (
        <div className="inline-error" role="alert">
          <span>{error}</span>
          <button type="button" className="button button-secondary" onClick={load}>Retry</button>
        </div>
      )}
      {data.canManage && (
        <form className="panel modal-form phase10-form" onSubmit={save}>
          <h3>{editing ? 'Edit draft' : 'Create announcement draft'}</h3>
          <div className="form-grid">
            <label className="field">
              Title
              <input required minLength={2} maxLength={160} value={form.title} onChange={(event) => setForm((current) => ({ ...current, title: event.target.value }))} />
            </label>
            <label className="field">
              Audience
              <select value={form.audience} onChange={(event) => setForm((current) => ({ ...current, audience: event.target.value }))}>
                {Object.entries(audienceLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </label>
          </div>
          <label className="field">
            Message
            <textarea required maxLength={10000} rows={5} value={form.body} onChange={(event) => setForm((current) => ({ ...current, body: event.target.value }))} />
          </label>
          <label className="field phase10-expiry">
            Optional expiry
            <input type="datetime-local" value={form.expiresAt} onChange={(event) => setForm((current) => ({ ...current, expiresAt: event.target.value }))} />
          </label>
          <div className="phase10-actions">
            <button type="submit" className="button button-primary" disabled={saving}>
              <Save size={15} /> {saving ? 'Saving…' : editing ? 'Save draft' : 'Create draft'}
            </button>
            {editing && <button type="button" className="button button-secondary" onClick={resetForm} disabled={saving}>Cancel edit</button>}
          </div>
        </form>
      )}
      <div className="panel list-panel">
        <div className="list-toolbar">
          <label className="search-field">
            <Megaphone size={16} />
            <input
              value={search}
              onChange={(event) => { setSearch(event.target.value); setPage(1); }}
              placeholder="Search announcements"
              aria-label="Search announcements"
            />
          </label>
          <button type="button" className="button button-secondary" onClick={load} disabled={loading}>
            <RefreshCw size={15} /> Refresh
          </button>
        </div>
        <DataTable columns={columns} rows={data.items} loading={loading} emptyTitle="No announcements yet" emptyDescription="Published announcements for your role will appear here." />
        <div className="phase10-pagination">
          <span>{data.total} announcement(s)</span>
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
