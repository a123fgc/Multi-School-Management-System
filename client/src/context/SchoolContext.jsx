import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useAuth } from './AuthContext.jsx';
import { schoolService } from '../services/school.service.js';

const SchoolContext = createContext(null);

function sessionKey(userId) {
  return `sms-active-school:${userId}`;
}

export function SchoolProvider({ children }) {
  const { user } = useAuth();
  const [schools, setSchools] = useState([]);
  const [activeSchool, setActiveSchool] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const requestId = useRef(0);

  const activateSchool = useCallback(async (school, shouldPersist = true) => {
    const currentRequestId = ++requestId.current;
    setLoading(true);
    setError('');
    try {
      const context = await schoolService.getSchoolContext(school.id);
      if (currentRequestId === requestId.current) {
        setActiveSchool({ ...school, ...context.school, database: context.database });
        if (shouldPersist && user?.id) {
          window.sessionStorage.setItem(sessionKey(user.id), school.id);
        }
      }
      return context;
    } catch (requestError) {
      if (currentRequestId === requestId.current) {
        setActiveSchool(null);
        setError(requestError.response?.data?.message ?? 'The selected school is unavailable.');
      }
      throw requestError;
    } finally {
      if (currentRequestId === requestId.current) {
        setLoading(false);
      }
    }
  }, [user?.id]);

  const switchSchool = useCallback(async (schoolId) => {
    const school = schools.find((item) => item.id === schoolId);
    if (!school) {
      throw new Error('You are not assigned to the selected school.');
    }
    return activateSchool(school);
  }, [activateSchool, schools]);

  const refreshSchools = useCallback(async () => {
    setLoading(true);
    setError('');
    let items;
    try {
      ({ items } = await schoolService.listMySchools());
    } catch (requestError) {
      setError(requestError.response?.data?.message ?? 'Your assigned schools could not be loaded.');
      setSchools([]);
      setActiveSchool(null);
      setLoading(false);
      return;
    }

    setSchools(items);
    const storedSchoolId = user?.id
      ? window.sessionStorage.getItem(sessionKey(user.id))
      : null;
    const selectedSchool = items.find((item) => item.id === storedSchoolId) ?? items[0];
    if (!selectedSchool) {
      setActiveSchool(null);
      setLoading(false);
      return;
    }
    try {
      await activateSchool(selectedSchool, false);
    } catch {
      // activateSchool stores the failure in the context for the workspace to display.
    }
    setLoading(false);
  }, [activateSchool, user?.id]);

  useEffect(() => {
    refreshSchools();
  }, [refreshSchools]);

  const value = useMemo(() => ({
    schools,
    activeSchool,
    loading,
    error,
    switchSchool,
    refreshSchools,
  }), [schools, activeSchool, loading, error, switchSchool, refreshSchools]);

  return <SchoolContext.Provider value={value}>{children}</SchoolContext.Provider>;
}

export function useSchool() {
  const context = useContext(SchoolContext);
  if (!context) {
    throw new Error('useSchool must be used within SchoolProvider.');
  }
  return context;
}

export function useOptionalSchool() {
  return useContext(SchoolContext);
}