// Vercel Serverless Function (/api/notify-reservation)
// Benachrichtigt bei neuen 'pending'-Anfragen den Gast (Eingangsbestätigung) UND das Restaurant,
// sowie den Gast bei 'confirmed' oder 'declined'.

import nodemailer from 'nodemailer';

const RESTAURANT_EMAIL = process.env.RESTAURANT_NOTIFY_EMAIL || 'rp.scholl@googlemail.com';
const SMTP_USER = process.env.SMTP_USER || process.env.GMAIL_USER || RESTAURANT_EMAIL;
const SMTP_PASS = process.env.SMTP_PASS || process.env.GMAIL_APP_PASSWORD || process.env.EMAIL_APP_PASSWORD;

function createTransporter() {
  if (process.env.SMTP_HOST) {
    return nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT || 587),
      secure: String(process.env.SMTP_SECURE || '').toLowerCase() === 'true',
      auth: {
        user: SMTP_USER,
        pass: SMTP_PASS,
      },
    });
  }

  return nodemailer.createTransport({
    service: 'gmail',
    auth: {
      user: SMTP_USER,
      pass: SMTP_PASS,
    },
  });
}

function formatDateGerman(dateStr) {
  if (!dateStr) return '';
  const parts = String(dateStr).split('-');
  if (parts.length !== 3) return dateStr;
  return `${parts[2]}.${parts[1]}.${parts[0]}`;
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  if (!SMTP_USER || !SMTP_PASS) {
    return res.status(500).json({
      error: 'SMTP-/Mail-Zugangsdaten fehlen in den Vercel Environment Variables (SMTP_USER / SMTP_PASS bzw. GMAIL_APP_PASSWORD).',
    });
  }

  try {
    const transporter = createTransporter();
    const fromAddress = process.env.MAIL_FROM || `Restaurant Schloss Ardeck <${SMTP_USER}>`;

    const {
      type,
      bookingCode,
      date,
      time,
      guests,
      area,
      tableDisplay,
      guestName,
      guestPhone,
      guestEmail,
      notes,
    } = req.body || {};

    const formattedDate = formatDateGerman(date);
    const safeName = escapeHtml(guestName);
    const safePhone = escapeHtml(guestPhone);
    const safeEmail = escapeHtml(guestEmail);
    const safeArea = escapeHtml(area);
    const safeTable = escapeHtml(tableDisplay);
    const safeCode = escapeHtml(bookingCode);
    const safeNotes = notes ? escapeHtml(notes) : '';

    if (type === 'pending') {
      const mailTasks = [
        transporter.sendMail({
          from: fromAddress,
          to: RESTAURANT_EMAIL,
          ...(guestEmail ? { replyTo: guestEmail } : {}),
          subject: `Neue Reservierungsanfrage (${safeCode}) · ${formattedDate} um ${escapeHtml(time)} Uhr`,
          html: `
            <div style="font-family: Arial, sans-serif; color: #1C1E1D; line-height: 1.5;">
              <h2 style="color: #1E2D24; margin-bottom: 8px;">Neue offene Reservierungsanfrage</h2>
              <p>Es liegt eine neue Online-Anfrage vor, die im Dashboard bestätigt oder abgelehnt werden kann:</p>
              <table style="border-collapse: collapse; margin: 12px 0;">
                <tr><td style="padding: 4px 12px 4px 0; font-weight: bold;">Buchungscode:</td><td>${safeCode}</td></tr>
                <tr><td style="padding: 4px 12px 4px 0; font-weight: bold;">Datum &amp; Uhrzeit:</td><td>${formattedDate} · ${escapeHtml(time)} Uhr</td></tr>
                <tr><td style="padding: 4px 12px 4px 0; font-weight: bold;">Personen:</td><td>${escapeHtml(guests)}</td></tr>
                <tr><td style="padding: 4px 12px 4px 0; font-weight: bold;">Bereich / Tisch:</td><td>${safeArea} (${safeTable})</td></tr>
                <tr><td style="padding: 4px 12px 4px 0; font-weight: bold;">Gast:</td><td>${safeName}</td></tr>
                <tr><td style="padding: 4px 12px 4px 0; font-weight: bold;">Telefon:</td><td>${safePhone}</td></tr>
                <tr><td style="padding: 4px 12px 4px 0; font-weight: bold;">E-Mail:</td><td>${safeEmail || '–'}</td></tr>
                ${safeNotes ? `<tr><td style="padding: 4px 12px 4px 0; font-weight: bold;">Notiz:</td><td>${safeNotes}</td></tr>` : ''}
              </table>
            </div>
          `,
        }),
      ];

      if (guestEmail) {
        mailTasks.push(
          transporter.sendMail({
            from: fromAddress,
            to: guestEmail,
            replyTo: RESTAURANT_EMAIL,
            subject: `Reservierungsanfrage eingegangen · Restaurant Schloss Ardeck (${safeCode})`,
            html: `
              <div style="font-family: Arial, sans-serif; color: #1C1E1D; line-height: 1.6; max-width: 560px;">
                <h2 style="color: #1E2D24; margin-bottom: 6px;">Vielen Dank für Ihre Reservierungsanfrage</h2>
                <p>Liebe/r ${safeName},</p>
                <p>wir haben Ihre Reservierungsanfrage für das <strong>Restaurant Schloss Ardeck</strong> erhalten. Ihre Anfrage ist zunächst als <strong>offen (in Prüfung)</strong> hinterlegt – sobald wir Ihren Tisch freigegeben haben, erhalten Sie eine separate Bestätigung per E-Mail.</p>
                <div style="background: #FAF9F6; border: 1px solid #E2DFD7; border-radius: 10px; padding: 14px 16px; margin: 14px 0;">
                  <p style="margin: 4px 0;"><strong>Buchungscode:</strong> ${safeCode}</p>
                  <p style="margin: 4px 0;"><strong>Datum:</strong> ${formattedDate}</p>
                  <p style="margin: 4px 0;"><strong>Uhrzeit:</strong> ${escapeHtml(time)} Uhr</p>
                  <p style="margin: 4px 0;"><strong>Personen:</strong> ${escapeHtml(guests)}</p>
                  <p style="margin: 4px 0;"><strong>Bereich:</strong> ${safeArea}</p>
                  ${safeNotes ? `<p style="margin: 4px 0;"><strong>Notiz:</strong> ${safeNotes}</p>` : ''}
                </div>
                <p>Bei Fragen oder Änderungswünschen erreichen Sie uns telefonisch unter <strong>0 67 25 - 42 44</strong>.</p>
                <p style="margin-top: 18px;">Herzliche Grüße<br/><strong>Ihr Team vom Restaurant Schloss Ardeck</strong><br/>Schlossgasse 16 · 55435 Gau-Algesheim</p>
              </div>
            `,
          })
        );
      }

      await Promise.all(mailTasks);
      return res.status(200).json({ ok: true });
    }

    if (type === 'confirmed') {
      if (!guestEmail) {
        return res.status(200).json({ ok: true, skipped: 'no guestEmail' });
      }

      await transporter.sendMail({
        from: fromAddress,
        to: guestEmail,
        replyTo: RESTAURANT_EMAIL,
        subject: `Reservierungsbestätigung · Restaurant Schloss Ardeck (${safeCode})`,
        html: `
          <div style="font-family: Arial, sans-serif; color: #1C1E1D; line-height: 1.6; max-width: 560px;">
            <h2 style="color: #1E2D24; margin-bottom: 6px;">Ihre Reservierung ist bestätigt</h2>
            <p>Liebe/r ${safeName},</p>
            <p>wir freuen uns sehr, Ihren Tisch im <strong>Restaurant Schloss Ardeck</strong> zu bestätigen:</p>
            <div style="background: #FAF9F6; border: 1px solid #E2DFD7; border-radius: 10px; padding: 14px 16px; margin: 14px 0;">
              <p style="margin: 4px 0;"><strong>Buchungscode:</strong> ${safeCode}</p>
              <p style="margin: 4px 0;"><strong>Datum:</strong> ${formattedDate}</p>
              <p style="margin: 4px 0;"><strong>Uhrzeit:</strong> ${escapeHtml(time)} Uhr</p>
              <p style="margin: 4px 0;"><strong>Personen:</strong> ${escapeHtml(guests)}</p>
              <p style="margin: 4px 0;"><strong>Bereich:</strong> ${safeArea}</p>
              ${safeNotes ? `<p style="margin: 4px 0;"><strong>Notiz:</strong> ${safeNotes}</p>` : ''}
            </div>
            <p>Falls sich etwas ändert oder Sie uns nicht erreichen können, geben Sie uns bitte kurz telefonisch unter <strong>0 67 25 - 42 44</strong> Bescheid.</p>
            <p style="margin-top: 18px;">Herzliche Grüße<br/><strong>Ihr Team vom Restaurant Schloss Ardeck</strong><br/>Schlossgasse 16 · 55435 Gau-Algesheim</p>
          </div>
        `,
      });

      return res.status(200).json({ ok: true });
    }

    if (type === 'declined') {
      if (!guestEmail) {
        return res.status(200).json({ ok: true, skipped: 'no guestEmail' });
      }

      await transporter.sendMail({
        from: fromAddress,
        to: guestEmail,
        replyTo: RESTAURANT_EMAIL,
        subject: `Rückmeldung zu Ihrer Reservierung · Restaurant Schloss Ardeck (${safeCode})`,
        html: `
          <div style="font-family: Arial, sans-serif; color: #1C1E1D; line-height: 1.6; max-width: 560px;">
            <h2 style="color: #1E2D24; margin-bottom: 6px;">Absage Ihrer Reservierung</h2>
            <p>Guten Tag ${safeName},</p>
            <p>vielen Dank für Ihre Reservierungsanfrage im <strong>Restaurant Schloss Ardeck</strong> für den <strong>${formattedDate}</strong> um <strong>${escapeHtml(time)} Uhr</strong> (${escapeHtml(guests)} ${Number(guests) === 1 ? 'Person' : 'Personen'}, Code: <strong>${safeCode}</strong>).</p>
            <p>Leider müssen wir Ihnen mitteilen, dass wir Ihre Reservierung zu diesem Zeitpunkt nicht annehmen bzw. aufrechterhalten können, da unsere Tische vergeben sind.</p>
            <p>Gerne schauen wir gemeinsam nach einer alternativen Uhrzeit oder einem anderen Tag – rufen Sie uns hierfür gerne unter <strong>0 67 25 - 42 44</strong> an.</p>
            <p style="margin-top: 18px;">Herzliche Grüße<br/><strong>Ihr Team vom Restaurant Schloss Ardeck</strong><br/>Schlossgasse 16 · 55435 Gau-Algesheim</p>
          </div>
        `,
      });

      return res.status(200).json({ ok: true });
    }

    return res.status(400).json({ error: 'Ungültiger Benachrichtigungstyp' });
  } catch (err) {
    console.error('Server error in notify-reservation:', err);
    return res.status(500).json({ error: err?.message || 'Interner Serverfehler' });
  }
}
