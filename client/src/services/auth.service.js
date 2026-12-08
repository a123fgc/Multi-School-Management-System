import api from './api.js';
import { clearSession, getSession, saveSession } from './tokenStore.js';

export const authService = {
  async login(credentials, scope = 'platform') {
    const { data } = await api.post(`/auth/${scope}/login`, credentials);
    saveSession({
      accessToken: data.accessToken,
      refreshToken: data.refreshToken,
      scope: data.user.scope,
      user: data.user,
    });
    return data.user;
  },

  async loginPlatform(credentials) {
    return this.login(credentials, 'platform');
  },

  async loginSchool(credentials) {
    return this.login(credentials, 'school');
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