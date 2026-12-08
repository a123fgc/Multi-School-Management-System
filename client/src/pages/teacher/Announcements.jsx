import { useAuth } from '../../context/AuthContext.jsx';
import AnnouncementsPage from '../announcements/AnnouncementsPage.jsx';

export default function TeacherAnnouncementsPage() {
  const { user } = useAuth();
  return <AnnouncementsPage schoolId={user?.school?.id} />;
}
