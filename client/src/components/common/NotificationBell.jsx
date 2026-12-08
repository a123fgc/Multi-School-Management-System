import { useCallback, useEffect, useRef, useState } from 'react';
import { Bell, CheckCheck } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { phase10Service, getPhase10Error } from '../../services/phase10.service.js';
import { formatDateTime } from '../../utils/format.js';

export default function NotificationBell() {
  const { user } = useAuth();
  const { notify } = useToast();
  const schoolId = user?.school?.id;
  const [open, setOpen] = useState(false);
  const [data, setData] = useState({ items: [], unreadCount: 0 });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const requestId = useRef(0);

  const load = useCallback(async () => {
    const currentRequestId = ++requestId.current;
    if (!schoolId || !['principal', 'teacher', 'student'].includes(user?.role)) return;
    setLoading(true);
    setError('');
    try {
      const result = await phase10Service.listNotifications(schoolId, { page: 1, pageSize: 8 });
      if (currentRequestId === requestId.current) setData(result);
    } catch (requestError) {
      if (currentRequestId === requestId.current) {
        setError(getPhase10Error(requestError, 'Notifications could not be loaded.'));
      }
    } finally {
      if (currentRequestId === requestId.current) setLoading(false);
    }
  }, [schoolId, user?.role]);

  useEffect(() => {
    load();
    const onFocus = () => load();
    const timer = window.setInterval(load, 60000);
    window.addEventListener('focus', onFocus);
    return () => {
      requestId.current += 1;
      window.clearInterval(timer);
      window.removeEventListener('focus', onFocus);
    };
  }, [load]);

  async function markRead(item) {
    try {
      await phase10Service.markNotificationRead(schoolId, item.id, true);
      setData((current) => ({
        ...current,
        unreadCount: Math.max(0, current.unreadCount - (item.readAt ? 0 : 1)),
        items: current.items.map((notification) => (
          notification.id === item.id
            ? { ...notification, readAt: new Date().toISOString() }
            : notification
        )),
      }));
    } catch (requestError) {
      notify(getPhase10Error(requestError, 'Notification could not be marked as read.'), 'error');
    }
  }

  async function markAllRead() {
    try {
      await phase10Service.markAllNotificationsRead(schoolId);
      const readAt = new Date().toISOString();
      setData((current) => ({
        ...current,
        unreadCount: 0,
        items: current.items.map((item) => ({ ...item, readAt: item.readAt ?? readAt })),
      }));
    } catch (requestError) {
      notify(getPhase10Error(requestError, 'Notifications could not be marked as read.'), 'error');
    }
  }

  if (!schoolId || !['principal', 'teacher', 'student'].includes(user?.role)) return null;

  return (
    <div className="notification-menu">
      <button
        type="button"
        className="icon-button notification-trigger"
        aria-label={`Notifications${data.unreadCount ? `, ${data.unreadCount} unread` : ''}`}
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
      >
        <Bell size={19} />
        {data.unreadCount > 0 && <span className="notification-count">{data.unreadCount > 99 ? '99+' : data.unreadCount}</span>}
      </button>
      {open && (
        <section className="notification-popover" aria-label="Notifications">
          <div className="notification-heading">
            <strong>Notifications</strong>
            <button type="button" className="button button-quiet" onClick={markAllRead} disabled={!data.unreadCount}>
              <CheckCheck size={14} /> Mark all read
            </button>
          </div>
          {error && <p className="notification-error" role="alert">{error}</p>}
          {loading && <p className="notification-empty">Loading…</p>}
          {!loading && !error && data.items.length === 0 && <p className="notification-empty">You’re all caught up.</p>}
          {!loading && data.items.map((item) => (
            <button
              type="button"
              className={`notification-item${item.readAt ? '' : ' notification-unread'}`}
              key={item.id}
              onClick={() => markRead(item)}
            >
              <strong>{item.title}</strong>
              <span>{item.body}</span>
              <small>{formatDateTime(item.createdAt)}</small>
            </button>
          ))}
        </section>
      )}
    </div>
  );
}
