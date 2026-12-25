import { Resend } from 'resend';

let resendClient = null;
let cachedApiKey = null;

function getResendClient() {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!apiKey || apiKey === 're_your_resend_api_key') {
    const err = new Error('Email verification service is not configured');
    err.statusCode = 503;
    throw err;
  }

  if (!resendClient || cachedApiKey !== apiKey) {
    resendClient = new Resend(apiKey);
    cachedApiKey = apiKey;
  }

  return resendClient;
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeHeaderName(name) {
  return String(name || 'Online Store')
    .replace(/[\r\n<>"]/g, '')
    .trim() || 'Online Store';
}

/**
 * Send a white-label email verification link via Resend.
 *
 * @param {{ to: string, storeName: string, verifyUrl: string }} params
 */
export async function sendVerificationEmail({ to, storeName, verifyUrl }) {
  const client = getResendClient();
  const safeName = sanitizeHeaderName(storeName);
  const fromEmail = (process.env.RESEND_FROM_EMAIL || 'noreply@etoko.my.id').trim();

  const escapedStore = escapeHtml(safeName);
  const escapedUrl = escapeHtml(verifyUrl);

  const html = `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Verify your email</title>
  </head>
  <body style="margin:0;padding:0;background-color:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f172a;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:32px 16px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:520px;background-color:#ffffff;border:1px solid #e2e8f0;border-radius:16px;overflow:hidden;">
            <tr>
              <td style="padding:28px 32px;background-color:#0f172a;color:#ffffff;text-align:center;">
                <h1 style="margin:0;font-size:20px;font-weight:700;letter-spacing:-0.01em;">${escapedStore}</h1>
              </td>
            </tr>
            <tr>
              <td style="padding:32px;">
                <h2 style="margin:0 0 12px 0;font-size:18px;font-weight:700;color:#0f172a;">Verify your email address</h2>
                <p style="margin:0 0 24px 0;font-size:14px;line-height:1.6;color:#475569;">
                  Click the button below to confirm your email address for your <strong>${escapedStore}</strong> account. This verification link is valid for <strong>24 hours</strong>.
                </p>
                <table role="presentation" cellspacing="0" cellpadding="0" style="margin:0 auto 24px auto;">
                  <tr>
                    <td align="center" style="border-radius:10px;background-color:#0f172a;">
                      <a href="${escapedUrl}" target="_blank" rel="noreferrer" style="display:inline-block;padding:12px 28px;font-size:14px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:10px;">
                        Verify Email Address
                      </a>
                    </td>
                  </tr>
                </table>
                <p style="margin:0 0 8px 0;font-size:12px;color:#64748b;">
                  If the button does not work, copy and paste this link into your browser:
                </p>
                <p style="margin:0 0 24px 0;font-size:12px;word-break:break-all;color:#0f172a;">
                  <a href="${escapedUrl}" target="_blank" rel="noreferrer" style="color:#0f172a;text-decoration:underline;">${escapedUrl}</a>
                </p>
                <p style="margin:0;font-size:12px;color:#94a3b8;border-top:1px solid #f1f5f9;padding-top:16px;">
                  If you did not request this email from ${escapedStore}, you can safely ignore it.
                </p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  const { data, error } = await client.emails.send({
    from: `${safeName} <${fromEmail}>`,
    to: [to],
    subject: `Verify your email for ${safeName}`,
    html,
    text: `Verify your email for ${safeName}\n\nOpen this link to verify your email address (valid for 24 hours):\n${verifyUrl}\n\nIf you did not request this, you can safely ignore this email.`
  });

  if (error) {
    const err = new Error(error.message || 'Failed to send verification email');
    err.statusCode = 502;
    throw err;
  }

  return data;
}
