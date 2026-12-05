// Vercel Serverless Function (/api/notify-reservation)
// Benachrichtigt das Restaurant bei neuen 'pending'-Anfragen und den Gast bei 'confirmed' oder 'declined'.

import { Resend } from 'resend';

const resend = new Resend(process.env.RESEND_API_KEY);

const RESTAURANT_EMAIL = process.env.RESTAURANT_NOTIFY_EMAIL || 'rp.scholl@googlemail.com';
const FROM_EMAIL = process.env.RESEND_FROM_EMAIL || 'Reservierung <onboarding@resend.dev>';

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

  if (!process.env.RESEND_API_KEY) {
    return res.status(500).json({ error: 'RESEND_API_KEY ist nicht konfiguriert' });
  }

  try {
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
      const { data, error } = await resend.emails.send({
        from: FROM_EMAIL,
        to: [RESTAURANT_EMAIL],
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
      });

      if (error) {
        console.error('Resend pending error:', error);
        return res.status(500).json({ error: error.message });
      }
      return res.status(200).json({ ok: true, id: data?.id });
    }

    if (type === 'confirmed') {
      if (!guestEmail) {
        return res.status(200).json({ ok: true, skipped: 'no guestEmail' });
      }

      const { data, error } = await resend.emails.send({
        from: FROM_EMAIL,
        to: [guestEmail],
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

      if (error) {
        console.error('Resend confirmed error:', error);
        return res.status(500).json({ error: error.message });
      }
      return res.status(200).json({ ok: true, id: data?.id });
    }

    if (type === 'declined') {
      if (!guestEmail) {
        return res.status(200).json({ ok: true, skipped: 'no guestEmail' });
      }

      const { data, error } = await resend.emails.send({
        from: FROM_EMAIL,
        to: [guestEmail],
        replyTo: RESTAURANT_EMAIL,
        subject: `Rückmeldung zu Ihrer Reservierungsanfrage · Restaurant Schloss Ardeck (${safeCode})`,
        html: `
          <div style="font-family: Arial, sans-serif; color: #1C1E1D; line-height: 1.6; max-width: 560px;">
            <h2 style="color: #1E2D24; margin-bottom: 6px;">Leider kein passender Tisch verfügbar</h2>
            <p>Liebe/r ${safeName},</p>
            <p>vielen Dank für Ihre Reservierungsanfrage für das <strong>Restaurant Schloss Ardeck</strong> am <strong>${formattedDate}</strong> um <strong>${escapeHtml(time)} Uhr</strong> für <strong>${escapeHtml(guests)} ${Number(guests) === 1 ? 'Person' : 'Personen'}</strong> (Code: <strong>${safeCode}</strong>).</p>
            <p>Zu Ihrem gewünschten Zeitpunkt sind leider bereits alle passenden Tische vergeben, sodass wir Ihre Anfrage diesmal nicht annehmen können.</p>
            <p>Gerne schauen wir gemeinsam nach einer alternativen Uhrzeit oder einem anderen Tag – rufen Sie uns bei Fragen oder Änderungswünschen gerne direkt unter <strong>0 67 25 - 42 44</strong> an.</p>
            <p style="margin-top: 18px;">Herzliche Grüße und hoffentlich bis bald<br/><strong>Ihr Team vom Restaurant Schloss Ardeck</strong><br/>Schlossgasse 16 · 55435 Gau-Algesheim</p>
          </div>
        `,
      });

      if (error) {
        console.error('Resend declined error:', error);
        return res.status(500).json({ error: error.message });
      }
      return res.status(200).json({ ok: true, id: data?.id });
    }

    return res.status(400).json({ error: 'Ungültiger Benachrichtigungstyp' });
  } catch (err) {
    console.error('Server error in notify-reservation:', err);
    return res.status(500).json({ error: 'Interner Serverfehler' });
  }
}
