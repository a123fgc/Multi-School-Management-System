import api from './api.js';

const paths = {
  principals: 'principals',
  teachers: 'teachers',
  students: 'students',
  sessions: 'academic-sessions',
  classes: 'classes',
  sections: 'sections',
  subjects: 'subjects',
  assignments: 'teacher-subjects',
  timetable: 'timetable',
  enrollments: 'enrollments',
};

function schoolPath(schoolId, resource) {
  return `/schools/${schoolId}/${paths[resource]}`;
}

export const schoolManagementService = {
  async list(schoolId, resource, params = {}) {
    const data = (await api.get(schoolPath(schoolId, resource), { params })).data;
    const records = Array.isArray(data) ? data : data.items ?? [];
    const total = data.total ?? records.length;
    const items = data.page === undefined
      ? records.slice(((params.page ?? 1) - 1) * (params.pageSize ?? 100), (params.page ?? 1) * (params.pageSize ?? 100))
      : records;
    return {
      items,
      total,
      page: data.page ?? params.page ?? 1,
      pageSize: data.pageSize ?? params.pageSize ?? 100,
    };
  },
  async create(schoolId, resource, input) {
    return (await api.post(schoolPath(schoolId, resource), input)).data;
  },
  async update(schoolId, resource, item, changes) {
    if (resource === 'sessions' && Object.hasOwn(changes, 'isCurrent') && Object.keys(changes).length === 1) {
      return (await api.patch(`${schoolPath(schoolId, resource)}/${item.id}/current`, {
        isCurrent: changes.isCurrent,
      })).data;
    }
    return (await api.patch(`${schoolPath(schoolId, resource)}/${item.id}`, changes)).data;
  },
  async setActive(schoolId, resource, item, isActive) {
    return (await api.patch(`${schoolPath(schoolId, resource)}/${item.id}/status`, { isActive })).data;
  },
  async remove(schoolId, resource, item) {
    return (await api.delete(`${schoolPath(schoolId, resource)}/${item.id}`)).data;
  },
  async getPrincipalPermissions(schoolId) {
    return (await api.get(`/schools/${schoolId}/settings/principal-permissions`)).data;
  },
  async updatePrincipalPermissions(schoolId, changes) {
    return (await api.patch(`/schools/${schoolId}/settings/principal-permissions`, changes)).data;
  },
};

export function getManagementErrorMessage(error, fallback) {
  return error.response?.data?.message ?? fallback;
}
