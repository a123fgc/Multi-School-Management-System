import api from './api.js';

function base(schoolId) {
  return `/schools/${schoolId}/fees`;
}

export const feesService = {
  async options(schoolId) {
    return (await api.get(`${base(schoolId)}/options`)).data;
  },
  async listStructures(schoolId, params = {}) {
    return (await api.get(`${base(schoolId)}/structures`, { params })).data;
  },
  async createStructure(schoolId, input) {
    return (await api.post(`${base(schoolId)}/structures`, input)).data;
  },
  async updateStructure(schoolId, id, input) {
    return (await api.patch(`${base(schoolId)}/structures/${id}`, input)).data;
  },
  async deleteStructure(schoolId, id) {
    return (await api.delete(`${base(schoolId)}/structures/${id}`)).data;
  },
  async eligibleStudents(schoolId, params) {
    return (await api.get(`${base(schoolId)}/eligible-students`, { params })).data;
  },
  async listFees(schoolId, params = {}) {
    return (await api.get(base(schoolId), { params })).data;
  },
  async generateForStudent(schoolId, input) {
    return (await api.post(`${base(schoolId)}/generate`, input)).data;
  },
  async generateBulk(schoolId, input) {
    return (await api.post(`${base(schoolId)}/generate/bulk`, input)).data;
  },
  async generateForClass(schoolId, input) {
    return (await api.post(`${base(schoolId)}/generate/class`, input)).data;
  },
  async recordPayment(schoolId, feeId, input) {
    return (await api.post(`${base(schoolId)}/${feeId}/payments`, input)).data;
  },
  async paymentHistory(schoolId, feeId) {
    return (await api.get(`${base(schoolId)}/${feeId}/payments`)).data.items;
  },
  async report(schoolId, params = {}) {
    return (await api.get(`${base(schoolId)}/reports`, { params })).data;
  },
};

export function getFeesErrorMessage(error, fallback) {
  return error.response?.data?.message ?? fallback;
}
