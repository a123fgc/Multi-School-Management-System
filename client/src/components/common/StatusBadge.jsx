export default function StatusBadge({ active, children }) {
  const label = children ?? (active ? 'Active' : 'Inactive');
  return (
    <span className={`status-badge ${active ? 'status-active' : 'status-inactive'}`}>
      <span />{label}
    </span>
  );
}
