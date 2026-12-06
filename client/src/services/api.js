import axios from 'axios';
import { clearSession, getSession, saveSession } from './tokenStore.js';

const baseURL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';
const api = axios.create({
  baseURL,
  timeout: 5000,
  headers: {
    'Content-Type': 'application/json',
  },
});

api.interceptors.request.use((config) => {
  const session = getSession();
  if (session?.accessToken) {
    config.headers.Authorization = `Bearer ${session.accessToken}`;
  }
  return config;
});

let refreshRequest;
api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const request = error.config;
    const isAuthEndpoint = /\/auth\/[^/]+\/(login|refresh|logout|forgot-password|reset-password)/.test(
      request?.url ?? '',
    );
    if (error.response?.status !== 401 || !request || request._retry || isAuthEndpoint) {
      return Promise.reject(error);
    }

    const session = getSession();
    if (!session?.refreshToken || !['platform', 'school'].includes(session.scope)) {
      clearSession();
      window.dispatchEvent(new Event('auth:expired'));
      return Promise.reject(error);
    }

    request._retry = true;
    try {
      refreshRequest ??= axios.post(
        `${baseURL}/auth/${session.scope}/refresh`,
        { refreshToken: session.refreshToken },
        { timeout: 5000 },
      ).then(({ data }) => {
        const updatedSession = {
          ...session,
          accessToken: data.accessToken,
          refreshToken: data.refreshToken,
          user: data.user,
        };
        saveSession(updatedSession);
        return updatedSession;
      }).finally(() => {
        refreshRequest = null;
      });

      const updatedSession = await refreshRequest;
      request.headers.Authorization = `Bearer ${updatedSession.accessToken}`;
      return api(request);
    } catch (refreshError) {
      clearSession();
      window.dispatchEvent(new Event('auth:expired'));
      return Promise.reject(refreshError);
    }
  },
);

export default api;
