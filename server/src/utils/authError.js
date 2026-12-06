export class AuthError extends Error {
  constructor(message, statusCode = 401, code = 'AUTHENTICATION_FAILED') {
    super(message);
    this.name = 'AuthError';
    this.statusCode = statusCode;
    this.code = code;
  }
}
