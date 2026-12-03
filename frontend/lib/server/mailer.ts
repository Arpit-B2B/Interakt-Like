import nodemailer from 'nodemailer';

export interface SmtpConfig {
  configured: boolean;
  host: string;
  port: number;
  secure: boolean;
  user: string;
  pass: string;
  fromName: string;
  fromEmail: string;
}

export function getSmtpConfig(): SmtpConfig {
  const host = (process.env.SMTP_HOST || 'smtp.office365.com').trim();
  const port = Number(process.env.SMTP_PORT || 587);
  const secure = process.env.SMTP_SECURE === 'true';
  const user = (process.env.SMTP_USER || '').trim();
  const pass = (process.env.SMTP_PASS || '').trim();
  const fromName = (process.env.SMTP_FROM_NAME || 'B Chat Security').trim();
  const fromEmail = (process.env.SMTP_FROM_EMAIL || user).trim();

  return {
    configured: Boolean(host && port > 0 && user && pass && fromEmail),
    host,
    port,
    secure,
    user,
    pass,
    fromName,
    fromEmail,
  };
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export async function sendMail(input: {
  to: string;
  subject: string;
  text: string;
  html: string;
}): Promise<void> {
  const cfg = getSmtpConfig();
  if (!cfg.configured) {
    throw new Error('SMTP mail credentials are not configured on the server.');
  }

  const transporter = nodemailer.createTransport({
    host: cfg.host,
    port: cfg.port,
    secure: cfg.secure,
    requireTLS: !cfg.secure,
    auth: {
      user: cfg.user,
      pass: cfg.pass,
    },
    connectionTimeout: 12000,
    greetingTimeout: 12000,
    socketTimeout: 15000,
  });

  await transporter.sendMail({
    from: `"${cfg.fromName}" <${cfg.fromEmail}>`,
    to: input.to,
    subject: input.subject,
    text: input.text,
    html: input.html,
  });
}

export async function sendLoginOtpEmail(input: {
  to: string;
  userName: string;
  otpCode: string;
  workspaceName: string;
  expiresMinutes: number;
}): Promise<void> {
  const safeName = escapeHtml(input.userName || 'Team Member');
  const safeWorkspace = escapeHtml(input.workspaceName || 'B Chat');
  const safeOtp = escapeHtml(input.otpCode);

  const subject = `${input.otpCode} is your ${input.workspaceName || 'B Chat'} verification code`;
  const text = [
    `Hello ${input.userName || 'Team Member'},`,
    '',
    `Your two-factor verification code for ${input.workspaceName || 'B Chat'} is: ${input.otpCode}`,
    '',
    `This code expires in ${input.expiresMinutes} minutes.`,
    'If you did not try to sign in, you can safely ignore this email and change your password immediately.',
  ].join('\n');

  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif; background:#f8fafc; padding:32px 16px; color:#0f172a;">
      <div style="max-width:480px; margin:0 auto; background:#ffffff; border:1px solid #e2e8f0; border-radius:16px; overflow:hidden; box-shadow:0 4px 16px rgba(15,23,42,0.06);">
        <div style="background:#0f172a; padding:20px 24px; color:#ffffff;">
          <div style="font-size:12px; font-weight:700; letter-spacing:0.08em; text-transform:uppercase; color:#34d399;">${safeWorkspace} Security</div>
          <h1 style="margin:6px 0 0; font-size:18px; font-weight:700;">Login Verification Code</h1>
        </div>
        <div style="padding:24px;">
          <p style="margin:0 0 12px; font-size:14px; color:#334155;">Hello <strong>${safeName}</strong>,</p>
          <p style="margin:0 0 20px; font-size:14px; color:#475569; line-height:1.6;">
            Use the one-time password below to complete your sign-in to <strong>${safeWorkspace}</strong>:
          </p>
          <div style="background:#f1f5f9; border:1px solid #cbd5e1; border-radius:12px; padding:16px; text-align:center; margin:0 0 20px;">
            <span style="font-family: 'SFMono-Regular', Consolas, monospace; font-size:32px; font-weight:800; letter-spacing:8px; color:#0f172a;">${safeOtp}</span>
          </div>
          <p style="margin:0 0 8px; font-size:13px; color:#64748b;">
            This verification code will expire in <strong>${input.expiresMinutes} minutes</strong>.
          </p>
          <p style="margin:0; font-size:12px; color:#94a3b8; line-height:1.5;">
            Never share this code with anyone. If you did not initiate this sign-in attempt, reset your account password immediately.
          </p>
        </div>
      </div>
    </div>
  `;

  await sendMail({
    to: input.to,
    subject,
    text,
    html,
  });
}
