import nodemailer from 'nodemailer';
import { env } from '../config/env.js';
import { AuthError } from '../utils/authError.js';

export class PasswordResetEmailService {
  constructor({ emailConfig = env.email, createTransport = nodemailer.createTransport } = {}) {
    this.emailConfig = emailConfig;
    this.createTransport = createTransport;
    this.transporter = null;
  }

  assertConfigured() {
    const { smtpHost, smtpUser, smtpPassword, from } = this.emailConfig;
    if (!smtpHost || !smtpUser || !smtpPassword || !from) {
      throw new AuthError(
        'Password reset email is not configured. Configure SMTP settings before using password recovery.',
        503,
        'EMAIL_NOT_CONFIGURED',
      );
    }
  }

  async sendPasswordResetEmail({ email, fullName, token, scope, schoolCode }) {
    this.assertConfigured();
    const { smtpHost, smtpPort, smtpUser, smtpPassword, from, appUrl } = this.emailConfig;
    const url = new URL('/reset-password', appUrl);
    url.searchParams.set('token', token);
    url.searchParams.set('scope', scope);
    if (scope === 'school') {
      url.searchParams.set('schoolCode', schoolCode);
    }

    if (!this.transporter) {
      this.transporter = this.createTransport({
        host: smtpHost,
        port: smtpPort,
        secure: smtpPort === 465,
        auth: { user: smtpUser, pass: smtpPassword },
      });
    }

    await this.transporter.sendMail({
      from,
      to: email,
      subject: 'Reset your SchoolSuite password',
      text: `Hello ${fullName},\n\nUse this link to reset your password. It expires soon:\n${url.toString()}\n\nIf you did not request this, you can ignore this email.`,
    });
  }
}

export const passwordResetEmailService = new PasswordResetEmailService();
