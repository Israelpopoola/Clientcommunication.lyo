import { Resend } from 'resend';

const PORTAL_URL = 'https://lyoclientcomm.vercel.app/portal';

export async function sendPortalInvite({
  email,
  name,
}: {
  email: string;
  name: string;
}) {
  const resend = new Resend(process.env.RESEND_API_KEY);
  const firstName = name?.split(' ')[0] || 'there';

  await resend.emails.send({
    from: 'Sterling Tax Advisory <onboarding@resend.dev>',
    to: email,
    subject: 'Your Sterling Tax Advisory client portal is ready',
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
                Hi ${firstName}, your portal is ready
              </p>
              <p style="margin:0 0 24px;font-size:15px;color:#555;line-height:1.6;">
                Your WhatsApp has been linked to your client account. You can also access your portal on the web to view your conversation history and message your advisory team.
              </p>
              <table cellpadding="0" cellspacing="0" style="margin-bottom:28px;">
                <tr>
                  <td style="background:#111;border-radius:6px;padding:12px 24px;">
                    <a href="${PORTAL_URL}" style="color:#ffffff;font-size:14px;font-weight:600;text-decoration:none;">
                      Open client portal →
                    </a>
                  </td>
                </tr>
              </table>
              <table cellpadding="0" cellspacing="0" style="background:#f5f5f5;border-radius:6px;padding:16px;width:100%;margin-bottom:24px;">
                <tr>
                  <td>
                    <p style="margin:0 0 6px;font-size:12px;color:#999;text-transform:uppercase;letter-spacing:0.05em;">Your login details</p>
                    <p style="margin:0 0 4px;font-size:14px;color:#333;"><strong>Portal:</strong> ${PORTAL_URL}</p>
                    <p style="margin:0;font-size:14px;color:#333;"><strong>Email:</strong> ${email}</p>
                  </td>
                </tr>
              </table>
              <p style="margin:0;font-size:13px;color:#999;line-height:1.6;">
                Your password was set when your account was created. If you've forgotten it, use the login page to reset it.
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
