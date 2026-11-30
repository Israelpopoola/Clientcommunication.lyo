import { Resend } from 'resend';
import { APP_URL, EMAIL_FROM } from '@/lib/config';
import { escapeHtml } from '@/lib/utils/escape-html';

export async function sendFirmWelcome({
  email,
  firstName,
  firmName,
}: {
  email: string;
  firstName: string;
  firmName: string;
}) {
  const resend = new Resend(process.env.RESEND_API_KEY);
  const safeFirstName = escapeHtml(firstName);
  const safeFirmName = escapeHtml(firmName);

  await resend.emails.send({
    from: EMAIL_FROM,
    to: email,
    subject: `Welcome to Lyo CC — ${firmName} is ready`,
    html: `
<!DOCTYPE html>
<html>
<body style="margin:0;padding:0;background:#f9f9f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="padding:40px 0;">
    <tr>
      <td align="center">
        <table width="520" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:8px;padding:40px;border:1px solid #e8e8e8;">
          <tr>
            <td style="padding-bottom:24px;border-bottom:1px solid #f0f0f0;">
              <div style="width:32px;height:32px;background:#111;border-radius:6px;display:inline-flex;align-items:center;justify-content:center;">
                <span style="color:white;font-size:16px;font-weight:700;line-height:32px;display:block;text-align:center;">L</span>
              </div>
            </td>
          </tr>
          <tr>
            <td style="padding-top:28px;">
              <p style="margin:0 0 16px;font-size:20px;font-weight:600;color:#111;letter-spacing:-0.02em;">
                Welcome, ${safeFirstName}. ${safeFirmName} is live.
              </p>
              <p style="margin:0 0 24px;font-size:15px;color:#555;line-height:1.6;">
                Your firm dashboard is ready. Invite clients, configure Leo, and start handling conversations — all from one place.
              </p>
              <table cellpadding="0" cellspacing="0" style="margin-bottom:28px;">
                <tr>
                  <td style="background:#111;border-radius:6px;padding:12px 24px;">
                    <a href="${APP_URL}/dashboard" style="color:#ffffff;font-size:14px;font-weight:600;text-decoration:none;">
                      Open your dashboard →
                    </a>
                  </td>
                </tr>
              </table>
              <table cellpadding="0" cellspacing="0" style="background:#f5f5f5;border-radius:6px;padding:16px;width:100%;margin-bottom:24px;">
                <tr>
                  <td>
                    <p style="margin:0 0 6px;font-size:12px;color:#999;text-transform:uppercase;letter-spacing:0.05em;">Your login</p>
                    <p style="margin:0 0 4px;font-size:14px;color:#333;"><strong>Dashboard:</strong> ${APP_URL}/login</p>
                    <p style="margin:0;font-size:14px;color:#333;"><strong>Email:</strong> ${escapeHtml(email)}</p>
                  </td>
                </tr>
              </table>
              <p style="margin:0;font-size:13px;color:#999;line-height:1.6;">
                Need help? Reply to this email and we'll get back to you.
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
    `.trim(),
  });
}
