// Vercel Serverless Function (/api/notify-reservation)
// Nutzt die Resend REST-API direkt per fetch() – benötigt KEIN npm-Paket 'resend'!
// Sendet E-Mails im Schloss-Ardeck-Design für:
// - 'pending'   -> Eingangsbestätigung an den Gast + Benachrichtigung ans Restaurant
// - 'confirmed' -> Reservierungsbestätigung an den Gast
// - 'declined'  -> Freundliche Absage / Stornierungsbestätigung an den Gast

const RESTAURANT_EMAIL = process.env.RESTAURANT_NOTIFY_EMAIL || 'rp.scholl@googlemail.com';
const FROM_EMAIL = process.env.RESEND_FROM_EMAIL || 'Restaurant Schloss Ardeck <onboarding@resend.dev>';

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

function renderBrandedEmail({ title, badgeText, introHtml, detailsRowsHtml, footerHtml }) {
  return `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif; background-color: #F7F6F2; padding: 20px; color: #1C1E1D;">
      <div style="max-width: 580px; margin: 0 auto; background-color: #FFFFFF; border-radius: 14px; overflow: hidden; border: 1px solid #E2DFD7;">
        <div style="background-color: #1E2D24; padding: 24px 28px; border-bottom: 3px solid #C5A059;">
          <h1 style="margin: 0; font-family: Georgia, 'Times New Roman', serif; font-size: 24px; color: #FFFFFF; font-weight: bold;">
            ${title}
          </h1>
          <p style="margin: 8px 0 0 0; font-size: 13px; color: #E8E5DC;">
            ${badgeText}
          </p>
        </div>
        <div style="padding: 24px 28px; background-color: #FAF9F6; line-height: 1.6; font-size: 15px;">
          ${introHtml}
          <table style="width: 100%; border-collapse: collapse; margin: 18px 0; font-size: 14px;">
            ${detailsRowsHtml}
          </table>
          <div style="border-top: 1px solid #E2DFD7; padding-top: 16px; margin-top: 16px; font-size: 13px; color: #555956;">
            ${footerHtml}
          </div>
        </div>
      </div>
    </div>
  `;
}

async function sendResendEmail({ to, subject, html, replyTo }) {
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: FROM_EMAIL,
      to: Array.isArray(to) ? to : [to],
      ...(replyTo ? { reply_to: replyTo } : {}),
      subject,
      html,
    }),
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    return { error: payload?.message || `Resend HTTP ${response.status}` };
  }
  return { data: payload };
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
    const safeTime = escapeHtml(time);
    const guestCountNum = Number(guests) || 1;
    const personLabel = `${guestCountNum} ${guestCountNum === 1 ? 'Person' : 'Personen'}`;
    const safeNotes = notes ? escapeHtml(notes) : '';

    const standardDetailsHtml = `
      <tr>
        <td style="padding: 7px 0; color: #646966; width: 150px;">Datum &amp; Uhrzeit:</td>
        <td style="padding: 7px 0; font-weight: bold; color: #1C1E1D;">${formattedDate} um ${safeTime} Uhr</td>
      </tr>
      <tr>
        <td style="padding: 7px 0; color: #646966;">Personen:</td>
        <td style="padding: 7px 0; font-weight: bold; color: #1C1E1D;">${personLabel}</td>
      </tr>
      <tr>
        <td style="padding: 7px 0; color: #646966;">Bereich:</td>
        <td style="padding: 7px 0; font-weight: bold; color: #1C1E1D;">${safeArea}</td>
      </tr>
      ${
        safeNotes
          ? `<tr>
              <td style="padding: 7px 0; color: #646966;">Hinweis:</td>
              <td style="padding: 7px 0; color: #1C1E1D;">${safeNotes}</td>
            </tr>`
          : ''
      }
    `;

    // 1. DECLINED / CANCELLED -> Freundliche Absage an den Gast
    if (type === 'declined' || type === 'cancelled') {
      if (!guestEmail) {
        return res.status(200).json({ ok: true, skipped: 'no guestEmail' });
      }

      const guestHtml = renderBrandedEmail({
        title: 'Absage Ihrer Reservierung · Schloss Ardeck',
        badgeText: `Buchungscode: <strong style="color: #FFFFFF;">${safeCode}</strong> · Status: <strong style="color: #FFFFFF;">Abgesagt / Storniert</strong>`,
        introHtml: `
          <p style="margin-top: 0;">Guten Tag ${safeName},</p>
          <p>vielen Dank für Ihre Reservierungsanfrage im <strong>Restaurant Schloss Ardeck</strong>. Leider müssen wir Ihnen mitteilen, dass wir Ihre Reservierung für den gewünschten Termin nicht annehmen bzw. aufrechterhalten können, da unsere Tische zu diesem Zeitpunkt bereits vergeben sind.</p>
        `,
        detailsRowsHtml: standardDetailsHtml,
        footerHtml: `
          <p style="margin: 0 0 6px 0;">Gerne schauen wir gemeinsam nach einer alternativen Uhrzeit oder einem anderen Tag – rufen Sie uns hierfür einfach kurz unter <strong>0 67 25 - 42 44</strong> an.</p>
          <p style="margin: 0;">Herzliche Grüße · Ihr Team vom Restaurant Schloss Ardeck<br/>Schlossgasse 16 · 55435 Gau-Algesheim</p>
        `,
      });

      const { data, error } = await sendResendEmail({
        to: guestEmail,
        replyTo: RESTAURANT_EMAIL,
        subject: `Rückmeldung zu Ihrer Reservierung (${safeCode}) · Restaurant Schloss Ardeck`,
        html: guestHtml,
      });

      if (error) {
        console.error('Resend declined error:', error);
        return res.status(500).json({ error });
      }
      return res.status(200).json({ ok: true, id: data?.id });
    }

    // 2. CONFIRMED -> Finale Zusage an den Gast
    if (type === 'confirmed') {
      if (!guestEmail) {
        return res.status(200).json({ ok: true, skipped: 'no guestEmail' });
      }

      const guestHtml = renderBrandedEmail({
        title: 'Reservierung bestätigt · Schloss Ardeck',
        badgeText: `Buchungscode: <strong style="color: #FFFFFF;">${safeCode}</strong> · Status: <strong style="color: #FFFFFF;">Bestätigt</strong>`,
        introHtml: `
          <p style="margin-top: 0;">Guten Tag ${safeName},</p>
          <p>wir freuen uns sehr, Ihre Tischreservierung im <strong>Restaurant Schloss Ardeck</strong> hiermit verbindlich zu bestätigen:</p>
        `,
        detailsRowsHtml: standardDetailsHtml,
        footerHtml: `
          <p style="margin: 0 0 6px 0;">Bei Fragen oder Änderungswünschen erreichen Sie uns telefonisch unter <strong>0 67 25 - 42 44</strong>.</p>
          <p style="margin: 0;">Herzliche Grüße · Ihr Team vom Restaurant Schloss Ardeck<br/>Schlossgasse 16 · 55435 Gau-Algesheim</p>
        `,
      });

      const { data, error } = await sendResendEmail({
        to: guestEmail,
        replyTo: RESTAURANT_EMAIL,
        subject: `Reservierungsbestätigung (${safeCode}) · Restaurant Schloss Ardeck`,
        html: guestHtml,
      });

      if (error) {
        console.error('Resend confirmed error:', error);
        return res.status(500).json({ error });
      }
      return res.status(200).json({ ok: true, id: data?.id });
    }

    // 3. PENDING -> Eingangsbestätigung an Gast + Benachrichtigung ans Restaurant
    if (type === 'pending') {
      const sends = [];

      if (guestEmail) {
        const pendingGuestHtml = renderBrandedEmail({
          title: 'Anfrage erhalten · Schloss Ardeck',
          badgeText: `Buchungscode: <strong style="color: #FFFFFF;">${safeCode}</strong> · Status: <strong style="color: #FFFFFF;">Offen (Pending)</strong>`,
          introHtml: `
            <p style="margin-top: 0;">Guten Tag ${safeName},</p>
            <p>vielen Dank für Ihre Reservierungsanfrage im <strong>Restaurant Schloss Ardeck</strong>. Ihre Anfrage ist zunächst als <strong>offen (in Prüfung)</strong> vermerkt – sobald wir Ihren Tisch freigegeben haben, erhalten Sie eine separate Bestätigung.</p>
          `,
          detailsRowsHtml: standardDetailsHtml,
          footerHtml: `
            <p style="margin: 0 0 6px 0;">Bei Fragen oder Änderungswünschen erreichen Sie uns telefonisch unter <strong>0 67 25 - 42 44</strong>.</p>
            <p style="margin: 0;">Schlossgasse 16 · 55435 Gau-Algesheim</p>
          `,
        });

        sends.push(
          sendResendEmail({
            to: guestEmail,
            replyTo: RESTAURANT_EMAIL,
            subject: `Reservierungsanfrage erhalten (${safeCode}) · Restaurant Schloss Ardeck`,
            html: pendingGuestHtml,
          })
        );
      }

      const restaurantHtml = renderBrandedEmail({
        title: 'Neue Reservierungsanfrage · Schloss Ardeck',
        badgeText: `Buchungscode: <strong style="color: #FFFFFF;">${safeCode}</strong> · Bitte im Dashboard bestätigen oder absagen`,
        introHtml: `
          <p style="margin-top: 0;">Es ist eine neue Online-Reservierungsanfrage eingegangen:</p>
        `,
        detailsRowsHtml: `
          ${standardDetailsHtml}
          <tr>
            <td style="padding: 7px 0; color: #646966;">Tischvorschlag:</td>
            <td style="padding: 7px 0; font-weight: bold; color: #1C1E1D;">${safeTable}</td>
          </tr>
          <tr>
            <td style="padding: 7px 0; color: #646966;">Gast:</td>
            <td style="padding: 7px 0; font-weight: bold; color: #1C1E1D;">${safeName}</td>
          </tr>
          <tr>
            <td style="padding: 7px 0; color: #646966;">Telefon:</td>
            <td style="padding: 7px 0; font-weight: bold; color: #1C1E1D;">${safePhone}</td>
          </tr>
          <tr>
            <td style="padding: 7px 0; color: #646966;">E-Mail:</td>
            <td style="padding: 7px 0; color: #1C1E1D;">${safeEmail || '–'}</td>
          </tr>
        `,
        footerHtml: `
          <p style="margin: 0;">Öffnen Sie die Restaurant-Übersicht, um die Anfrage zu bestätigen oder abzusagen.</p>
        `,
      });

      sends.push(
        sendResendEmail({
          to: RESTAURANT_EMAIL,
          subject: `Neue Reservierungsanfrage (${safeCode}) · ${formattedDate} um ${safeTime} Uhr`,
          html: restaurantHtml,
        })
      );

      const results = await Promise.all(sends);
      const firstErr = results.find((r) => r.error)?.error;
      if (firstErr) {
        console.error('Resend pending error:', firstErr);
        return res.status(500).json({ error: firstErr });
      }
      return res.status(200).json({ ok: true });
    }

    return res.status(400).json({ error: 'Ungültiger Benachrichtigungstyp' });
  } catch (err) {
    console.error('Server error in notify-reservation:', err);
    return res.status(500).json({ error: 'Interner Serverfehler' });
  }
}
