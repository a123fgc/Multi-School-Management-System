import { CheckCircle2, CircleAlert, X } from 'lucide-react';

export default function Toast({ id, message, type, onDismiss }) {
  const Icon = type === 'error' ? CircleAlert : CheckCircle2;
  return (
    <div className={`toast toast-${type}`} role={type === 'error' ? 'alert' : 'status'}>
      <Icon size={18} aria-hidden="true" />
      <span>{message}</span>
      <button type="button" className="icon-button" aria-label="Dismiss notification" onClick={() => onDismiss(id)}>
        <X size={16} />
      </button>
    </div>
  );
}