import api from './api.js';

export const superAdminService = {
  async getDashboard() {
    return (await api.get('/super-admin/dashboard')).data;
  },
  async listAdmins(params) {
    return (await api.get('/super-admin/admins', { params })).data;
  },
  async getAdmin(id) {
    return (await api.get(`/super-admin/admins/${id}`)).data;
  },
  async createAdmin(input) {
    return (await api.post('/super-admin/admins', input)).data;
  },
  async updateAdmin(id, input) {
    return (await api.patch(`/super-admin/admins/${id}`, input)).data;
  },
  async setAdminActive(id, isActive) {
    return (await api.patch(`/super-admin/admins/${id}/status`, { isActive })).data;
  },
  async deleteAdmin(id, confirmationEmail) {
    return (await api.delete(`/super-admin/admins/${id}`, { data: { confirmationEmail } })).data;
  },
  async listSchools(params) {
    return (await api.get('/super-admin/schools', { params })).data;
  },
  async createSchool(input) {
    return (await api.post('/super-admin/schools', input)).data;
  },
  async setSchoolActive(id, isActive) {
    return (await api.patch(`/super-admin/schools/${id}/status`, { isActive })).data;
  },
  async deleteSchool(id, confirmationCode) {
    return (await api.delete(`/super-admin/schools/${id}`, { data: { confirmationCode } })).data;
  },
  async listAssignments(params) {
    return (await api.get('/super-admin/assignments', { params })).data;
  },
  async createAssignment(input) {
    return (await api.post('/super-admin/assignments', input)).data;
  },
  async deleteAssignment(schoolId, adminId) {
    return (await api.delete(`/super-admin/assignments/${schoolId}/${adminId}`)).data;
  },
  async getSettings() {
    return (await api.get('/super-admin/settings')).data;
  },
  async updateSettings(maxSchools) {
    return (await api.patch('/super-admin/settings', { maxSchools })).data;
  },
  async listAuditLogs(params) {
    return (await api.get('/super-admin/audit-logs', { params })).data;
  },
};

export function getApiErrorMessage(error, fallback = 'The request could not be completed.') {
  return error.response?.data?.message ?? fallback;
}
