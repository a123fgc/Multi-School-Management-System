ALTER TABLE notifications
  ADD COLUMN announcement_id uuid REFERENCES announcements(id) ON DELETE CASCADE;

CREATE UNIQUE INDEX notifications_announcement_user_unique
  ON notifications (announcement_id, user_id)
  WHERE announcement_id IS NOT NULL;

CREATE INDEX announcements_audience_published_idx
  ON announcements (audience, published_at DESC)
  WHERE published_at IS NOT NULL;

ALTER TABLE audit_logs
  ADD COLUMN actor_ref text,
  ADD COLUMN actor_role text;

CREATE INDEX audit_logs_action_created_idx
  ON audit_logs (action, created_at DESC);

UPDATE school_settings
SET value = jsonb_set(value, '{manageAnnouncements}', 'false'::jsonb, true),
    updated_at = now()
WHERE key = 'principal_permissions'
  AND NOT (value ? 'manageAnnouncements');
