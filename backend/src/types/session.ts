import type { Session, SessionData } from 'express-session';

export interface MailCodeState {
  email: string;
  code: string;
  expire: number;
  attempts: number;
  sentAt: number;
}

declare module 'express-session' {
  interface SessionData {
    login?: boolean;
    uid?: number;
    email?: string;
    // WebAuthn challenge 与临时用户名
    NyaChallenge?: string;
    _uname?: string;
    reg?: MailCodeState | null;
    changeEmail?: MailCodeState | null;
    universal?: MailCodeState | null;
    resetPwd?: MailCodeState | null;
  }
}

// @types/express-session 中 Express.Request.session 的类型即为该组合
export type AppSession = Session & Partial<SessionData>;
