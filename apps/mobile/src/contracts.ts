import type { InboxListPage, MailMessageDetail } from '../../../packages/mail-core/src/transport.ts';

export type { InboxListPage, MailMessageDetail, MailMessageSummary } from '../../../packages/mail-core/src/transport.ts';

export interface DemoSession {
  schemaVersion: 1;
  userId: 'demo-admin';
  issuedAtMs: number;
  expiresAtMs: number;
}

export interface SessionStorage {
  read(): Promise<string | null>;
  write(value: string): Promise<void>;
  clear(): Promise<void>;
}

export interface DemoMailbox {
  listInbox(unread?: boolean): Promise<InboxListPage>;
  getMessage(id: number): Promise<MailMessageDetail>;
}

// Reserved for the independently implemented mailbox navigation surface (R-9).
export interface MailboxPosition {
  filter: 'all' | 'unread';
  messageId: number | null;
  firstVisibleId: number | null;
  offset: number;
}
