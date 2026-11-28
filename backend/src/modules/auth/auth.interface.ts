export const MailCodeType = ['reg', 'changeEmail', 'universal'] as const;
export type MailCodeKey = (typeof MailCodeType)[number];

export const MailLinkType = ['resetPwd'] as const;
export type MailLinkKey = (typeof MailLinkType)[number];

export interface MailPayload {
  to: string;
  subject: string;
  html: string;
}

export function isMailCodeKey(value: string): value is MailCodeKey {
  return (MailCodeType as readonly string[]).includes(value);
}

export function isMailLinkKey(value: string): value is MailLinkKey {
  return (MailLinkType as readonly string[]).includes(value);
}
