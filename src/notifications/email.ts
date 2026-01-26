import nodemailer from 'nodemailer';
import { AvailabilityChange, Settings, Route, FlightAvailability } from '../types';
import { getSettings, hasNotificationBeenSent, markNotificationSent } from '../database/db';

interface EmailResult {
  success: boolean;
  error?: string;
}

/**
 * Create a nodemailer transporter based on current settings.
 */
function createTransporter(settings: Settings) {
  return nodemailer.createTransport({
    host: settings.smtpHost,
    port: settings.smtpPort,
    secure: settings.smtpPort === 465,
    auth: {
      user: settings.smtpUser,
      pass: settings.smtpPass,
    },
  });
}

/**
 * Check if Resend is configured and should be used.
 */
function shouldUseResend(settings: Settings): boolean {
  return !!settings.resendApiKey && settings.resendApiKey !== '********';
}

/**
 * Check if SMTP is configured.
 */
function isSmtpConfigured(settings: Settings): boolean {
  return !!(settings.smtpHost && settings.smtpUser && settings.smtpPass);
}

/**
 * Send email using Resend API.
 */
async function sendViaResend(
  settings: Settings,
  to: string,
  subject: string,
  text: string,
  html: string
): Promise<EmailResult> {
  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${settings.resendApiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: 'Reward Seat Tracker <onboarding@resend.dev>',
        to: [to],
        subject,
        text,
        html,
      }),
    });

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      const errorMessage = (errorData as any).message || `HTTP ${response.status}`;
      return { success: false, error: `Resend API error: ${errorMessage}` };
    }

    return { success: true };
  } catch (error: any) {
    return { success: false, error: `Resend error: ${error.message}` };
  }
}

/**
 * Send a test email to verify settings are correct.
 */
export async function sendTestEmail(settings: Settings): Promise<EmailResult> {
  if (!settings.emailTo) {
    return { success: false, error: 'Email recipient not configured' };
  }

  // Check if at least one email method is configured
  const useResend = shouldUseResend(settings);
  const smtpConfigured = isSmtpConfigured(settings);

  if (!useResend && !smtpConfigured) {
    return { success: false, error: 'Email settings incomplete - configure either Resend API key or SMTP settings' };
  }

  const subject = 'Reward Seat Tracker - Test Email';
  const text = `This is a test email from your Reward Seat Tracker.

If you received this, your email notifications are configured correctly!

Email sent via: ${useResend ? 'Resend' : 'SMTP'}

---
Reward Seat Tracker`;
  const html = `
<!DOCTYPE html>
<html>
<head>
  <style>
    body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
    .container { max-width: 600px; margin: 0 auto; padding: 20px; }
    .header { background: #1a365d; color: white; padding: 20px; text-align: center; }
    .content { padding: 20px; background: #f7fafc; }
    .footer { padding: 15px; text-align: center; font-size: 12px; color: #666; }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <h1>Reward Seat Tracker</h1>
    </div>
    <div class="content">
      <p>This is a test email from your Reward Seat Tracker.</p>
      <p><strong>If you received this, your email notifications are configured correctly!</strong></p>
      <p style="color: #666; font-size: 14px;">Email sent via: ${useResend ? 'Resend' : 'SMTP'}</p>
    </div>
    <div class="footer">
      Reward Seat Tracker
    </div>
  </div>
</body>
</html>`;

  // Use Resend if configured, otherwise use SMTP
  if (useResend) {
    return sendViaResend(settings, settings.emailTo, subject, text, html);
  }

  // Use SMTP
  try {
    const transporter = createTransporter(settings);
    await transporter.sendMail({
      from: settings.smtpUser,
      to: settings.emailTo,
      subject,
      text,
      html,
    });
    return { success: true };
  } catch (error: any) {
    return { success: false, error: error.message || 'Failed to send email' };
  }
}

/**
 * Send notification emails for new availability.
 */
export async function sendAvailabilityNotification(
  changes: AvailabilityChange[]
): Promise<EmailResult> {
  const settings = getSettings();

  if (!settings.emailEnabled) {
    return { success: true }; // Silently skip if disabled
  }

  if (!settings.emailTo) {
    return { success: false, error: 'Email recipient not configured' };
  }

  // Check if at least one email method is configured
  const useResend = shouldUseResend(settings);
  const smtpConfigured = isSmtpConfigured(settings);

  if (!useResend && !smtpConfigured) {
    return { success: false, error: 'Email settings incomplete - configure either Resend API key or SMTP settings' };
  }

  // Filter out changes we've already notified about
  const newChanges = changes.filter(
    change => !hasNotificationBeenSent(change.flight.availabilityHash)
  );

  if (newChanges.length === 0) {
    return { success: true }; // Nothing new to notify
  }

  // Group changes by route
  const changesByRoute = new Map<number, AvailabilityChange[]>();
  for (const change of newChanges) {
    const routeId = change.route.id;
    if (!changesByRoute.has(routeId)) {
      changesByRoute.set(routeId, []);
    }
    changesByRoute.get(routeId)!.push(change);
  }

  try {
    let transporter: nodemailer.Transporter | null = null;
    if (!useResend) {
      transporter = createTransporter(settings);
    }

    // Send one email per route with new availability
    for (const [routeId, routeChanges] of changesByRoute) {
      const route = routeChanges[0].route;
      const subject = `New Reward Seats Found: ${route.origin} → ${route.destination}`;

      const textContent = formatTextEmail(route, routeChanges);
      const htmlContent = formatHtmlEmail(route, routeChanges);

      let result: EmailResult;
      if (useResend) {
        result = await sendViaResend(settings, settings.emailTo, subject, textContent, htmlContent);
      } else {
        await transporter!.sendMail({
          from: settings.smtpUser,
          to: settings.emailTo,
          subject,
          text: textContent,
          html: htmlContent,
        });
        result = { success: true };
      }

      if (!result.success) {
        return result;
      }

      // Mark notifications as sent
      for (const change of routeChanges) {
        markNotificationSent(
          change.flight.availabilityHash,
          route.name,
          change.flight.flightDate
        );
      }
    }

    return { success: true };
  } catch (error: any) {
    return { success: false, error: error.message || 'Failed to send email' };
  }
}

function formatTextEmail(route: Route, changes: AvailabilityChange[]): string {
  const lines: string[] = [];

  lines.push('═'.repeat(50));
  lines.push('');
  lines.push(`  NEW AVAILABILITY: ${route.origin} → ${route.destination}`);
  lines.push(`  Query: "${route.name}"`);
  lines.push('');
  lines.push('═'.repeat(50));
  lines.push('');

  for (const change of changes) {
    const f = change.flight;
    lines.push(`  ✈ ${formatDate(f.flightDate)}`);
    lines.push(`    ${f.flightNumbers} - ${f.operatingAirlines}`);

    if (f.departureTime && f.arrivalTime) {
      lines.push(`    Departs ${f.departureTime} → Arrives ${f.arrivalTime}`);
    }

    if (f.durationMinutes) {
      const duration = formatDuration(f.durationMinutes);
      const direct = f.isDirect ? 'Direct flight' : `${f.stops} stop${f.stops > 1 ? 's' : ''}`;
      lines.push(`    Duration: ${duration} · ${direct}`);
    }

    lines.push(`    ${formatCabinClass(f.cabinClass)}`);

    if (f.pointsRequired) {
      const taxes = f.taxesFees ? ` + $${f.taxesFees.toFixed(2)} taxes` : '';
      lines.push(`    ${f.pointsRequired.toLocaleString()} points${taxes}`);
    }

    lines.push('');
  }

  lines.push('═'.repeat(50));
  lines.push('');
  lines.push('  Book now: https://www.qantas.com/au/en/book-a-trip/flights.html');
  lines.push('');
  lines.push('  ⚠️  Reward seats can disappear quickly!');
  lines.push('');
  lines.push('═'.repeat(50));
  lines.push('');
  lines.push('This alert was sent by your Reward Seat Tracker.');
  lines.push('View all results: http://localhost:3000/results');

  return lines.join('\n');
}

function formatHtmlEmail(route: Route, changes: AvailabilityChange[]): string {
  const flightsHtml = changes.map(change => {
    const f = change.flight;
    const duration = f.durationMinutes ? formatDuration(f.durationMinutes) : '';
    const direct = f.isDirect ? 'Direct flight' : `${f.stops} stop${f.stops > 1 ? 's' : ''}`;
    const taxes = f.taxesFees ? ` + $${f.taxesFees.toFixed(2)} taxes` : '';
    const points = f.pointsRequired ? `${f.pointsRequired.toLocaleString()} points${taxes}` : '';

    return `
      <div style="background: white; border-radius: 8px; padding: 15px; margin-bottom: 15px; border-left: 4px solid #2563eb;">
        <div style="font-weight: bold; color: #1a365d; margin-bottom: 8px;">
          ✈️ ${formatDate(f.flightDate)}
        </div>
        <div style="margin-bottom: 5px;">
          <strong>${f.flightNumbers}</strong> - ${f.operatingAirlines}
        </div>
        ${f.departureTime && f.arrivalTime ? `
          <div style="color: #666; margin-bottom: 5px;">
            Departs ${f.departureTime} → Arrives ${f.arrivalTime}
          </div>
        ` : ''}
        ${duration ? `
          <div style="color: #666; margin-bottom: 5px;">
            ${duration} · ${direct}
          </div>
        ` : ''}
        <div style="display: inline-block; background: #dbeafe; color: #1e40af; padding: 3px 10px; border-radius: 4px; font-size: 13px; margin-bottom: 5px;">
          ${formatCabinClass(f.cabinClass)}
        </div>
        ${points ? `
          <div style="font-weight: bold; color: #059669; margin-top: 8px;">
            ${points}
          </div>
        ` : ''}
      </div>
    `;
  }).join('');

  return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
</head>
<body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; line-height: 1.6; color: #333; margin: 0; padding: 0; background: #f3f4f6;">
  <div style="max-width: 600px; margin: 0 auto; padding: 20px;">
    <div style="background: linear-gradient(135deg, #1a365d 0%, #2563eb 100%); color: white; padding: 25px; text-align: center; border-radius: 12px 12px 0 0;">
      <h1 style="margin: 0; font-size: 24px;">New Reward Seats Found!</h1>
      <p style="margin: 10px 0 0; opacity: 0.9; font-size: 16px;">
        ${route.origin} → ${route.destination}
      </p>
    </div>

    <div style="background: #e0e7ff; padding: 15px 20px; border-bottom: 1px solid #c7d2fe;">
      <strong>Query:</strong> "${route.name}"
    </div>

    <div style="padding: 20px; background: #f8fafc;">
      ${flightsHtml}
    </div>

    <div style="background: #fef3c7; padding: 15px 20px; text-align: center; border-top: 1px solid #fcd34d;">
      <p style="margin: 0; color: #92400e;">
        ⚠️ <strong>Reward seats can disappear quickly!</strong>
      </p>
    </div>

    <div style="padding: 20px; text-align: center;">
      <a href="https://www.qantas.com/au/en/book-a-trip/flights.html"
         style="display: inline-block; background: #dc2626; color: white; padding: 12px 30px; text-decoration: none; border-radius: 6px; font-weight: bold;">
        Book Now on Qantas
      </a>
    </div>

    <div style="padding: 15px; text-align: center; font-size: 12px; color: #666; border-top: 1px solid #e5e7eb;">
      <p style="margin: 0 0 10px;">This alert was sent by your Reward Seat Tracker</p>
      <a href="http://localhost:3000" style="color: #2563eb;">View all results</a>
    </div>
  </div>
</body>
</html>`;
}

function formatDate(dateStr: string): string {
  const date = new Date(dateStr);
  return date.toLocaleDateString('en-AU', {
    weekday: 'short',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

function formatDuration(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  return `${hours}h ${mins}m`;
}

function formatCabinClass(cabinClass: string): string {
  const map: Record<string, string> = {
    economy: 'Economy Class',
    premium_economy: 'Premium Economy',
    business: 'Business Class',
    first: 'First Class',
  };
  return map[cabinClass] || cabinClass;
}
