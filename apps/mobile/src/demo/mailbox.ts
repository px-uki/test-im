import type { DemoMailbox, MailMessageDetail } from '../contracts.ts';

// Independent offline snapshot of web's demo-inbox.ts at 4c7ff0d.
// UTC anchor replaces the Web seed's clock; no runtime cross-client imports.
const anchor = Date.parse('2026-12-26T12:00:00Z');
const seeds = [
  [52, 'Atlas Support <support@atlas.example>', 'Your export is ready', 'The CSV you requested is attached to this message.', true],
  [49, 'Morgan Lee <morgan@team.example>', 'Broadcast schedule', 'Let’s stage the update to 10% first, then everyone.', true],
  [5, 'Code Host <security@code.example>', 'New sign-in to your account', 'A new device signed in from Berlin, Germany. If this was you, no action is needed.', true],
  [3, 'Riley Chen <riley@team.example>', 'Onboarding checklist', 'I finished the DNS step; the records look green now. Next up is the sending test.', false],
  [2, 'Payments <billing@payments.example>', 'Your November invoice is ready', 'Invoice #4421 for Atlas Inc. is now available to download.', false],
  [0.5, 'Maya Chen <maya@atlas.example>', 'Re: The autumn release', 'Love the new reports. Can I export last month’s numbers? We need them for Thursday’s board review, ideally as a CSV.\n\nThanks, Maya', false],
] as const;

const messages: MailMessageDetail[] = seeds.map(([hoursAgo, from, subject, text_body, read], index) => ({
  id: index + 1, mailbox_id: 1, thread_id: index + 1,
  direction: 'inbound', status: 'received', from, to: ['admin@example.com'], cc: [],
  subject, text_body, html_body: '', read, starred: index === 5,
  placement: 'default', folder_id: null, label_ids: [], attachment_count: 0,
  trashed_at: null, created_at: new Date(anchor - hoursAgo * 3600000).toISOString(),
  message_id: `demo-${index + 1}@zmail.example`, in_reply_to: '', attachments: [],
}));

function copy(message: MailMessageDetail): MailMessageDetail {
  return { ...message, to: [...message.to], cc: [...message.cc], label_ids: [...message.label_ids], attachments: [] };
}

export const demoMailbox: DemoMailbox = {
  async listInbox(unread = false) {
    return {
      items: messages.filter(message => !unread || !message.read)
        .slice().sort((a, b) => b.created_at.localeCompare(a.created_at) || b.id - a.id).map(copy),
      has_more: false, next_cursor: null,
    };
  },
  async getMessage(id) {
    const message = messages.find(item => item.id === id);
    if (!message) throw new Error('not-found');
    return copy(message);
  },
};
