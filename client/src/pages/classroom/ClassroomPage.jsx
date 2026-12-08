import { useCallback, useEffect, useMemo, useState } from 'react';
import { Plus, RefreshCw, Save, Trash2 } from 'lucide-react';
import ConfirmDialog from '../../components/common/ConfirmDialog.jsx';
import DataTable from '../../components/common/DataTable.jsx';
import Modal from '../../components/common/Modal.jsx';
import PageIntro from '../../components/common/PageIntro.jsx';
import StatusBadge from '../../components/common/StatusBadge.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { useOptionalSchool } from '../../context/SchoolContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { classroomService, getClassroomError } from '../../services/classroom.service.js';
import { formatDate } from '../../utils/format.js';

const pageSize = 100;
const attendanceStatuses = ['present', 'absent', 'late', 'excused'];
const teacherStatuses = ['present', 'absent', 'late', 'leave'];

function today() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function emptyData() {
  return { items: [], total: 0 };
}

function labelFor(resource) {
  return {
    dashboard: 'Classroom dashboard',
    attendance: 'Student attendance',
    'teacher-attendance': 'Teacher attendance',
    homework: 'Homework',
    exams: 'Examinations',
    marks: 'Marks entry',
    results: 'Student results',
  }[resource] ?? 'Classroom';
}

export default function ClassroomPage({ resource }) {
  const { user } = useAuth();
  const schoolContext = useOptionalSchool();
  const { notify } = useToast();
  const schoolId = schoolContext?.activeSchool?.id ?? user?.school?.id;
  const role = user?.role;
  const isLeader = role === 'admin' || role === 'principal';
  const isEducator = isLeader || role === 'teacher';
  const isStudent = role === 'student';
  const [data, setData] = useState(emptyData);
  const [assignments, setAssignments] = useState([]);
  const [students, setStudents] = useState([]);
  const [exams, setExams] = useState([]);
  const [dashboard, setDashboard] = useState(null);
  const [selectedAssignmentId, setSelectedAssignmentId] = useState('');
  const [selectedExamId, setSelectedExamId] = useState('');
  const [selectedStudentId, setSelectedStudentId] = useState('');
  const [attendanceDate, setAttendanceDate] = useState(today);
  const [sheet, setSheet] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [form, setForm] = useState({});
  const [marksSheet, setMarksSheet] = useState(null);

  const selectedAssignment = useMemo(
    () => assignments.find((assignment) => assignment.id === selectedAssignmentId) ?? assignments[0],
    [assignments, selectedAssignmentId],
  );
  const loadBase = useCallback(async () => {
    if (!schoolId) {
      setLoading(false);
      setError('Sign in to a school account or select an active school.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      if (resource === 'dashboard') {
        setDashboard(await classroomService.dashboard(schoolId));
        return;
      }
      if (resource === 'attendance') {
        if (isStudent) {
          setData(await classroomService.listAttendance(schoolId, { page: 1, pageSize }, true));
          return;
        }
        const available = await classroomService.listAssignments(schoolId);
        setAssignments(available);
        if (available.length) {
          setSelectedAssignmentId((current) => current || available[0].id);
        } else {
          setSheet([]);
        }
        return;
      }
      if (resource === 'teacher-attendance') {
        if (role === 'teacher') {
          setData(await classroomService.listTeacherAttendance(schoolId, { page: 1, pageSize }, true));
        } else {
          const result = await classroomService.teacherAttendanceSheet(schoolId, attendanceDate);
          setSheet(result.map((record) => ({ ...record, status: record.id ? record.status : 'present' })));
        }
        return;
      }
      if (resource === 'homework') {
        const result = await classroomService.listHomework(schoolId, { page: 1, pageSize });
        setData(result);
        if (isEducator) {
          setAssignments(await classroomService.listAssignments(schoolId));
        }
        return;
      }
      if (resource === 'exams' || resource === 'marks') {
        const result = await classroomService.listExams(schoolId, { page: 1, pageSize });
        setExams(result.items);
        setData(result);
        if (isEducator) setAssignments(await classroomService.listAssignments(schoolId));
        return;
      }
      if (resource === 'results') {
        if (isStudent) {
          setData(await classroomService.results(schoolId, { page: 1, pageSize }, true));
        } else {
          const result = await classroomService.listStudents(schoolId, { page: 1, pageSize });
          setStudents(result.items);
          setSelectedStudentId((current) => current || result.items[0]?.id || '');
        }
      }
    } catch (requestError) {
      setError(getClassroomError(requestError, `${labelFor(resource)} could not be loaded.`));
    } finally {
      setLoading(false);
    }
  }, [attendanceDate, isEducator, isStudent, resource, role, schoolId]);

  useEffect(() => {
    loadBase();
  }, [loadBase]);

  const loadAttendanceSheet = useCallback(async () => {
    if (!schoolId || !selectedAssignment || resource !== 'attendance' || isStudent) return;
    setLoading(true);
    setError('');
    try {
      setSheet(await classroomService.attendanceSheet(schoolId, {
        date: attendanceDate,
        classId: selectedAssignment.classId,
        sectionId: selectedAssignment.sectionId,
      }));
    } catch (requestError) {
      setError(getClassroomError(requestError, 'Attendance sheet could not be loaded.'));
    } finally {
      setLoading(false);
    }
  }, [attendanceDate, isStudent, resource, schoolId, selectedAssignment]);

  useEffect(() => {
    loadAttendanceSheet();
  }, [loadAttendanceSheet]);

  const loadTeacherAttendanceSheet = useCallback(async () => {
    if (!schoolId || resource !== 'teacher-attendance' || role === 'teacher') return;
    setLoading(true);
    try {
      setSheet(await classroomService.teacherAttendanceSheet(schoolId, attendanceDate));
    } catch (requestError) {
      setError(getClassroomError(requestError, 'Teacher attendance sheet could not be loaded.'));
    } finally {
      setLoading(false);
    }
  }, [attendanceDate, resource, role, schoolId]);

  useEffect(() => {
    loadTeacherAttendanceSheet();
  }, [loadTeacherAttendanceSheet]);

  const loadMarksSheet = useCallback(async () => {
    if (!schoolId || !selectedExamId || resource !== 'marks') return;
    setLoading(true);
    setError('');
    try {
      const result = await classroomService.marksSheet(schoolId, selectedExamId);
      setMarksSheet({
        ...result,
        items: result.items.map((item) => ({
          ...item,
          marksValue: item.marksObtained === null ? '' : String(item.marksObtained),
        })),
      });
    } catch (requestError) {
      setError(getClassroomError(requestError, 'Marks sheet could not be loaded.'));
      setMarksSheet(null);
    } finally {
      setLoading(false);
    }
  }, [resource, schoolId, selectedExamId]);

  useEffect(() => {
    loadMarksSheet();
  }, [loadMarksSheet]);

  const loadResults = useCallback(async () => {
    if (!schoolId || !selectedStudentId || resource !== 'results' || isStudent) return;
    setLoading(true);
    setError('');
    try {
      setData(await classroomService.results(
        schoolId,
        { studentId: selectedStudentId, page: 1, pageSize },
      ));
    } catch (requestError) {
      setError(getClassroomError(requestError, 'Student results could not be loaded.'));
    } finally {
      setLoading(false);
    }
  }, [isStudent, resource, schoolId, selectedStudentId]);

  useEffect(() => {
    loadResults();
  }, [loadResults]);

  function updateSheetRecord(id, field, value) {
    setSheet((current) => current.map((record) => (
      (record.studentId ?? record.teacherId) === id ? { ...record, [field]: value } : record
    )));
  }

  async function saveAttendance() {
    if (!selectedAssignment) return;
    setSaving(true);
    try {
      await classroomService.saveAttendanceSheet(schoolId, {
        date: attendanceDate,
        classId: selectedAssignment.classId,
        sectionId: selectedAssignment.sectionId,
        records: sheet.map((item) => ({
          studentId: item.studentId,
          status: item.status,
          remarks: item.remarks || null,
        })),
      });
      notify('Student attendance saved.');
      await loadAttendanceSheet();
    } catch (requestError) {
      notify(getClassroomError(requestError, 'Student attendance could not be saved.'), 'error');
    } finally {
      setSaving(false);
    }
  }

  async function saveTeacherAttendance() {
    setSaving(true);
    try {
      await classroomService.saveTeacherAttendanceSheet(schoolId, {
        date: attendanceDate,
        records: sheet.map((item) => ({
          teacherId: item.teacherId,
          status: item.status,
          remarks: item.remarks || null,
        })),
      });
      notify('Teacher attendance saved.');
      await loadTeacherAttendanceSheet();
    } catch (requestError) {
      notify(getClassroomError(requestError, 'Teacher attendance could not be saved.'), 'error');
    } finally {
      setSaving(false);
    }
  }

  async function saveMarks() {
    if (!marksSheet || !selectedExamId) return;
    const records = marksSheet.items.filter((item) => item.marksValue !== '' && item.marksValue !== undefined)
      .map((item) => ({
        studentId: item.studentId,
        marksObtained: Number(item.marksValue),
        remarks: item.remarks || null,
      }));
    if (!records.length) {
      notify('Enter marks for at least one student.', 'error');
      return;
    }
    setSaving(true);
    try {
      await classroomService.saveMarks(schoolId, selectedExamId, records);
      notify('Marks saved successfully.');
      await loadMarksSheet();
    } catch (requestError) {
      notify(getClassroomError(requestError, 'Marks could not be saved.'), 'error');
    } finally {
      setSaving(false);
    }
  }

  async function refresh() {
    await loadBase();
    if (resource === 'attendance') await loadAttendanceSheet();
    if (resource === 'teacher-attendance') await loadTeacherAttendanceSheet();
    if (resource === 'marks') await loadMarksSheet();
    if (resource === 'results') await loadResults();
  }

  function openCreate() {
    setEditing(null);
    setForm({
      title: '',
      description: '',
      dueDate: today(),
      attachmentUrl: '',
      assignmentId: selectedAssignment?.id ?? '',
      academicSessionId: selectedAssignment?.academicSessionId ?? '',
      classId: selectedAssignment?.classId ?? '',
      subjectId: selectedAssignment?.subjectId ?? '',
      name: '',
      examDate: today(),
      maximumMarks: '100',
    });
    setModalOpen(true);
  }

  function openEdit(item) {
    const assignment = assignments.find((candidate) => (
      candidate.classId === item.classId
      && candidate.subjectId === item.subjectId
      && (resource === 'exams'
        ? candidate.academicSessionId === item.academicSessionId
        : candidate.sectionId === item.sectionId)
      && (isLeader || candidate.teacherId === user.id)
    ));
    setEditing(item);
    setForm({
      title: item.title,
      description: item.description ?? '',
      dueDate: item.dueDate,
      attachmentUrl: item.attachmentUrl ?? '',
      assignmentId: assignment?.id ?? '',
      academicSessionId: item.academicSessionId,
      classId: item.classId,
      subjectId: item.subjectId,
      name: item.name,
      examDate: item.examDate,
      maximumMarks: String(item.maximumMarks),
    });
    setModalOpen(true);
  }

  function setAssignment(assignmentId) {
    const assignment = assignments.find((item) => item.id === assignmentId);
    setForm((current) => ({
      ...current,
      assignmentId,
      academicSessionId: assignment?.academicSessionId ?? current.academicSessionId,
      classId: assignment?.classId ?? current.classId,
      sectionId: assignment?.sectionId ?? current.sectionId,
      subjectId: assignment?.subjectId ?? current.subjectId,
      teacherId: assignment?.teacherId ?? current.teacherId,
    }));
  }

  async function submitForm(event) {
    event.preventDefault();
    setSaving(true);
    try {
      if (resource === 'homework') {
        const assignment = assignments.find((item) => item.id === form.assignmentId);
        if (!assignment) throw new Error('Choose an assigned class, section, and subject.');
        const payload = {
          title: form.title,
          description: form.description || null,
          dueDate: form.dueDate,
          attachmentUrl: form.attachmentUrl || null,
          classId: assignment.classId,
          sectionId: assignment.sectionId,
          subjectId: assignment.subjectId,
          teacherId: assignment.teacherId,
        };
        if (editing) await classroomService.updateHomework(schoolId, editing.id, payload);
        else await classroomService.createHomework(schoolId, payload);
      } else {
        const payload = {
          academicSessionId: form.academicSessionId,
          classId: form.classId,
          subjectId: form.subjectId,
          name: form.name,
          examDate: form.examDate,
          maximumMarks: Number(form.maximumMarks),
        };
        if (editing) await classroomService.updateExam(schoolId, editing.id, payload);
        else await classroomService.createExam(schoolId, payload);
      }
      notify(`${resource === 'homework' ? 'Homework' : 'Exam'} ${editing ? 'updated' : 'created'}.`);
      setModalOpen(false);
      await loadBase();
    } catch (requestError) {
      setError(getClassroomError(requestError, 'The record could not be saved.'));
    } finally {
      setSaving(false);
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    setSaving(true);
    try {
      if (resource === 'homework') await classroomService.deleteHomework(schoolId, deleteTarget.id);
      else await classroomService.deleteExam(schoolId, deleteTarget.id);
      setDeleteTarget(null);
      notify('Record deleted.');
      await loadBase();
    } catch (requestError) {
      notify(getClassroomError(requestError, 'Record could not be deleted.'), 'error');
    } finally {
      setSaving(false);
    }
  }

  if (resource === 'dashboard') {
    return (
      <section className="page-section">
        <PageIntro eyebrow="CLASSROOM OPERATIONS" title={labelFor(resource)} description="Live attendance, homework and examination activity for your school." action={<button className="button button-secondary" onClick={refresh}><RefreshCw size={16} /> Refresh</button>} />
        {error && <div className="inline-error" role="alert">{error}</div>}
        {loading && <div className="panel empty-state">Loading classroom summary…</div>}
        {dashboard && (
          <div className="classroom-dashboard-grid">
            {Object.entries(dashboard).filter(([key, value]) => key !== 'role' && typeof value !== 'object').map(([key, value]) => (
              <article className="panel classroom-stat" key={key}>
                <span>{key.replaceAll(/([A-Z])/g, ' $1')}</span><strong>{value}</strong>
              </article>
            ))}
            {dashboard.todayAttendance && (
              <article className="panel classroom-stat">
                <span>Today's student attendance</span>
                <strong>{dashboard.todayAttendance.present ?? 0} present / {dashboard.todayAttendance.total ?? 0} marked</strong>
              </article>
            )}
            {dashboard.studentAttendanceToday && (
              <article className="panel classroom-stat">
                <span>Today's attendance overview</span>
                <strong>{dashboard.studentAttendanceToday.present} present · {dashboard.studentAttendanceToday.absent} absent · {dashboard.studentAttendanceToday.late} late</strong>
              </article>
            )}
            {dashboard.attendance && (
              <article className="panel classroom-stat">
                <span>My attendance</span>
                <strong>{dashboard.attendance.present} present · {dashboard.attendance.total} records</strong>
              </article>
            )}
            {dashboard.teacherAttendanceToday && (
              <article className="panel classroom-stat">
                <span>Today's teacher attendance</span>
                <strong>{dashboard.teacherAttendanceToday.present} present · {dashboard.teacherAttendanceToday.absent} absent · {dashboard.teacherAttendanceToday.marked} marked</strong>
              </article>
            )}
          </div>
        )}
        {Array.isArray(dashboard?.upcomingExams) && <DataTable columns={[
          { key: 'name', label: 'Upcoming exam' }, { key: 'exam_date', label: 'Date', render: (row) => formatDate(row.exam_date) },
          { key: 'class_name', label: 'Class' }, { key: 'subject_name', label: 'Subject' },
        ]} rows={dashboard.upcomingExams} />}
        {Array.isArray(dashboard?.upcomingHomework) && <DataTable columns={[
          { key: 'title', label: 'Upcoming homework' }, { key: 'due_date', label: 'Due date', render: (row) => formatDate(row.due_date) },
          { key: 'class_name', label: 'Class' }, { key: 'section_name', label: 'Section' },
        ]} rows={dashboard.upcomingHomework} />}
      </section>
    );
  }

  if (resource === 'attendance') {
    if (isStudent) {
      return (
        <section className="page-section">
          <PageIntro eyebrow="MY SCHOOL RECORDS" title={labelFor(resource)} description="Review your attendance by date and class." action={<button className="button button-secondary" onClick={refresh}><RefreshCw size={16} /> Refresh</button>} />
          {error && <div className="inline-error" role="alert">{error}</div>}
          <div className="panel list-panel"><DataTable loading={loading} rows={data.items} columns={[
            { key: 'attendanceDate', label: 'Date', render: (row) => formatDate(row.attendanceDate) },
            { key: 'className', label: 'Class' }, { key: 'sectionName', label: 'Section' },
            { key: 'status', label: 'Status', render: (row) => <StatusBadge active={row.status === 'present'}>{row.status}</StatusBadge> },
            { key: 'remarks', label: 'Remarks' },
          ]} /></div>
        </section>
      );
    }
    return (
      <section className="page-section">
        <PageIntro eyebrow="CLASSROOM OPERATIONS" title={labelFor(resource)} description="Mark a complete daily attendance sheet for a section you are assigned to." action={<button className="button button-secondary" onClick={refresh}><RefreshCw size={16} /> Refresh</button>} />
        {error && <div className="inline-error" role="alert">{error}</div>}
        <div className="panel list-panel">
          <div className="list-toolbar">
            <label className="filter-field"><span>Class / subject / section</span>
              <select value={selectedAssignment?.id ?? ''} onChange={(event) => setSelectedAssignmentId(event.target.value)}>
                {assignments.map((item) => <option key={item.id} value={item.id}>{item.className} · {item.sectionName} · {item.subjectName}</option>)}
              </select>
            </label>
            <label className="filter-field"><span>Attendance date</span><input type="date" value={attendanceDate} onChange={(event) => setAttendanceDate(event.target.value)} /></label>
            <button type="button" className="button button-primary" disabled={saving || !sheet.length || !selectedAssignment} onClick={saveAttendance}><Save size={16} /> Save attendance</button>
          </div>
          {!assignments.length && !loading && <div className="inline-error" role="status">No teacher-subject assignments are available for this account.</div>}
          <DataTable loading={loading} rows={sheet} emptyTitle="No active students in this section" emptyDescription="Choose a class section with active enrollments." columns={[
            { key: 'studentName', label: 'Student', render: (row) => <div className="table-person"><strong>{row.studentName}</strong><span>{row.admissionNumber}</span></div> },
            { key: 'status', label: 'Attendance', render: (row) => <select value={row.status} onChange={(event) => updateSheetRecord(row.studentId, 'status', event.target.value)}>{attendanceStatuses.map((status) => <option key={status} value={status}>{status}</option>)}</select> },
            { key: 'remarks', label: 'Remarks', render: (row) => <input value={row.remarks ?? ''} maxLength={500} onChange={(event) => updateSheetRecord(row.studentId, 'remarks', event.target.value)} aria-label={`Remarks for ${row.studentName}`} /> },
          ]} />
        </div>
      </section>
    );
  }

  if (resource === 'teacher-attendance') {
    if (role === 'teacher') {
      return (
        <section className="page-section">
          <PageIntro eyebrow="MY SCHOOL RECORDS" title="My teacher attendance" description="Review attendance recorded for your account." action={<button className="button button-secondary" onClick={refresh}><RefreshCw size={16} /> Refresh</button>} />
          <div className="panel list-panel"><DataTable loading={loading} rows={data.items} columns={[
            { key: 'attendanceDate', label: 'Date', render: (row) => formatDate(row.attendanceDate) },
            { key: 'status', label: 'Status', render: (row) => <StatusBadge active={row.status === 'present'}>{row.status}</StatusBadge> },
            { key: 'remarks', label: 'Remarks' },
          ]} /></div>
        </section>
      );
    }
    return (
      <section className="page-section">
        <PageIntro eyebrow="SCHOOL MONITORING" title={labelFor(resource)} description="Mark and review daily teacher attendance." action={<button className="button button-secondary" onClick={refresh}><RefreshCw size={16} /> Refresh</button>} />
        <div className="panel list-panel">
          <div className="list-toolbar">
            <label className="filter-field"><span>Attendance date</span><input type="date" value={attendanceDate} onChange={(event) => setAttendanceDate(event.target.value)} /></label>
            <button type="button" className="button button-primary" disabled={saving || !sheet.length} onClick={saveTeacherAttendance}><Save size={16} /> Save teacher attendance</button>
          </div>
          {error && <div className="inline-error" role="alert">{error}</div>}
          <DataTable loading={loading} rows={sheet} columns={[
            { key: 'teacherName', label: 'Teacher', render: (row) => <div className="table-person"><strong>{row.teacherName}</strong><span>{row.employeeId}</span></div> },
            { key: 'status', label: 'Attendance', render: (row) => <select value={row.status} onChange={(event) => updateSheetRecord(row.teacherId, 'status', event.target.value)}>{teacherStatuses.map((status) => <option key={status} value={status}>{status}</option>)}</select> },
            { key: 'remarks', label: 'Remarks', render: (row) => <input value={row.remarks ?? ''} onChange={(event) => updateSheetRecord(row.teacherId, 'remarks', event.target.value)} aria-label={`Remarks for ${row.teacherName}`} /> },
          ]} />
        </div>
      </section>
    );
  }

  if (resource === 'homework' || resource === 'exams') {
    const isHomework = resource === 'homework';
    const rows = data.items;
    const columns = isHomework
      ? [
        { key: 'title', label: 'Homework', render: (row) => <div className="table-person"><strong>{row.title}</strong><span>{row.subjectName} · {row.teacherName}</span></div> },
        { key: 'className', label: 'Class' }, { key: 'sectionName', label: 'Section' },
        { key: 'dueDate', label: 'Due date', render: (row) => formatDate(row.dueDate) },
        { key: 'attachmentUrl', label: 'Attachment', render: (row) => row.attachmentUrl ? <a href={row.attachmentUrl} target="_blank" rel="noreferrer">Open</a> : '—' },
      ]
      : [
        { key: 'name', label: 'Examination', render: (row) => <div className="table-person"><strong>{row.name}</strong><span>{row.subjectName} · {row.sessionName}</span></div> },
        { key: 'className', label: 'Class' }, { key: 'examDate', label: 'Exam date', render: (row) => formatDate(row.examDate) },
        { key: 'maximumMarks', label: 'Maximum marks' }, { key: 'marksEntered', label: 'Marks entered' },
      ];
    if (isEducator) {
      columns.push({
        key: 'actions',
        label: 'Actions',
        render: (row) => (
          <div className="table-actions">
            {(isLeader || (isHomework ? row.teacherId : row.createdBy) === user.id) && (
              <>
                <button type="button" className="button button-quiet" onClick={() => openEdit(row)}>Edit</button>
                <button type="button" className="button button-quiet button-text-danger" onClick={() => setDeleteTarget(row)}><Trash2 size={15} /> Delete</button>
              </>
            )}
          </div>
        ),
      });
    }
    return (
      <section className="page-section">
        <PageIntro eyebrow="CLASSROOM OPERATIONS" title={labelFor(resource)} description={isHomework ? 'Create and manage homework for assigned classes and subjects.' : 'Schedule exams, maintain maximum marks and enter student results.'} action={(
          <div className="page-intro-actions">
            <button className="button button-secondary" onClick={refresh} disabled={loading}><RefreshCw size={16} /> Refresh</button>
            {isEducator && <button className="button button-primary" onClick={openCreate}><Plus size={16} /> {isHomework ? 'Add homework' : 'Schedule exam'}</button>}
          </div>
        )} />
        {error && <div className="inline-error" role="alert">{error}</div>}
        <div className="panel list-panel"><DataTable loading={loading} rows={rows} columns={columns} emptyTitle={`No ${isHomework ? 'homework' : 'exams'} found`} emptyDescription="Records for your school will appear here." /></div>
        <Modal open={modalOpen} title={`${editing ? 'Edit' : 'Create'} ${isHomework ? 'homework' : 'exam'}`} onClose={() => !saving && setModalOpen(false)}>
          <form className="modal-form" onSubmit={submitForm}>
            {isHomework ? (
              <>
                <label className="field"><span>Class, section and subject</span><select required value={form.assignmentId ?? ''} onChange={(event) => setAssignment(event.target.value)}><option value="">Select assignment</option>{assignments.filter((item) => isLeader || item.teacherId === user.id).map((item) => <option key={item.id} value={item.id}>{item.className} · {item.sectionName} · {item.subjectName}</option>)}</select></label>
                <label className="field"><span>Title</span><input required maxLength={160} value={form.title ?? ''} onChange={(event) => setForm((current) => ({ ...current, title: event.target.value }))} /></label>
                <label className="field"><span>Description</span><textarea maxLength={5000} value={form.description ?? ''} onChange={(event) => setForm((current) => ({ ...current, description: event.target.value }))} /></label>
                <div className="form-grid">
                  <label className="field"><span>Due date</span><input type="date" required value={form.dueDate ?? ''} onChange={(event) => setForm((current) => ({ ...current, dueDate: event.target.value }))} /></label>
                  <label className="field"><span>Attachment URL (optional)</span><input type="url" value={form.attachmentUrl ?? ''} onChange={(event) => setForm((current) => ({ ...current, attachmentUrl: event.target.value }))} /></label>
                </div>
              </>
            ) : (
              <>
                <label className="field"><span>Class and subject assignment</span><select required value={form.assignmentId ?? ''} onChange={(event) => setAssignment(event.target.value)}><option value="">Select assignment</option>{assignments.filter((item) => isLeader || item.teacherId === user.id).map((item) => <option key={item.id} value={item.id}>{item.sessionName} · {item.className} · {item.subjectName}</option>)}</select></label>
                <label className="field"><span>Exam name</span><input required maxLength={160} value={form.name ?? ''} onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))} /></label>
                <div className="form-grid">
                  <label className="field"><span>Exam date</span><input type="date" required value={form.examDate ?? ''} onChange={(event) => setForm((current) => ({ ...current, examDate: event.target.value }))} /></label>
                  <label className="field"><span>Maximum marks</span><input type="number" min="0.01" step="0.01" required value={form.maximumMarks ?? ''} onChange={(event) => setForm((current) => ({ ...current, maximumMarks: event.target.value }))} /></label>
                </div>
              </>
            )}
            {error && <div className="inline-error" role="alert">{error}</div>}
            <div className="modal-actions"><button type="button" className="button button-secondary" onClick={() => setModalOpen(false)} disabled={saving}>Cancel</button><button type="submit" className="button button-primary" disabled={saving}>{saving ? 'Saving…' : 'Save'}</button></div>
          </form>
        </Modal>
        <ConfirmDialog open={Boolean(deleteTarget)} title={`Delete ${isHomework ? 'homework' : 'exam'}?`} description={isHomework ? 'This will permanently remove this homework record.' : 'An exam with recorded marks cannot be deleted.'} confirmLabel="Delete" onConfirm={confirmDelete} onCancel={() => !saving && setDeleteTarget(null)} busy={saving} />
      </section>
    );
  }

  if (resource === 'marks') {
    return (
      <section className="page-section">
        <PageIntro eyebrow="ASSESSMENT" title={labelFor(resource)} description="Enter marks for actively enrolled students. Values above the exam maximum are rejected." action={<button className="button button-secondary" onClick={refresh}><RefreshCw size={16} /> Refresh</button>} />
        {error && <div className="inline-error" role="alert">{error}</div>}
        <div className="panel list-panel">
          <div className="list-toolbar">
            <label className="filter-field"><span>Exam</span><select value={selectedExamId} onChange={(event) => setSelectedExamId(event.target.value)}><option value="">Select exam</option>{exams.map((exam) => <option key={exam.id} value={exam.id}>{exam.name} · {exam.className} · {exam.subjectName}</option>)}</select></label>
            {marksSheet?.exam && <span>Maximum: <strong>{marksSheet.exam.maximumMarks}</strong></span>}
            <button className="button button-primary" disabled={!marksSheet || saving} onClick={saveMarks}><Save size={16} /> Save marks</button>
          </div>
          <DataTable loading={loading} rows={marksSheet?.items ?? []} columns={[
            { key: 'studentName', label: 'Student', render: (row) => <div className="table-person"><strong>{row.studentName}</strong><span>{row.admissionNumber} · {row.sectionName}</span></div> },
            { key: 'marksValue', label: 'Marks', render: (row) => <input type="number" min="0" max={marksSheet?.exam.maximumMarks} step="0.01" value={row.marksValue} onChange={(event) => setMarksSheet((current) => ({ ...current, items: current.items.map((item) => item.studentId === row.studentId ? { ...item, marksValue: event.target.value } : item) }))} aria-label={`Marks for ${row.studentName}`} /> },
            { key: 'remarks', label: 'Remarks', render: (row) => <input value={row.remarks ?? ''} maxLength={500} onChange={(event) => setMarksSheet((current) => ({ ...current, items: current.items.map((item) => item.studentId === row.studentId ? { ...item, remarks: event.target.value } : item) }))} aria-label={`Remarks for ${row.studentName}`} /> },
          ]} emptyTitle="No students for this exam" emptyDescription="Enroll students in this exam's class and session first." />
        </div>
      </section>
    );
  }

  if (resource === 'results') {
    const rows = data.items;
    return (
      <section className="page-section">
        <PageIntro eyebrow={isStudent ? 'MY SCHOOL RECORDS' : 'SCHOOL MONITORING'} title={labelFor(resource)} description={isStudent ? 'View exam marks and calculated percentages.' : 'Review examination results for an enrolled student.'} action={<button className="button button-secondary" onClick={refresh}><RefreshCw size={16} /> Refresh</button>} />
        {!isStudent && (
          <div className="panel list-toolbar">
            <label className="filter-field"><span>Student</span><select value={selectedStudentId} onChange={(event) => setSelectedStudentId(event.target.value)}><option value="">Select student</option>{students.map((student) => <option key={student.id} value={student.id}>{student.fullName} · {student.admissionNumber}{student.className ? ` · ${student.className} ${student.sectionName}` : ''}</option>)}</select></label>
          </div>
        )}
        {error && <div className="inline-error" role="alert">{error}</div>}
        <div className="panel list-panel"><DataTable loading={loading} rows={rows} columns={[
          { key: 'examName', label: 'Examination', render: (row) => <div className="table-person"><strong>{row.examName}</strong><span>{row.subjectName} · {row.sessionName}</span></div> },
          { key: 'className', label: 'Class' }, { key: 'examDate', label: 'Date', render: (row) => formatDate(row.examDate) },
          { key: 'marksObtained', label: 'Marks', render: (row) => row.marksObtained === null ? 'Pending' : `${row.marksObtained} / ${row.maximumMarks}` },
          { key: 'percentage', label: 'Result', render: (row) => row.percentage === null ? '—' : `${row.percentage}%` },
          { key: 'remarks', label: 'Remarks' },
        ]} emptyTitle="No results available" emptyDescription="Results appear after an exam is scheduled and marks are entered." /></div>
      </section>
    );
  }

  return <section className="page-section"><PageIntro eyebrow="CLASSROOM OPERATIONS" title={labelFor(resource)} description="This classroom feature is not available for this account." /></section>;
}
