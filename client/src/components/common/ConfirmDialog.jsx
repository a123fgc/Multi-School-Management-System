import { useEffect, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import Modal from './Modal.jsx';

export default function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = 'Confirm',
  confirmationValue,
  confirmationLabel = 'Type the confirmation value',
  onConfirm,
  onCancel,
  busy = false,
}) {
  const [value, setValue] = useState('');
  useEffect(() => {
    if (!open) {
      setValue('');
    }
  }, [open]);
  const canConfirm = !confirmationValue || value === confirmationValue;

  return (
    <Modal open={open} title={title} description={description} onClose={onCancel} size="small">
      <div className="confirm-content">
        <span className="confirm-icon"><AlertTriangle size={20} /></span>
        {confirmationValue && (
          <label className="field">
            <span>{confirmationLabel}</span>
            <input value={value} onChange={(event) => setValue(event.target.value)} autoComplete="off" />
          </label>
        )}
        <div className="modal-actions">
          <button type="button" className="button button-secondary" onClick={onCancel} disabled={busy}>
            Cancel
          </button>
          <button
            type="button"
            className="button button-danger"
            onClick={onConfirm}
            disabled={!canConfirm || busy}
          >
            {busy ? 'Working…' : confirmLabel}
          </button>
        </div>
      </div>
    </Modal>
  );
}