export type UserRole = "user" | "admin";

export interface UserRecord {
  readonly id: string;
  readonly email: string;
  readonly passwordHash: string;
  readonly role: UserRole;
  readonly createdAt: number;
}

/** Public projection safe to return over HTTP (never includes passwordHash). */
export interface PublicUser {
  readonly id: string;
  readonly email: string;
  readonly role: UserRole;
  readonly createdAt: number;
}

export type TokenKind = "session" | "api_key";

export interface IssuedToken {
  readonly tokenId: string;
  /** Plaintext bearer token, returned once at issuance and never persisted. */
  readonly token: string;
  readonly kind: TokenKind;
  readonly name: string;
  readonly expiresAt: number | null;
  readonly createdAt: number;
}

/** Trusted identity attached to a request after server-side authentication (ISO-01). */
export interface AuthContext {
  readonly userId: string;
  readonly email: string;
  readonly role: UserRole;
  readonly tokenId: string;
  readonly tokenKind: TokenKind;
}

export type AuthErrorCode =
  | "INVALID_INPUT"
  | "EMAIL_TAKEN"
  | "INVALID_CREDENTIALS"
  | "UNAUTHORIZED"
  | "TOKEN_NOT_FOUND";

export class AuthError extends Error {
  readonly code: AuthErrorCode;
  readonly httpStatus: number;

  constructor(code: AuthErrorCode, message: string, httpStatus: number) {
    super(message);
    this.name = "AuthError";
    this.code = code;
    this.httpStatus = httpStatus;
  }
}
