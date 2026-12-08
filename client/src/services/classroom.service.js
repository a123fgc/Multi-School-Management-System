import api from './api.js';

function base(schoolId) {
  return `/schools/${schoolId}/classroom`;
}

export const classroomService = {
  async listAssignments(schoolId) {
    return (await api.get(`${base(schoolId)}/assignments`)).data.items;
  },
  async listStudents(schoolId, params = {}) {
    return (await api.get(`${base(schoolId)}/students`, { params })).data;
  },
  async dashboard(schoolId) {
    return (await api.get(`${base(schoolId)}/dashboard`)).data;
  },
  async listAttendance(schoolId, params = {}, mine = false) {
    return (await api.get(`${base(schoolId)}/attendance${mine ? '/me' : ''}`, { params })).data;
  },
  async attendanceSheet(schoolId, params) {
    return (await api.get(`${base(schoolId)}/attendance/sheet`, { params })).data.items;
  },
  async saveAttendanceSheet(schoolId, input) {
    return (await api.put(`${base(schoolId)}/attendance/sheet`, input)).data.items;
  },
  async listTeacherAttendance(schoolId, params = {}, mine = false) {
    return (await api.get(`${base(schoolId)}/teacher-attendance${mine ? '/me' : ''}`, { params })).data;
  },
  async teacherAttendanceSheet(schoolId, date) {
    return (await api.get(`${base(schoolId)}/teacher-attendance/sheet`, { params: { date } })).data.items;
  },
  async saveTeacherAttendanceSheet(schoolId, input) {
    return (await api.put(`${base(schoolId)}/teacher-attendance/sheet`, input)).data.items;
  },
  async listHomework(schoolId, params = {}) {
    return (await api.get(`${base(schoolId)}/homework`, { params })).data;
  },
  async createHomework(schoolId, input) {
    return (await api.post(`${base(schoolId)}/homework`, input)).data;
  },
  async updateHomework(schoolId, id, input) {
    return (await api.patch(`${base(schoolId)}/homework/${id}`, input)).data;
  },
  async deleteHomework(schoolId, id) {
    return (await api.delete(`${base(schoolId)}/homework/${id}`)).data;
  },
  async listExams(schoolId, params = {}) {
    return (await api.get(`${base(schoolId)}/exams`, { params })).data;
  },
  async createExam(schoolId, input) {
    return (await api.post(`${base(schoolId)}/exams`, input)).data;
  },
  async updateExam(schoolId, id, input) {
    return (await api.patch(`${base(schoolId)}/exams/${id}`, input)).data;
  },
  async deleteExam(schoolId, id) {
    return (await api.delete(`${base(schoolId)}/exams/${id}`)).data;
  },
  async marksSheet(schoolId, examId) {
    return (await api.get(`${base(schoolId)}/marks/sheet`, { params: { examId } })).data;
  },
  async saveMarks(schoolId, examId, records) {
    return (await api.put(`${base(schoolId)}/exams/${examId}/marks`, { records })).data;
  },
  async results(schoolId, params = {}, mine = false) {
    return (await api.get(`${base(schoolId)}/results${mine ? '/me' : ''}`, { params })).data;
  },
};

export function getClassroomError(error, fallback) {
  return error.response?.data?.message ?? fallback;
}
