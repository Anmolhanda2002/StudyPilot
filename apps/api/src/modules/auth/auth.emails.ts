import type { MailMessage } from '../../core/mailer.js';

/**
 * Transactional email templates. Each returns a plain-text body (always delivered) and a simple,
 * inline-styled HTML version that renders in every mail client.
 */

const APP_NAME = 'StudyPilot';

function escapeHtml(value: string): string {
  return value.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  );
}

function layout(opts: {
  heading: string;
  paragraphs: string[];
  button?: { label: string; url: string };
  footer: string;
}): string {
  const p = (text: string) =>
    `<p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#334155">${text}</p>`;
  const button = opts.button
    ? `<p style="margin:24px 0"><a href="${escapeHtml(opts.button.url)}" style="display:inline-block;background:#4f46e5;color:#ffffff;text-decoration:none;font-weight:600;font-size:15px;padding:12px 22px;border-radius:8px">${escapeHtml(opts.button.label)}</a></p>
       <p style="margin:0 0 16px;font-size:13px;line-height:1.5;color:#64748b">If the button doesn't work, copy this link into your browser:<br><a href="${escapeHtml(opts.button.url)}" style="color:#4f46e5;word-break:break-all">${escapeHtml(opts.button.url)}</a></p>`
    : '';
  return `<!DOCTYPE html>
<html><body style="margin:0;padding:0;background:#f1f5f9;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f1f5f9;padding:32px 12px">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:12px;padding:32px">
        <tr><td>
          <p style="margin:0 0 24px;font-size:18px;font-weight:700;color:#4f46e5">${APP_NAME}</p>
          <h1 style="margin:0 0 16px;font-size:20px;color:#0f172a">${escapeHtml(opts.heading)}</h1>
          ${opts.paragraphs.map(p).join('\n')}
          ${button}
          <p style="margin:24px 0 0;font-size:12px;line-height:1.5;color:#94a3b8">${escapeHtml(opts.footer)}</p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body></html>`;
}

export function welcomeEmail(
  to: string,
  name: string,
  verifyUrl: string,
  ttlHours: number,
): MailMessage {
  return {
    to,
    subject: `Welcome to ${APP_NAME}! Please verify your email`,
    text:
      `Hi ${name},\n\nWelcome to ${APP_NAME}! Your account has been created.\n\n` +
      `Please confirm your email address by opening this link (valid for ${ttlHours} hours):\n\n${verifyUrl}\n\n` +
      `If you didn't create this account, you can ignore this email.`,
    html: layout({
      heading: `Welcome, ${name}!`,
      paragraphs: [
        `Your ${APP_NAME} account has been created. You can start studying right away.`,
        `Please confirm your email address so we can reach you about your account, such as password resets.`,
      ],
      button: { label: 'Verify my email', url: verifyUrl },
      footer: `This link is valid for ${ttlHours} hours. If you didn't create this account, you can ignore this email.`,
    }),
  };
}

export function verifyEmail(
  to: string,
  name: string,
  verifyUrl: string,
  ttlHours: number,
): MailMessage {
  return {
    to,
    subject: `Verify your ${APP_NAME} email`,
    text:
      `Hi ${name},\n\nPlease confirm your email address by opening this link (valid for ${ttlHours} hours):\n\n` +
      `${verifyUrl}\n\nIf you didn't ask for this, you can ignore this email.`,
    html: layout({
      heading: 'Verify your email',
      paragraphs: [`Hi ${escapeHtml(name)}, please confirm your email address.`],
      button: { label: 'Verify my email', url: verifyUrl },
      footer: `This link is valid for ${ttlHours} hours. If you didn't ask for this, you can ignore this email.`,
    }),
  };
}

export function passwordResetEmail(
  to: string,
  name: string,
  resetUrl: string,
  ttlMinutes: number,
): MailMessage {
  return {
    to,
    subject: 'Reset your password',
    text:
      `Hi ${name},\n\nUse the link below to reset your password. It expires in ${ttlMinutes} minutes.\n\n` +
      `${resetUrl}\n\nIf you did not request this, you can ignore this email.`,
    html: layout({
      heading: 'Reset your password',
      paragraphs: [`Hi ${escapeHtml(name)}, we received a request to reset your password.`],
      button: { label: 'Choose a new password', url: resetUrl },
      footer: `This link expires in ${ttlMinutes} minutes. If you did not request this, you can ignore this email.`,
    }),
  };
}
