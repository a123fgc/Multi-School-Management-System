import api from './api.js';
import { clearSession, getSession, saveSession } from './tokenStore.js';

export const authService = {
  async login(credentials) {
    const { data } = await api.post('/auth/login', credentials);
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

  async initiatePasswordReset(userId) {
    const { data } = await api.post(`/auth/password-resets/${userId}`);
    return data;
  },

  async resetPassword(input) {
    const { data } = await api.post('/auth/reset-password', input);
    return data;
  },

  async logout() {
    const session = getSession();
    try {
      if (session?.refreshToken) {
        await api.post('/auth/logout', {
          refreshToken: session.refreshToken,
        });
      }
    } finally {
      clearSession();
    }
  },

  clearSession,
};