import api from './api.js';

export const schoolService = {
  async listMySchools() {
    return (await api.get('/admin/schools')).data;
  },
  async getSchoolContext(schoolId) {
    return (await api.get(`/schools/${schoolId}/context`)).data;
  },
};