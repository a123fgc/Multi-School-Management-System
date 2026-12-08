import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CircleDollarSign, History, Plus, RefreshCw, Save, Trash2 } from 'lucide-react';
import ConfirmDialog from '../../components/common/ConfirmDialog.jsx';
import DataTable from '../../components/common/DataTable.jsx';
import Modal from '../../components/common/Modal.jsx';
import PageIntro from '../../components/common/PageIntro.jsx';
import Pagination from '../../components/common/Pagination.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { useOptionalSchool } from '../../context/SchoolContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { feesService, getFeesErrorMessage } from '../../services/fees.service.js';
import { formatDate, formatDateTime } from '../../utils/format.js';

const pageSize = 20;
const initialStructure = {
  academicSessionId: '',
  classId: '',
  name: '',
  amount: '',
  dueDate: '',
};
const paymentMethods = ['cash', 'card', 'bank_transfer', 'online', 'other'];
const moneyFormat = new Intl.NumberFormat(undefined, {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const amount = (value) => moneyFormat.format(Number(value ?? 0));

export default function FeesPage() {
  const { user } = useAuth();
  const schoolContext = useOptionalSchool();
  const { notify } = useToast();
  const schoolId = schoolContext?.activeSchool?.id ?? user?.school?.id;
  const [sessions, setSessions] = useState([]);
  const [classes, setClasses] = useState([]);
  const [structures, setStructures] = useState([]);
  const [eligibleStudents, setEligibleStudents] = useState([]);
  const [fees, setFees] = useState({ items: [], total: 0 });
  const [report, setReport] = useState(null);
  const [setupLoading, setSetupLoading] = useState(true);
  const [feesLoading, setFeesLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [structureForm, setStructureForm] = useState(initialStructure);
  const [editingStructure, setEditingStructure] = useState(null);
  const [structureToDelete, setStructureToDelete] = useState(null);
  const [selectedStructureId, setSelectedStructureId] = useState('');
  const [generationMode, setGenerationMode] = useState('bulk');
  const [selectedClassId, setSelectedClassId] = useState('');
  const [selectedStudentId, setSelectedStudentId] = useState('');
  const [studentSearch, setStudentSearch] = useState('');
  const [filters, setFilters] = useState({ status: 'all', sessionId: '', classId: '', q: '' });
  const [page, setPage] = useState(1);
  const [paymentTarget, setPaymentTarget] = useState(null);
  const [paymentForm, setPaymentForm] = useState({ amount: '', paymentMethod: 'cash', transactionReference: '' });
  const [historyTarget, setHistoryTarget] = useState(null);
  const [paymentHistory, setPaymentHistory] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const setupRequestId = useRef(0);
  const feeRequestId = useRef(0);
  const eligibleRequestId = useRef(0);
  const selectedStructure = useMemo(
    () => structures.find((item) => item.id === selectedStructureId),
    [selectedStructureId, structures],
  );
  const structureClasses = useMemo(
    () => classes.filter((item) => item.academicSessionId === structureForm.academicSessionId),
    [classes, structureForm.academicSessionId],
  );
  const generationClasses = useMemo(
    () => classes.filter((item) => (
      item.academicSessionId === selectedStructure?.academicSessionId
      && (!selectedStructure.classId || item.id === selectedStructure.classId)
    )),
    [classes, selectedStructure],
  );

  const loadSetup = useCallback(async () => {
    const requestId = ++setupRequestId.current;
    if (!schoolId) {
      setSetupLoading(false);
      setError('Sign in as a school admin or principal and select a school.');
      return;
    }
    setSetupLoading(true);
    try {
      const [structureResult, options] = await Promise.all([
        feesService.listStructures(schoolId, { page: 1, pageSize: 100 }),
        feesService.options(schoolId),
      ]);
      if (requestId !== setupRequestId.current) return;
      setStructures(structureResult.items);
      setSessions(options.sessions);
      setClasses(options.classes);
      setSelectedStructureId((current) => (
        structureResult.items.some((item) => item.id === current)
          ? current
          : structureResult.items[0]?.id ?? ''
      ));
      setStructureForm((current) => ({
        ...current,
        academicSessionId: current.academicSessionId
          || options.sessions.find((item) => item.isCurrent)?.id
          || options.sessions[0]?.id
          || '',
      }));
      setError('');
    } catch (requestError) {
      if (requestId === setupRequestId.current) {
        setError(getFeesErrorMessage(requestError, 'Fee settings could not be loaded.'));
      }
    } finally {
      if (requestId === setupRequestId.current) setSetupLoading(false);
    }
  }, [schoolId]);

  const loadFees = useCallback(async () => {
    const requestId = ++feeRequestId.current;
    if (!schoolId) {
      setFeesLoading(false);
      return;
    }
    setFeesLoading(true);
    try {
      const query = {
        page,
        pageSize,
        status: filters.status,
        q: filters.q || undefined,
        sessionId: filters.sessionId || undefined,
        classId: filters.classId || undefined,
      };
      const reportQuery = {
        sessionId: filters.sessionId || undefined,
        classId: filters.classId || undefined,
      };
      const [feeResult, reportResult] = await Promise.all([
        feesService.listFees(schoolId, query),
        feesService.report(schoolId, reportQuery),
      ]);
      if (requestId !== feeRequestId.current) return;
      setFees(feeResult);
      setReport(reportResult);
      setError('');
    } catch (requestError) {
      if (requestId === feeRequestId.current) {
        setError(getFeesErrorMessage(requestError, 'Student fees could not be loaded.'));
      }
    } finally {
      if (requestId === feeRequestId.current) setFeesLoading(false);
    }
  }, [filters, page, schoolId]);

  useEffect(() => {
    setStructures([]);
    setFees({ items: [], total: 0 });
    setReport(null);
    loadSetup();
  }, [loadSetup]);

  useEffect(() => {
    loadFees();
  }, [loadFees]);

  useEffect(() => {
    setSelectedClassId((current) => (
      generationClasses.some((item) => item.id === current)
        ? current
        : selectedStructure?.classId ?? ''
    ));
  }, [generationClasses, selectedStructure?.classId]);

  useEffect(() => {
    const requestId = ++eligibleRequestId.current;
    if (!schoolId || !selectedStructureId || generationMode !== 'student') {
      setEligibleStudents([]);
      setSelectedStudentId('');
      return undefined;
    }
    feesService.eligibleStudents(schoolId, {
      feeStructureId: selectedStructureId,
      q: studentSearch || undefined,
      page: 1,
      pageSize: 100,
    }).then((result) => {
      if (requestId === eligibleRequestId.current) {
        setEligibleStudents(result.items);
        setSelectedStudentId((current) => (
          result.items.some((student) => student.id === current)
            ? current
            : result.items[0]?.id ?? ''
        ));
      }
    }).catch((requestError) => {
      if (requestId === eligibleRequestId.current) {
        setEligibleStudents([]);
        setError(getFeesErrorMessage(requestError, 'Eligible students could not be loaded.'));
      }
    });
    return () => {
      if (requestId === eligibleRequestId.current) eligibleRequestId.current += 1;
    };
  }, [generationMode, schoolId, selectedStructureId, studentSearch]);

  async function refresh() {
    await Promise.all([loadSetup(), loadFees()]);
  }

  async function saveStructure(event) {
    event.preventDefault();
    setSaving(true);
    setError('');
    let createdStructureId;
    try {
      const input = {
        name: structureForm.name,
        amount: structureForm.amount,
        dueDate: structureForm.dueDate || null,
      };
      if (editingStructure) {
        await feesService.updateStructure(schoolId, editingStructure.id, input);
        notify('Fee structure updated.');
      } else {
        const created = await feesService.createStructure(schoolId, {
          ...input,
          academicSessionId: structureForm.academicSessionId,
          classId: structureForm.classId || null,
        });
        createdStructureId = created.id;
        notify('Fee structure created.');
      }
      setEditingStructure(null);
      setStructureForm((current) => ({ ...initialStructure, academicSessionId: current.academicSessionId }));
      await refresh();
      if (createdStructureId) setSelectedStructureId(createdStructureId);
    } catch (requestError) {
      setError(getFeesErrorMessage(requestError, 'Fee structure could not be saved.'));
    } finally {
      setSaving(false);
    }
  }

  function editStructure(structure) {
    setEditingStructure(structure);
    setStructureForm({
      academicSessionId: structure.academicSessionId,
      classId: structure.classId ?? '',
      name: structure.name,
      amount: structure.amount,
      dueDate: structure.dueDate ?? '',
    });
  }

  async function deleteStructure() {
    if (!structureToDelete) return;
    setSaving(true);
    try {
      await feesService.deleteStructure(schoolId, structureToDelete.id);
      if (selectedStructureId === structureToDelete.id) setSelectedStructureId('');
      setStructureToDelete(null);
      notify('Fee structure deleted.');
      await refresh();
    } catch (requestError) {
      setError(getFeesErrorMessage(requestError, 'Fee structure could not be deleted.'));
    } finally {
      setSaving(false);
    }
  }

  async function generateFees(event) {
    event.preventDefault();
    if (!selectedStructureId) return;
    setSaving(true);
    setError('');
    try {
      let result;
      if (generationMode === 'student') {
        if (!selectedStudentId) {
          throw new Error('Choose an eligible student first.');
        }
        result = await feesService.generateForStudent(schoolId, {
          feeStructureId: selectedStructureId,
          studentId: selectedStudentId,
        });
        notify(result.created ? 'Student fee generated.' : 'This student already has this fee.');
      } else if (generationMode === 'class') {
        if (!selectedClassId) throw new Error('Choose a class first.');
        result = await feesService.generateForClass(schoolId, {
          feeStructureId: selectedStructureId,
          classId: selectedClassId,
        });
        notify(`${result.createdCount} fee record(s) generated for the class.`);
      } else {
        result = await feesService.generateBulk(schoolId, { feeStructureId: selectedStructureId });
        notify(`${result.createdCount} fee record(s) generated.`);
      }
      await loadFees();
    } catch (requestError) {
      setError(getFeesErrorMessage(requestError, 'Fees could not be generated.'));
    } finally {
      setSaving(false);
    }
  }

  function openPayment(fee) {
    setPaymentTarget(fee);
    setPaymentForm({ amount: fee.outstanding, paymentMethod: 'cash', transactionReference: '' });
  }

  async function submitPayment(event) {
    event.preventDefault();
    if (!paymentTarget) return;
    setSaving(true);
    setError('');
    try {
      const result = await feesService.recordPayment(schoolId, paymentTarget.id, {
        ...paymentForm,
        transactionReference: paymentForm.transactionReference || null,
      });
      notify(`Payment recorded. Outstanding balance: ${amount(result.fee.outstanding)}.`);
      setPaymentTarget(null);
      await loadFees();
    } catch (requestError) {
      setError(getFeesErrorMessage(requestError, 'Payment could not be recorded.'));
    } finally {
      setSaving(false);
    }
  }

  async function openHistory(fee) {
    setHistoryTarget(fee);
    setHistoryLoading(true);
    try {
      setPaymentHistory(await feesService.paymentHistory(schoolId, fee.id));
    } catch (requestError) {
      setError(getFeesErrorMessage(requestError, 'Payment history could not be loaded.'));
      setHistoryTarget(null);
    } finally {
      setHistoryLoading(false);
    }
  }

  const structureColumns = [
    { key: 'name', label: 'Fee structure' },
    { key: 'sessionName', label: 'Academic session' },
    { key: 'className', label: 'Class', render: (row) => row.className ?? 'All classes' },
    { key: 'amount', label: 'Amount', render: (row) => amount(row.amount) },
    { key: 'dueDate', label: 'Due date', render: (row) => formatDate(row.dueDate) },
    { key: 'billedStudents', label: 'Students billed' },
    {
      key: 'actions',
      label: 'Actions',
      render: (row) => (
        <div className="table-actions">
          <button type="button" className="button button-quiet" onClick={() => editStructure(row)}>Edit</button>
          <button
            type="button"
            className="button button-quiet button-text-danger"
            onClick={() => setStructureToDelete(row)}
            title={row.billedStudents ? 'Cannot remove a fee structure that has student fees.' : 'Delete fee structure'}
          >
            <Trash2 size={15} /> Delete
          </button>
        </div>
      ),
    },
  ];

  const feeColumns = [
    {
      key: 'studentName',
      label: 'Student',
      render: (row) => <div className="table-person"><strong>{row.studentName}</strong><span>{row.admissionNumber}</span></div>,
    },
    { key: 'feeName', label: 'Fee' },
    { key: 'sessionName', label: 'Academic session' },
    { key: 'className', label: 'Class', render: (row) => row.className ?? '—' },
    { key: 'amountDue', label: 'Due', render: (row) => amount(row.amountDue) },
    { key: 'amountPaid', label: 'Paid', render: (row) => amount(row.amountPaid) },
    { key: 'outstanding', label: 'Outstanding', render: (row) => amount(row.outstanding) },
    { key: 'dueDate', label: 'Due date', render: (row) => formatDate(row.dueDate) },
    { key: 'status', label: 'Status', render: (row) => <span className={`fee-status fee-status-${row.status}`}>{row.status}</span> },
    {
      key: 'actions',
      label: 'Actions',
      render: (row) => (
        <div className="table-actions">
          {row.status !== 'paid' && (
            <button type="button" className="button button-quiet" onClick={() => openPayment(row)}>Record payment</button>
          )}
          <button type="button" className="button button-quiet" onClick={() => openHistory(row)} aria-label={`Payment history for ${row.studentName}`}>
            <History size={15} /> History
          </button>
        </div>
      ),
    },
  ];

  return (
    <section className="page-section">
      <PageIntro
        eyebrow="FINANCIAL MANAGEMENT"
        title="Fees & payments"
        description="Set fee schedules, generate student balances, record partial or full payments, and review outstanding amounts."
        action={<button className="button button-secondary" onClick={refresh}><RefreshCw size={16} /> Refresh</button>}
      />
      {error && <div className="inline-error" role="alert">{error}</div>}

      <div className="classroom-dashboard-grid">
        {[
          ['Billed', report?.totalCount ?? 0],
          ['Total due', amount(report?.amountDue)],
          ['Collected', amount(report?.amountPaid)],
          ['Outstanding', amount(report?.outstanding)],
        ].map(([label, value]) => (
          <article className="panel classroom-stat" key={label}>
            <span>{label}</span><strong>{value}</strong>
          </article>
        ))}
      </div>
      <div className="panel list-panel">
        <div className="panel-heading"><div><h2>Fee status summary</h2><p>Balances are calculated from each fee's due and paid amounts.</p></div></div>
        <div className="fee-status-summary">
          {['pending', 'partial', 'paid'].map((status) => (
            <div className="fee-summary-item" key={status}>
              <span className={`fee-status fee-status-${status}`}>{status}</span>
              <strong>{report?.byStatus?.[status]?.count ?? 0} record(s)</strong>
              <small>Outstanding: {amount(report?.byStatus?.[status]?.outstanding)}</small>
            </div>
          ))}
        </div>
      </div>

      <div className="panel list-panel">
        <div className="panel-heading"><div><h2>{editingStructure ? 'Edit fee structure' : 'Create fee structure'}</h2><p>Structures may apply to one class or all classes in an academic session.</p></div></div>
        <form className="fee-structure-form" onSubmit={saveStructure}>
          <label className="field"><span>Academic session</span>
            <select
              required
              value={structureForm.academicSessionId}
              disabled={Boolean(editingStructure) || setupLoading}
              onChange={(event) => setStructureForm((current) => ({ ...current, academicSessionId: event.target.value, classId: '' }))}
            >
              <option value="">Select session</option>
              {sessions.map((session) => <option key={session.id} value={session.id}>{session.name}{session.isCurrent ? ' · Current' : ''}</option>)}
            </select>
          </label>
          <label className="field"><span>Class (optional)</span>
            <select
              value={structureForm.classId}
              disabled={Boolean(editingStructure) || !structureForm.academicSessionId}
              onChange={(event) => setStructureForm((current) => ({ ...current, classId: event.target.value }))}
            >
              <option value="">All classes</option>
              {structureClasses.map((classItem) => <option key={classItem.id} value={classItem.id}>{classItem.name}</option>)}
            </select>
          </label>
          <label className="field"><span>Fee name</span><input required minLength="2" maxLength="160" value={structureForm.name} onChange={(event) => setStructureForm((current) => ({ ...current, name: event.target.value }))} /></label>
          <label className="field"><span>Amount</span><input type="number" required min="0" max="9999999999.99" step="0.01" value={structureForm.amount} onChange={(event) => setStructureForm((current) => ({ ...current, amount: event.target.value }))} /></label>
          <label className="field"><span>Due date (optional)</span><input type="date" value={structureForm.dueDate} onChange={(event) => setStructureForm((current) => ({ ...current, dueDate: event.target.value }))} /></label>
          <div className="fee-form-actions">
            <button type="submit" className="button button-primary" disabled={saving || setupLoading || !schoolId}>
              {editingStructure ? <Save size={16} /> : <Plus size={16} />}{saving ? 'Saving…' : editingStructure ? 'Update structure' : 'Create structure'}
            </button>
            {editingStructure && <button type="button" className="button button-secondary" onClick={() => { setEditingStructure(null); setStructureForm((current) => ({ ...initialStructure, academicSessionId: current.academicSessionId })); }}>Cancel edit</button>}
          </div>
        </form>
        <DataTable
          rows={structures}
          loading={setupLoading}
          columns={structureColumns}
          emptyTitle="No fee structures yet"
          emptyDescription="Create a fee structure to start generating student fees."
        />
      </div>

      <div className="panel list-panel">
        <div className="panel-heading"><div><h2>Generate student fees</h2><p>Generation is idempotent: existing student/structure fees are not duplicated.</p></div></div>
        <form className="fee-generation-form" onSubmit={generateFees}>
          <label className="field"><span>Fee structure</span>
            <select value={selectedStructureId} onChange={(event) => setSelectedStructureId(event.target.value)} required>
              <option value="">Select structure</option>
              {structures.map((item) => <option key={item.id} value={item.id}>{item.name} · {item.sessionName}{item.className ? ` · ${item.className}` : ''}</option>)}
            </select>
          </label>
          <label className="field"><span>Generate for</span>
            <select value={generationMode} onChange={(event) => setGenerationMode(event.target.value)}>
              <option value="bulk">All eligible students</option>
              <option value="class">One class</option>
              <option value="student">One student</option>
            </select>
          </label>
          {generationMode === 'class' && (
            <label className="field"><span>Class</span>
              <select value={selectedClassId} onChange={(event) => setSelectedClassId(event.target.value)} required>
                <option value="">Select class</option>
                {generationClasses.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
            </label>
          )}
          {generationMode === 'student' && (
            <>
              <label className="field"><span>Find eligible student</span><input value={studentSearch} onChange={(event) => setStudentSearch(event.target.value)} placeholder="Name, email or admission number" /></label>
              <label className="field"><span>Student</span>
                <select value={selectedStudentId} onChange={(event) => setSelectedStudentId(event.target.value)} required>
                  <option value="">Select student</option>
                  {eligibleStudents.map((item) => <option key={item.id} value={item.id}>{item.fullName} · {item.admissionNumber} · {item.className}</option>)}
                </select>
              </label>
            </>
          )}
          <button type="submit" className="button button-primary" disabled={saving || !selectedStructureId}>
            <CircleDollarSign size={16} /> {saving ? 'Generating…' : 'Generate fees'}
          </button>
        </form>
      </div>

      <div className="panel list-panel">
        <div className="panel-heading"><div><h2>Student fees and payment history</h2><p>Paid, partial, and pending statuses are derived from the exact outstanding balance.</p></div></div>
        <div className="fee-filter-grid">
          <label className="filter-field"><span>Status</span>
            <select value={filters.status} onChange={(event) => { setPage(1); setFilters((current) => ({ ...current, status: event.target.value })); }}>
              <option value="all">All statuses</option><option value="pending">Pending</option><option value="partial">Partial</option><option value="paid">Paid</option>
            </select>
          </label>
          <label className="filter-field"><span>Session</span>
            <select value={filters.sessionId} onChange={(event) => { setPage(1); setFilters((current) => ({ ...current, sessionId: event.target.value, classId: '' })); }}>
              <option value="">All sessions</option>{sessions.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
          </label>
          <label className="filter-field"><span>Class</span>
            <select value={filters.classId} onChange={(event) => { setPage(1); setFilters((current) => ({ ...current, classId: event.target.value })); }}>
              <option value="">All classes</option>{classes.filter((item) => !filters.sessionId || item.academicSessionId === filters.sessionId).map((item) => <option key={item.id} value={item.id}>{item.name} · {item.sessionName}</option>)}
            </select>
          </label>
          <label className="filter-field"><span>Search student or fee</span>
            <input value={filters.q} onChange={(event) => { setPage(1); setFilters((current) => ({ ...current, q: event.target.value })); }} placeholder="Name, admission number, fee" />
          </label>
        </div>
        <DataTable rows={fees.items} loading={feesLoading} columns={feeColumns} emptyTitle="No student fees found" emptyDescription="Create a structure and generate fees for enrolled students." />
        <Pagination page={page} pageSize={pageSize} total={fees.total} onPageChange={setPage} />
      </div>

      <Modal open={Boolean(paymentTarget)} title="Record fee payment" description={paymentTarget ? `${paymentTarget.studentName} · ${paymentTarget.feeName} · Outstanding ${amount(paymentTarget.outstanding)}` : ''} onClose={() => !saving && setPaymentTarget(null)} size="small">
        <form className="modal-form" onSubmit={submitPayment}>
          <label className="field"><span>Payment amount</span><input type="number" required min="0.01" max={paymentTarget?.outstanding ?? 0} step="0.01" value={paymentForm.amount} onChange={(event) => setPaymentForm((current) => ({ ...current, amount: event.target.value }))} /></label>
          <label className="field"><span>Payment method</span><select value={paymentForm.paymentMethod} onChange={(event) => setPaymentForm((current) => ({ ...current, paymentMethod: event.target.value }))}>{paymentMethods.map((method) => <option key={method} value={method}>{method.replace('_', ' ')}</option>)}</select></label>
          <label className="field"><span>Transaction reference (optional)</span><input maxLength="160" value={paymentForm.transactionReference} onChange={(event) => setPaymentForm((current) => ({ ...current, transactionReference: event.target.value }))} /></label>
          <div className="modal-actions"><button type="button" className="button button-secondary" onClick={() => setPaymentTarget(null)} disabled={saving}>Cancel</button><button type="submit" className="button button-primary" disabled={saving}>{saving ? 'Saving…' : 'Record payment'}</button></div>
        </form>
      </Modal>

      <Modal open={Boolean(historyTarget)} title="Payment history" description={historyTarget ? `${historyTarget.studentName} · ${historyTarget.feeName}` : ''} onClose={() => setHistoryTarget(null)} size="large">
        <div className="list-panel">
          <DataTable
            rows={paymentHistory}
            loading={historyLoading}
            columns={[
              { key: 'paidAt', label: 'Date', render: (row) => formatDateTime(row.paidAt) },
              { key: 'amount', label: 'Amount', render: (row) => amount(row.amount) },
              { key: 'paymentMethod', label: 'Method', render: (row) => row.paymentMethod.replace('_', ' ') },
              { key: 'transactionReference', label: 'Reference' },
              { key: 'receiverName', label: 'Received by' },
            ]}
            emptyTitle="No payments recorded"
            emptyDescription="Payment transactions for this fee will appear here."
          />
        </div>
      </Modal>

      <ConfirmDialog
        open={Boolean(structureToDelete)}
        title="Delete fee structure?"
        description="A fee structure with generated student fees cannot be deleted; financial records are preserved."
        confirmLabel="Delete structure"
        onConfirm={deleteStructure}
        onCancel={() => !saving && setStructureToDelete(null)}
        busy={saving}
      />
    </section>
  );
}
