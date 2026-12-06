import api from './api.js';
import { clearSession, getSession, saveSession } from './tokenStore.js';

export const authService = {
  async loginPlatform(credentials) {
    const { data } = await api.post('/auth/platform/login', credentials);
    saveSession({
      accessToken: data.accessToken,
      refreshToken: data.refreshToken,
      scope: data.user.scope,
      user: data.user,
    });
    return data.user;
  },

  async getCurrentUser() {
    const { data } = await api.get('/auth/me');
    return data.user;
  },

  async logout() {
    const session = getSession();
    try {
      if (session?.refreshToken && session.scope) {
        await api.post(`/auth/${session.scope}/logout`, {
          refreshToken: session.refreshToken,
        });
      }
    } finally {
      clearSession();
    }
  },

  clearSession,
};