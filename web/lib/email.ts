import { SESClient, SendEmailCommand } from '@aws-sdk/client-ses'

const APP_URL = process.env.NEXT_PUBLIC_APP_URL ?? 'https://youtubeintelligent-scraper.netlify.app'
const FROM = 'YT Scraper <noreply@web-smart.co>'

function getSES() {
  return new SESClient({
    region: process.env.MY_AWS_REGION ?? 'eu-west-2',
    credentials: {
      accessKeyId: process.env.MY_AWS_ACCESS_KEY_ID!,
      secretAccessKey: process.env.MY_AWS_SECRET_ACCESS_KEY!,
    },
  })
}

const ALERT_EMAIL = process.env.ALERT_EMAIL ?? 'peteg@corsolutions.co.uk'

export async function sendJobFailureAlert({
  jobId,
  errorMessage,
  durationMs,
  metadata,
}: {
  jobId: string
  errorMessage: string
  durationMs?: number
  metadata?: Record<string, unknown>
}) {
  if (!process.env.MY_AWS_ACCESS_KEY_ID || !process.env.MY_AWS_SECRET_ACCESS_KEY) return

  const now = new Date().toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/London' })
  const duration = durationMs ? `${(durationMs / 1000).toFixed(1)}s` : 'unknown'
  const metaHtml = metadata
    ? Object.entries(metadata).map(([k, v]) => `<li><strong>${k}:</strong> ${String(v)}</li>`).join('')
    : ''

  const html = `<!DOCTYPE html>
<html lang="en">
<body style="margin:0;padding:0;background:#f0f0ed;font-family:Arial,sans-serif;">
<table width="100%" cellpadding="0" cellspacing="0" style="background:#f0f0ed;padding:48px 0;">
  <tr><td align="center">
    <table width="560" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:2px;">
      <tr><td style="padding:0;">
        <table width="100%" cellpadding="0" cellspacing="0">
          <tr>
            <td width="6" style="background:#dc2626;border-radius:2px 0 0 2px;">&nbsp;</td>
            <td style="padding:32px 36px 28px;">
              <p style="margin:0;font-size:15px;font-weight:900;color:#0f172a;">YT Scraper — Job Failure</p>
              <p style="margin:3px 0 0;font-size:10px;color:#94a3b8;letter-spacing:2px;text-transform:uppercase;">${now}</p>
            </td>
          </tr>
        </table>
      </td></tr>
      <tr><td style="padding:0 36px;"><hr style="border:none;border-top:1px solid #e2e8f0;margin:0;"></td></tr>
      <tr><td style="padding:36px 36px 16px;">
        <p style="margin:0 0 14px;display:inline-block;font-size:10px;font-weight:700;color:#ffffff;background:#dc2626;padding:3px 10px;letter-spacing:2px;text-transform:uppercase;border-radius:2px;">ALERT</p>
        <h1 style="margin:0 0 22px;font-size:24px;font-weight:900;color:#0f172a;">${jobId} failed</h1>
        <p style="margin:0 0 12px;font-size:13px;color:#475569;line-height:1.8;"><strong>Error:</strong> ${errorMessage}</p>
        <p style="margin:0 0 12px;font-size:13px;color:#475569;"><strong>Duration:</strong> ${duration}</p>
        ${metaHtml ? `<ul style="margin:0 0 12px;padding-left:20px;font-size:13px;color:#475569;">${metaHtml}</ul>` : ''}
        <a href="${APP_URL}/scheduling" style="display:inline-block;background:#0f172a;color:#ffffff;text-decoration:none;font-size:11px;font-weight:700;padding:12px 24px;border-radius:2px;letter-spacing:1.5px;text-transform:uppercase;">VIEW SCHEDULE</a>
      </td></tr>
      <tr><td style="background:#f8fafc;border-top:1px solid #e2e8f0;border-radius:0 0 2px 2px;padding:16px 36px;">
        <p style="margin:0;font-size:10px;color:#94a3b8;">Automated alert from YT Scraper pipeline monitoring</p>
      </td></tr>
    </table>
  </td></tr>
</table>
</body></html>`

  try {
    const ses = getSES()
    await ses.send(new SendEmailCommand({
      Source: FROM,
      Destination: { ToAddresses: [ALERT_EMAIL] },
      Message: {
        Subject: { Data: `[YT Scraper] ${jobId} FAILED — ${now}`, Charset: 'UTF-8' },
        Body: { Html: { Data: html, Charset: 'UTF-8' } },
      },
    }))
  } catch (err) {
    console.error('[email] Failed to send job failure alert:', err)
  }
}

export async function sendTeamInviteEmail({
  toEmail,
  toName,
  invitedByName,
  teamName,
  inviteCode,
  userExists,
}: {
  toEmail: string
  toName: string | null
  invitedByName: string
  teamName: string
  inviteCode: string
  userExists: boolean
}) {
  if (!process.env.MY_AWS_ACCESS_KEY_ID || !process.env.MY_AWS_SECRET_ACCESS_KEY) {
    return { error: new Error('AWS SES credentials not set') }
  }

  const joinUrl = userExists
    ? `${APP_URL}/teams?code=${inviteCode}`
    : `${APP_URL}/register?code=${inviteCode}`

  const greeting = toName ? `Hi ${toName},` : 'Hi,'

  const today = new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
  const heading = userExists
    ? `You've been invited to join ${teamName}`
    : `${invitedByName} wants you on ${teamName}`
  const body1 = userExists
    ? `${invitedByName} has added you to the team <strong style="color:#0f172a">${teamName}</strong> on YT Scraper. Your account is ready — click below to accept and start collaborating on shared YouTube collections and AI analysis.`
    : `${invitedByName} has invited you to collaborate on <strong style="color:#0f172a">${teamName}</strong>. Create your free account to get access to AI-powered YouTube channel analysis, transcript search, and relevance scoring.`
  const ctaLabel = userExists ? 'JOIN TEAM' : 'CREATE ACCOUNT &amp; JOIN'

  const html = `<!DOCTYPE html>
<html lang="en">
<body style="margin:0;padding:0;background:#f0f0ed;font-family:Arial,sans-serif;">

<table width="100%" cellpadding="0" cellspacing="0" style="background:#f0f0ed;padding:48px 0;">
  <tr>
    <td align="center">
      <table width="560" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:2px;">

        <!-- Header: left navy bar + sender name/role + date -->
        <tr>
          <td style="padding:0;">
            <table width="100%" cellpadding="0" cellspacing="0">
              <tr>
                <td width="6" style="background:#0f172a;border-radius:2px 0 0 2px;">&nbsp;</td>
                <td style="padding:32px 36px 28px;">
                  <table width="100%" cellpadding="0" cellspacing="0">
                    <tr>
                      <td>
                        <p style="margin:0;font-size:15px;font-weight:900;color:#0f172a;">YT Scraper</p>
                        <p style="margin:3px 0 0;font-size:10px;color:#94a3b8;letter-spacing:2px;text-transform:uppercase;">AI-powered YouTube Intelligence</p>
                      </td>
                      <td align="right" style="vertical-align:top;">
                        <p style="margin:0;font-size:10px;color:#cbd5e1;letter-spacing:1px;text-transform:uppercase;">${today}</p>
                      </td>
                    </tr>
                  </table>
                </td>
              </tr>
            </table>
          </td>
        </tr>

        <!-- Divider -->
        <tr>
          <td style="padding:0 36px;">
            <hr style="border:none;border-top:1px solid #e2e8f0;margin:0;">
          </td>
        </tr>

        <!-- Content -->
        <tr>
          <td style="padding:36px 36px 16px;">

            <p style="margin:0 0 14px;display:inline-block;font-size:10px;font-weight:700;color:#ffffff;background:#0f172a;padding:3px 10px;letter-spacing:2px;text-transform:uppercase;border-radius:2px;">
              Team Invite
            </p>

            <h1 style="margin:0 0 22px;font-size:24px;font-weight:900;color:#0f172a;line-height:1.3;letter-spacing:-0.5px;">
              ${heading}
            </h1>

            <p style="margin:0 0 28px;font-size:13px;color:#475569;line-height:1.8;">
              ${body1}
            </p>

            <a href="${joinUrl}"
               style="display:inline-block;background:#0f172a;color:#ffffff;text-decoration:none;font-size:11px;font-weight:700;padding:12px 24px;border-radius:2px;letter-spacing:1.5px;text-transform:uppercase;">
              ${ctaLabel}
            </a>

            <p style="margin:28px 0 0;font-size:12px;color:#94a3b8;">
              Or enter invite code <strong style="font-family:monospace;color:#0f172a;letter-spacing:2px;font-size:13px;">${inviteCode}</strong> at ${APP_URL}/teams
            </p>

          </td>
        </tr>

        <!-- Signature -->
        <tr>
          <td style="padding:28px 36px 32px;">
            <p style="margin:0;font-size:13px;color:#94a3b8;">Kind regards,</p>
            <p style="margin:4px 0 0;font-size:13px;font-weight:700;color:#0f172a;">The YT Scraper Team</p>
          </td>
        </tr>

        <!-- Footer -->
        <tr>
          <td style="background:#f8fafc;border-top:1px solid #e2e8f0;border-radius:0 0 2px 2px;padding:16px 36px;">
            <table width="100%" cellpadding="0" cellspacing="0">
              <tr>
                <td>
                  <a href="${APP_URL}" style="font-size:10px;color:#94a3b8;text-decoration:none;letter-spacing:1px;">YT Scraper</a>
                </td>
                <td align="right">
                  <a href="mailto:noreply@web-smart.co" style="font-size:10px;color:#94a3b8;text-decoration:none;">noreply@web-smart.co</a>
                </td>
              </tr>
            </table>
          </td>
        </tr>

      </table>
    </td>
  </tr>
</table>

</body>
</html>`

  try {
    const ses = getSES()
    await ses.send(new SendEmailCommand({
      Source: FROM,
      Destination: { ToAddresses: [toEmail] },
      Message: {
        Subject: { Data: `${invitedByName} invited you to join ${teamName}`, Charset: 'UTF-8' },
        Body: { Html: { Data: html, Charset: 'UTF-8' } },
      },
    }))
    return { error: null }
  } catch (err: any) {
    return { error: err }
  }
}
