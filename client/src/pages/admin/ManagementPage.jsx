import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Edit3, KeyRound, Plus, RefreshCw, ShieldCheck, ShieldOff, Trash2 } from 'lucide-react';
import ConfirmDialog from '../../components/common/ConfirmDialog.jsx';
import DataTable from '../../components/common/DataTable.jsx';
import Modal from '../../components/common/Modal.jsx';
import PageIntro from '../../components/common/PageIntro.jsx';
import Pagination from '../../components/common/Pagination.jsx';
import StatusBadge from '../../components/common/StatusBadge.jsx';
import { useSchool } from '../../context/SchoolContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { getManagementErrorMessage, schoolManagementService } from '../../services/schoolManagement.service.js';
import { authService } from '../../services/auth.service.js';
import { formatDate } from '../../utils/format.js';

const pageSize = 20;
const weekDays = [
  { value: 1, label: 'Monday' },
  { value: 2, label: 'Tuesday' },
  { value: 3, label: 'Wednesday' },
  { value: 4, label: 'Thursday' },
  { value: 5, label: 'Friday' },
  { value: 6, label: 'Saturday' },
  { value: 7, label: 'Sunday' },
];

const specs = {
  principals: {
    title: 'Principals',
    description: 'Manage principal accounts and their school profiles.',
    createLabel: 'Add principal',
    empty: 'Create a principal account for this school.',
    createFields: [
      { key: 'fullName', label: 'Full name', required: true },
      { key: 'email', label: 'Email', type: 'email', required: true },
      { key: 'password', label: 'Temporary password', type: 'password', required: true, createOnly: true },
      { key: 'title', label: 'Title' },
      { key: 'phone', label: 'Phone' },
    ],
    editFields: [
      { key: 'fullName', label: 'Full name', required: true },
      { key: 'email', label: 'Email', type: 'email', required: true },
      { key: 'title', label: 'Title' },
      { key: 'phone', label: 'Phone' },
    ],
    columns: [
      ['fullName', 'Principal'], ['email', 'Email'], ['title', 'Title'], ['phone', 'Phone'],
    ],
  },
  teachers: {
    title: 'Teachers',
    description: 'Create teacher profiles, manage employment details and activate accounts.',
    createLabel: 'Add teacher',
    empty: 'Create a teacher account for this school.',
    createFields: [
      { key: 'fullName', label: 'Full name', required: true },
      { key: 'email', label: 'Email', type: 'email', required: true },
      { key: 'password', label: 'Temporary password', type: 'password', required: true, createOnly: true },
      { key: 'phone', label: 'Phone' },
      { key: 'qualification', label: 'Qualification' },
      { key: 'dateOfJoining', label: 'Date of joining', type: 'date' },
    ],
    editFields: [
      { key: 'fullName', label: 'Full name', required: true },
      { key: 'email', label: 'Email', type: 'email', required: true },
      { key: 'phone', label: 'Phone' },
      { key: 'qualification', label: 'Qualification' },
      { key: 'dateOfJoining', label: 'Date of joining', type: 'date' },
    ],
    columns: [
      ['fullName', 'Teacher'], ['employeeId', 'Employee ID'], ['email', 'Email'],
      ['qualification', 'Qualification'], ['dateOfJoining', 'Joined'],
    ],
  },
  students: {
    title: 'Students',
    description: 'Manage student profiles, admissions and activation. New students are enrolled in the current session.',
    createLabel: 'Admit student',
    empty: 'Admit the first student to this school.',
    dependencies: ['sessions', 'classes', 'sections'],
    createFields: [
      { key: 'fullName', label: 'Full name', required: true },
      { key: 'email', label: 'Email', type: 'email', required: true },
      { key: 'password', label: 'Temporary password', type: 'password', required: true, createOnly: true },
      { key: 'dateOfBirth', label: 'Date of birth', type: 'date' },
      { key: 'guardianName', label: 'Guardian name' },
      { key: 'guardianPhone', label: 'Guardian phone' },
      { key: 'address', label: 'Address', type: 'textarea' },
      { key: 'classId', label: 'Class', type: 'select', options: 'currentClasses', required: true, createOnly: true },
      { key: 'sectionId', label: 'Section', type: 'select', options: 'sectionsForClass', required: true, createOnly: true },
    ],
    editFields: [
      { key: 'fullName', label: 'Full name', required: true },
      { key: 'email', label: 'Email', type: 'email', required: true },
      { key: 'dateOfBirth', label: 'Date of birth', type: 'date' },
      { key: 'guardianName', label: 'Guardian name' },
      { key: 'guardianPhone', label: 'Guardian phone' },
      { key: 'address', label: 'Address', type: 'textarea' },
    ],
    columns: [
      ['fullName', 'Student'], ['admissionNumber', 'Admission No.'], ['email', 'Email'],
      ['guardianName', 'Guardian'], ['createdAt', 'Admitted'],
    ],
  },
  sessions: {
    title: 'Academic sessions',
    description: 'Create school years and choose the one current session. Only one session can be current.',
    createLabel: 'Add session',
    empty: 'Create an academic session to start organizing classes.',
    createFields: [
      { key: 'name', label: 'Session name', required: true, placeholder: '2026–2027' },
      { key: 'startDate', label: 'Start date', type: 'date', required: true },
      { key: 'endDate', label: 'End date', type: 'date', required: true },
      { key: 'isCurrent', label: 'Set as current session', type: 'checkbox' },
    ],
    editFields: [
      { key: 'name', label: 'Session name', required: true },
      { key: 'startDate', label: 'Start date', type: 'date', required: true },
      { key: 'endDate', label: 'End date', type: 'date', required: true },
      { key: 'isCurrent', label: 'Current session', type: 'checkbox' },
    ],
    columns: [
      ['name', 'Session'], ['startDate', 'Starts'], ['endDate', 'Ends'],
      ['isCurrent', 'Status'],
    ],
  },
  classes: {
    title: 'Classes',
    description: 'Organize classes within an academic session.',
    createLabel: 'Add class',
    empty: 'Add a class to an academic session.',
    dependencies: ['sessions'],
    createFields: [
      { key: 'academicSessionId', label: 'Academic session', type: 'select', options: 'sessions', required: true },
      { key: 'name', label: 'Class name', required: true },
      { key: 'description', label: 'Description', type: 'textarea' },
    ],
    editFields: [
      { key: 'name', label: 'Class name', required: true },
      { key: 'description', label: 'Description', type: 'textarea' },
    ],
    columns: [
      ['name', 'Class'], ['sessionName', 'Academic session'],
      ['sectionCount', 'Sections'], ['studentCount', 'Active students'],
    ],
  },
  sections: {
    title: 'Sections',
    description: 'Create sections under classes and optionally set their enrollment capacity.',
    createLabel: 'Add section',
    empty: 'Add a section to a class.',
    dependencies: ['classes'],
    createFields: [
      { key: 'classId', label: 'Class', type: 'select', options: 'classes', required: true },
      { key: 'name', label: 'Section name', required: true },
      { key: 'capacity', label: 'Capacity (optional)', type: 'number', min: 1 },
    ],
    editFields: [
      { key: 'name', label: 'Section name', required: true },
      { key: 'capacity', label: 'Capacity (optional)', type: 'number', min: 1 },
    ],
    columns: [
      ['name', 'Section'], ['className', 'Class'], ['sessionName', 'Session'],
      ['enrolledCount', 'Active students'], ['capacity', 'Capacity'],
    ],
  },
  subjects: {
    title: 'Subjects',
    description: 'Maintain the school subject catalogue.',
    createLabel: 'Add subject',
    empty: 'Add the subjects taught at this school.',
    createFields: [
      { key: 'name', label: 'Subject name', required: true },
      { key: 'subjectCode', label: 'Subject code', required: true },
      { key: 'description', label: 'Description', type: 'textarea' },
    ],
    editFields: [
      { key: 'name', label: 'Subject name', required: true },
      { key: 'subjectCode', label: 'Subject code', required: true },
      { key: 'description', label: 'Description', type: 'textarea' },
    ],
    columns: [
      ['name', 'Subject'], ['subjectCode', 'Code'], ['description', 'Description'],
      ['assignmentCount', 'Teacher assignments'],
    ],
  },
  assignments: {
    title: 'Teacher-subject assignments',
    description: 'Assign teachers to subjects, classes and sections.',
    createLabel: 'Assign teacher',
    empty: 'Assign a teacher to a subject and class section.',
    dependencies: ['teachers', 'subjects', 'classes', 'sections'],
    createFields: [
      { key: 'teacherId', label: 'Teacher', type: 'select', options: 'teachers', required: true },
      { key: 'subjectId', label: 'Subject', type: 'select', options: 'subjects', required: true },
      { key: 'classId', label: 'Class', type: 'select', options: 'classes', required: true },
      { key: 'sectionId', label: 'Section', type: 'select', options: 'sectionsForClass', required: true },
    ],
    editFields: [],
    columns: [
      ['teacherName', 'Teacher'], ['employeeId', 'Employee ID'], ['subjectName', 'Subject'],
      ['className', 'Class'], ['sectionName', 'Section'],
    ],
  },
  timetable: {
    title: 'Timetable',
    description: 'Schedule assigned teachers and subjects without overlapping section or teacher periods.',
    createLabel: 'Add period',
    empty: 'Add a timetable period for an assigned teacher and subject.',
    dependencies: ['sessions', 'classes', 'sections', 'subjects', 'teachers'],
    createFields: [
      { key: 'academicSessionId', label: 'Academic session', type: 'select', options: 'sessions', required: true },
      { key: 'classId', label: 'Class', type: 'select', options: 'classesForSession', required: true },
      { key: 'sectionId', label: 'Section', type: 'select', options: 'sectionsForClass', required: true },
      { key: 'subjectId', label: 'Subject', type: 'select', options: 'subjects', required: true },
      { key: 'teacherId', label: 'Teacher', type: 'select', options: 'teachers', required: true },
      {
        key: 'dayOfWeek',
        label: 'Day',
        type: 'select',
        required: true,
        choices: [
          { value: '1', label: 'Monday' }, { value: '2', label: 'Tuesday' },
          { value: '3', label: 'Wednesday' }, { value: '4', label: 'Thursday' },
          { value: '5', label: 'Friday' }, { value: '6', label: 'Saturday' },
          { value: '7', label: 'Sunday' },
        ],
      },
      { key: 'startsAt', label: 'Starts at', type: 'time', required: true },
      { key: 'endsAt', label: 'Ends at', type: 'time', required: true },
      { key: 'room', label: 'Room' },
    ],
    editFields: [
      { key: 'academicSessionId', label: 'Academic session', type: 'select', options: 'sessions', required: true },
      { key: 'classId', label: 'Class', type: 'select', options: 'classesForSession', required: true },
      { key: 'sectionId', label: 'Section', type: 'select', options: 'sectionsForClass', required: true },
      { key: 'subjectId', label: 'Subject', type: 'select', options: 'subjects', required: true },
      { key: 'teacherId', label: 'Teacher', type: 'select', options: 'teachers', required: true },
      {
        key: 'dayOfWeek',
        label: 'Day',
        type: 'select',
        required: true,
        choices: [
          { value: '1', label: 'Monday' }, { value: '2', label: 'Tuesday' },
          { value: '3', label: 'Wednesday' }, { value: '4', label: 'Thursday' },
          { value: '5', label: 'Friday' }, { value: '6', label: 'Saturday' },
          { value: '7', label: 'Sunday' },
        ],
      },
      { key: 'startsAt', label: 'Starts at', type: 'time', required: true },
      { key: 'endsAt', label: 'Ends at', type: 'time', required: true },
      { key: 'room', label: 'Room' },
    ],
    columns: [
      ['dayOfWeek', 'Day'], ['startsAt', 'Starts'], ['endsAt', 'Ends'],
      ['className', 'Class'], ['sectionName', 'Section'], ['subjectName', 'Subject'],
      ['teacherName', 'Teacher'], ['room', 'Room'],
    ],
  },
  enrollments: {
    title: 'Student enrollments',
    description: 'Review and manage student enrollment status and class placements.',
    createLabel: 'Enroll student',
    empty: 'Student enrollments for this school will appear here.',
    dependencies: ['students', 'sessions', 'classes', 'sections'],
    createFields: [
      { key: 'studentId', label: 'Student', type: 'select', options: 'students', required: true },
      { key: 'academicSessionId', label: 'Academic session', type: 'select', options: 'sessions', required: true },
      { key: 'classId', label: 'Class', type: 'select', options: 'classesForSession', required: true },
      { key: 'sectionId', label: 'Section', type: 'select', options: 'sectionsForClass', required: true },
    ],
    editFields: [
      {
        key: 'status',
        label: 'Enrollment status',
        type: 'select',
        required: true,
        choices: ['active', 'transferred', 'graduated', 'withdrawn'],
      },
    ],
    columns: [
      ['studentName', 'Student'], ['admissionNumber', 'Admission No.'], ['sessionName', 'Session'],
      ['className', 'Class'], ['sectionName', 'Section'], ['status', 'Status'],
    ],
  },
};

function emptyValues(fields) {
  return Object.fromEntries(fields.map(({ key, type }) => [key, type === 'checkbox' ? false : '']));
}

function displayOption(resource, item) {
  if (resource === 'teachers') return `${item.fullName} · ${item.employeeId}`;
  if (resource === 'students') return `${item.fullName} · ${item.admissionNumber}`;
  if (resource === 'classes') return `${item.sessionName ? `${item.sessionName} · ` : ''}${item.name}`;
  if (resource === 'sections') return `${item.className} · ${item.name}`;
  return item.name ?? item.fullName ?? item.subjectCode ?? item.id;
}

export default function ManagementPage({ resource }) {
  const config = specs[resource];
  const { activeSchool } = useSchool();
  const { notify } = useToast();
  const schoolId = activeSchool?.id;
  const schoolIdRef = useRef(schoolId);
  schoolIdRef.current = schoolId;
  const loadIdRef = useRef(0);
  const [data, setData] = useState({ items: [], total: 0 });
  const [dependencies, setDependencies] = useState({});
  const [loading, setLoading] = useState(true);
  const [optionsLoading, setOptionsLoading] = useState(false);
  const [error, setError] = useState('');
  const [page, setPage] = useState(1);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({});
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [busyId, setBusyId] = useState('');
  const [deleting, setDeleting] = useState(null);

  const load = useCallback(async () => {
    const requestId = ++loadIdRef.current;
    if (!schoolId) {
      setData({ items: [], total: 0 });
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const result = await schoolManagementService.list(schoolId, resource, {
        page,
        pageSize,
        status: 'all',
      });
      if (requestId === loadIdRef.current && schoolIdRef.current === schoolId) setData(result);
    } catch (requestError) {
      if (requestId === loadIdRef.current && schoolIdRef.current === schoolId) {
        setError(getManagementErrorMessage(requestError, `${config.title} could not be loaded.`));
      }
    } finally {
      if (requestId === loadIdRef.current && schoolIdRef.current === schoolId) setLoading(false);
    }
  }, [config.title, page, resource, schoolId]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    setModalOpen(false);
    setDependencies({});
    setPage(1);
  }, [schoolId]);

  const currentSession = useMemo(
    () => dependencies.sessions?.items.find((session) => session.isCurrent),
    [dependencies.sessions],
  );

  async function loadDependencies() {
    if (!config.dependencies?.length || !schoolId) return;
    const requestedSchoolId = schoolId;
    setOptionsLoading(true);
    try {
      const entries = await Promise.all(config.dependencies.map(async (name) => [
        name,
        await schoolManagementService.list(schoolId, name, {
          page: 1,
          pageSize: 100,
          status: 'active',
        }),
      ]));
      if (schoolIdRef.current === requestedSchoolId) setDependencies(Object.fromEntries(entries));
    } catch (requestError) {
      if (schoolIdRef.current === requestedSchoolId) {
        setFormError(getManagementErrorMessage(requestError, 'Form options could not be loaded.'));
      }
    } finally {
      if (schoolIdRef.current === requestedSchoolId) setOptionsLoading(false);
    }
  }

  async function openCreate() {
    setEditing(null);
    setForm(emptyValues(config.createFields));
    setFormError('');
    setModalOpen(true);
    await loadDependencies();
  }

  async function openEdit(item) {
    setEditing(item);
    setForm(Object.fromEntries(config.editFields.map(({ key, type }) => [
      key,
      type === 'checkbox'
        ? Boolean(item[key])
        : type === 'time'
          ? item[key]?.slice(0, 5) ?? ''
          : item[key] ?? '',
    ])));
    setFormError('');
    setModalOpen(true);
    await loadDependencies();
  }

  function getOptions(field) {
    const records = (name) => dependencies[name]?.items ?? [];
    if (field.options === 'sessions') return records('sessions');
    if (field.options === 'currentClasses') {
      return currentSession
        ? records('classes').filter((item) => item.academicSessionId === currentSession.id)
        : [];
    }
    if (field.options === 'classes') return records('classes');
    if (field.options === 'classesForSession') {
      return records('classes').filter((item) => item.academicSessionId === form.academicSessionId);
    }
    if (field.options === 'sectionsForClass') {
      return records('sections').filter((item) => item.classId === form.classId);
    }
    return records(field.options);
  }

  function changeField(key, value) {
    setForm((current) => {
      const next = { ...current, [key]: value };
      if (key === 'academicSessionId') next.classId = '';
      if (key === 'academicSessionId' || key === 'classId') next.sectionId = '';
      return next;
    });
  }

  async function handleSave(event) {
    event.preventDefault();
    if (!schoolId) return;
    setSaving(true);
    setFormError('');
    const fields = editing ? config.editFields : config.createFields;
    const payload = {};
    for (const field of fields) {
      const value = form[field.key];
      if (field.type === 'checkbox') payload[field.key] = Boolean(value);
      else if (field.type === 'number' || field.key === 'dayOfWeek') {
        payload[field.key] = value === '' ? null : Number(value);
      }
      else if (['date', 'textarea'].includes(field.type) || !field.required) {
        payload[field.key] = value === '' ? null : value;
      } else {
        payload[field.key] = value;
      }
    }
    try {
      if (editing) await schoolManagementService.update(schoolId, resource, editing, payload);
      else await schoolManagementService.create(schoolId, resource, payload);
      notify(editing ? 'Record updated.' : `${config.title} record created.`);
      setModalOpen(false);
      await load();
    } catch (requestError) {
      setFormError(getManagementErrorMessage(requestError, `The ${config.title.toLowerCase()} record could not be saved.`));
    } finally {
      setSaving(false);
    }
  }

  async function toggleActive(item) {
    setBusyId(item.id);
    try {
      await schoolManagementService.setActive(schoolId, resource, item, !item.isActive);
      notify(`Account ${item.isActive ? 'deactivated' : 'activated'}.`);
      await load();
    } catch (requestError) {
      notify(getManagementErrorMessage(requestError, 'Account status could not be changed.'), 'error');
    } finally {
      setBusyId('');
    }
  }

  async function sendPasswordReset(item) {
    setBusyId(item.id);
    try {
      await authService.initiatePasswordReset(item.id);
      notify(`Password reset link sent to ${item.email}.`);
    } catch (requestError) {
      notify(getManagementErrorMessage(requestError, 'Password reset could not be initiated.'), 'error');
    } finally {
      setBusyId('');
    }
  }

  async function confirmRemove() {
    if (!deleting) return;
    setBusyId(deleting.id);
    try {
      await schoolManagementService.remove(schoolId, resource, deleting);
      notify('Record removed.');
      setDeleting(null);
      await load();
    } catch (requestError) {
      notify(getManagementErrorMessage(requestError, 'Record could not be removed.'), 'error');
    } finally {
      setBusyId('');
    }
  }

  const columns = [
    ...config.columns.map(([key, label]) => ({
      key,
      label,
      render: resource === 'sessions' && key === 'isCurrent'
        ? (item) => <StatusBadge active={item.isCurrent}>{item.isCurrent ? 'Current' : 'Inactive'}</StatusBadge>
        : key === 'isActive'
          ? (item) => <StatusBadge active={item.isActive} />
          : key === 'status' && resource === 'enrollments'
            ? (item) => <StatusBadge active={item.status === 'active'}>{item.status}</StatusBadge>
            : key === 'startDate' || key === 'endDate' || key === 'dateOfJoining' || key === 'createdAt'
              ? (item) => formatDate(item[key])
              : key === 'dayOfWeek' && resource === 'timetable'
                ? (item) => ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'][item.dayOfWeek - 1]
              : undefined,
    })),
    ...(['principals', 'teachers', 'students'].includes(resource) ? [{
      key: 'isActive',
      label: 'Account',
      render: (item) => <StatusBadge active={item.isActive} />,
    }] : []),
    {
      key: 'actions',
      label: 'Actions',
      render: (item) => (
        <div className="table-actions">
          {config.editFields.length > 0 && (
            <button type="button" className="button button-quiet" onClick={() => openEdit(item)}>
              <Edit3 size={15} /> Edit
            </button>
          )}
          {['principals', 'teachers', 'students'].includes(resource) && (
            <>
              <button
                type="button"
                className="button button-quiet"
                disabled={busyId === item.id}
                onClick={() => sendPasswordReset(item)}
              >
                <KeyRound size={15} /> Reset password
              </button>
              <button
                type="button"
                className="button button-quiet"
                disabled={busyId === item.id}
                onClick={() => toggleActive(item)}
              >
                {item.isActive ? <ShieldOff size={15} /> : <ShieldCheck size={15} />}
                {item.isActive ? 'Deactivate' : 'Activate'}
              </button>
            </>
          )}
          {['sessions', 'classes', 'sections', 'subjects', 'assignments', 'timetable'].includes(resource) && (
            <button
              type="button"
              className="button button-quiet button-text-danger"
              disabled={busyId === item.id}
              onClick={() => setDeleting(item)}
            >
              <Trash2 size={15} /> Delete
            </button>
          )}
        </div>
      ),
    },
  ];

  const fields = editing ? config.editFields : config.createFields;
  const timetableByDay = useMemo(() => {
    const groups = new Map(weekDays.map(({ value }) => [value, []]));
    if (resource === 'timetable') {
      for (const entry of data.items) {
        groups.get(Number(entry.dayOfWeek))?.push(entry);
      }
      for (const entries of groups.values()) {
        entries.sort((left, right) => left.startsAt.localeCompare(right.startsAt));
      }
    }
    return groups;
  }, [data.items, resource]);

  return (
    <section className="page-section">
      <PageIntro
        eyebrow="SCHOOL MANAGEMENT"
        title={config.title}
        description={config.description}
        action={(
          <div className="page-intro-actions">
            <button className="button button-secondary" type="button" onClick={load} disabled={loading}>
              <RefreshCw size={16} /> Refresh
            </button>
            {config.createFields.length > 0 && (
              <button className="button button-primary" type="button" onClick={openCreate} disabled={!schoolId}>
                <Plus size={17} /> {config.createLabel}
              </button>
            )}
          </div>
        )}
      />
      {!schoolId && <div className="inline-error" role="status">Choose an active school before managing its records.</div>}
      {error && <div className="inline-error" role="alert"><span>{error}</span><button className="button button-secondary" onClick={load}>Retry</button></div>}
      {resource === 'timetable' && (
        <div className="weekly-timetable-grid" aria-label="Weekly timetable">
          {weekDays.map(({ value, label }) => {
            const entries = timetableByDay.get(value) ?? [];
            return (
              <section className="weekly-timetable-day" key={value} aria-labelledby={`timetable-day-${value}`}>
                <header className="weekly-timetable-day-heading">
                  <h2 id={`timetable-day-${value}`}>{label}</h2>
                  <span>{entries.length}</span>
                </header>
                {loading && data.items.length === 0
                  ? <p className="weekly-timetable-empty">Loading periods…</p>
                  : entries.length
                    ? entries.map((entry) => (
                      <article className="weekly-timetable-entry" key={entry.id}>
                        <time>{entry.startsAt.slice(0, 5)}–{entry.endsAt.slice(0, 5)}</time>
                        <strong>{entry.subjectName}</strong>
                        <span>{entry.className} · {entry.sectionName}</span>
                        <small>{entry.teacherName}{entry.room ? ` · ${entry.room}` : ''}</small>
                      </article>
                    ))
                    : <p className="weekly-timetable-empty">{loading ? 'Loading periods…' : 'No periods scheduled'}</p>}
              </section>
            );
          })}
        </div>
      )}
      <div className="panel list-panel">
        <DataTable
          columns={columns}
          rows={data.items}
          loading={loading}
          emptyTitle={`No ${config.title.toLowerCase()} found`}
          emptyDescription={config.empty}
        />
        <Pagination page={page} pageSize={pageSize} total={data.total} onPageChange={setPage} />
      </div>
      <Modal
        open={modalOpen}
        title={`${editing ? 'Edit' : 'Create'} ${config.title.toLowerCase().replace(/s$/, '')}`}
        description={editing ? 'Update the school record.' : 'Enter the details for this school record.'}
        onClose={() => !saving && setModalOpen(false)}
      >
        <form className="modal-form" onSubmit={handleSave}>
          {optionsLoading && <p className="form-hint">Loading school records…</p>}
          {formError && <div className="inline-error" role="alert">{formError}</div>}
          <div className="form-grid">
            {fields.map((field) => (
              field.type === 'checkbox'
                ? (
                  <label className="checkbox-field" key={field.key}>
                    <input
                      type="checkbox"
                      checked={Boolean(form[field.key])}
                      onChange={(event) => changeField(field.key, event.target.checked)}
                    />
                    {field.label}
                  </label>
                )
                : (
                  <label className="field" key={field.key}>
                    <span>{field.label}</span>
                    {field.type === 'select'
                      ? (
                        <select
                          value={form[field.key] ?? ''}
                          onChange={(event) => changeField(field.key, event.target.value)}
                          required={field.required}
                        >
                          <option value="">Select {field.label.toLowerCase()}</option>
                          {(field.choices ?? getOptions(field)).map((option) => {
                            const value = typeof option === 'string' ? option : option.value ?? option.id;
                            const label = typeof option === 'string' ? option : option.label ?? displayOption(field.options, option);
                            return <option key={value} value={value}>{label}</option>;
                          })}
                        </select>
                      )
                      : field.type === 'textarea'
                        ? (
                          <textarea
                            value={form[field.key] ?? ''}
                            onChange={(event) => changeField(field.key, event.target.value)}
                            required={field.required}
                          />
                        )
                        : (
                          <input
                            type={field.type ?? 'text'}
                            value={form[field.key] ?? ''}
                            onChange={(event) => changeField(field.key, event.target.value)}
                            required={field.required}
                            min={field.min}
                            placeholder={field.placeholder}
                            autoComplete={field.type === 'password' ? 'new-password' : undefined}
                          />
                        )}
                  </label>
                )
            ))}
          </div>
          <div className="modal-actions">
            <button type="button" className="button button-secondary" onClick={() => setModalOpen(false)} disabled={saving}>Cancel</button>
            <button type="submit" className="button button-primary" disabled={saving || optionsLoading}>
              {saving ? 'Saving…' : editing ? 'Save changes' : 'Create'}
            </button>
          </div>
        </form>
      </Modal>
      <ConfirmDialog
        open={Boolean(deleting)}
        title="Delete school record?"
        description="This operation cannot be undone. Related records may prevent deletion."
        confirmLabel="Delete record"
        onConfirm={confirmRemove}
        onCancel={() => !busyId && setDeleting(null)}
        busy={Boolean(busyId)}
      />
    </section>
  );
}
