import { useSchool } from '../../context/SchoolContext.jsx';
import AnnouncementsPage from '../announcements/AnnouncementsPage.jsx';

export default function AdminAnnouncementsPage() {
  const { activeSchool } = useSchool();
  return <AnnouncementsPage schoolId={activeSchool?.id} />;
}