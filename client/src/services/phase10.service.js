import api from './api.js';

function base(schoolId) {
  return `/schools/${schoolId}`;
}

export const phase10Service = {
  async listAnnouncements(schoolId, params = {}) {
    return (await api.get(`${base(schoolId)}/announcements`, { params })).data;
  },
  async createAnnouncement(schoolId, input) {
    return (await api.post(`${base(schoolId)}/announcements`, input)).data;
  },
  async updateAnnouncement(schoolId, id, input) {
    return (await api.patch(`${base(schoolId)}/announcements/${id}`, input)).data;
  },
  async deleteAnnouncement(schoolId, id) {
    return (await api.delete(`${base(schoolId)}/announcements/${id}`)).data;
  },
  async publishAnnouncement(schoolId, id) {
    return (await api.post(`${base(schoolId)}/announcements/${id}/publish`)).data;
  },
  async unpublishAnnouncement(schoolId, id) {
    return (await api.post(`${base(schoolId)}/announcements/${id}/unpublish`)).data;
  },
  async listNotifications(schoolId, params = {}) {
    return (await api.get(`${base(schoolId)}/notifications/me`, { params })).data;
  },
  async markNotificationRead(schoolId, id, read = true) {
    return (await api.patch(`${base(schoolId)}/notifications/${id}`, { read })).data;
  },
  async markAllNotificationsRead(schoolId) {
    return (await api.post(`${base(schoolId)}/notifications/read-all`)).data;
  },
  async getSchoolSettings(schoolId) {
    return (await api.get(`${base(schoolId)}/settings`)).data;
  },
  async updateSchoolSettings(schoolId, input) {
    return (await api.patch(`${base(schoolId)}/settings`, input)).data;
  },
  async reportOptions(schoolId) {
    return (await api.get(`${base(schoolId)}/reports/options`)).data;
  },
  async overview(schoolId) {
    return (await api.get(`${base(schoolId)}/reports/overview`)).data;
  },
  async attendanceReport(schoolId, params = {}) {
    return (await api.get(`${base(schoolId)}/reports/attendance`, { params })).data;
  },
  async classReport(schoolId, params = {}) {
    return (await api.get(`${base(schoolId)}/reports/classes`, { params })).data;
  },
  async academicReport(schoolId, params = {}) {
    return (await api.get(`${base(schoolId)}/reports/academic`, { params })).data;
  },
  async pendingFeesReport(schoolId, params = {}) {
    return (await api.get(`${base(schoolId)}/reports/pending-fees`, { params })).data;
  },
  async listAuditLogs(schoolId, params = {}) {
    return (await api.get(`${base(schoolId)}/audit-logs`, { params })).data;
  },
};

export function getPhase10Error(error, fallback) {
  return error.response?.data?.message ?? fallback;
}
