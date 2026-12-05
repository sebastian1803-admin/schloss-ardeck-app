import nodemailer from 'nodemailer';

const NOTIFY_EMAIL = process.env.NOTIFY_EMAIL || 'rp.scholl@googlemail.com';

function formatGermanDate(dateStr) {
  if (!dateStr) return '';
  const parts = dateStr.split('-');
  if (parts.length !== 3) return dateStr;
  return `${parts[2]}.${parts[1]}.${parts[0]}`;
}

function buildRestaurantHtml({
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
}) {
  const formattedDate = formatGermanDate(date);
  const isConfirmedUpdate = type === 'confirmed';
  const headline = isConfirmedUpdate
    ? 'Reservierung bestätigt · Schloss Ardeck'
    : 'Neue Reservierungsanfrage (Pending) · Schloss Ardeck';

  return `
    <div style="font-family: Arial, sans-serif; max-width: 560px; color: #1C1E1D;">
      <div style="background: #1E2D24; color: #FFFFFF; padding: 18px 22px; border-bottom: 3px solid #C5A059; border-radius: 10px 10px 0 0;">
        <h2 style="margin: 0; font-size: 20px;">${headline}</h2>
        <p style="margin: 4px 0 0; color: #D6D3C9; font-size: 13px;">Buchungscode: <strong>${bookingCode || '-'}</strong></p>
      </div>
      <div style="border: 1px solid #E2DFD7; border-top: none; padding: 20px 22px; border-radius: 0 0 10px 10px; background: #FAF9F6;">
        <table style="width: 100%; border-collapse: collapse; font-size: 14px;">
          <tr><td style="padding: 6px 0; color: #646966;">Datum & Uhrzeit:</td><td style="padding: 6px 0;"><strong>${formattedDate} um ${time} Uhr</strong></td></tr>
          <tr><td style="padding: 6px 0; color: #646966;">Personen:</td><td style="padding: 6px 0;"><strong>${guests} Personen</strong></td></tr>
          <tr><td style="padding: 6px 0; color: #646966;">Bereich & Tisch:</td><td style="padding: 6px 0;"><strong>${area || '-'} (${tableDisplay || '-'})</strong></td></tr>
          <tr><td style="padding: 6px 0; color: #646966;">Name:</td><td style="padding: 6px 0;"><strong>${guestName || '-'}</strong></td></tr>
          <tr><td style="padding: 6px 0; color: #646966;">Telefon:</td><td style="padding: 6px 0;">${guestPhone ? `<a href="tel:${guestPhone}">${guestPhone}</a>` : '-'}</td></tr>
          ${guestEmail ? `<tr><td style="padding: 6px 0; color: #646966;">E-Mail Gast:</td><td style="padding: 6px 0;">${guestEmail}</td></tr>` : ''}
          ${notes ? `<tr><td style="padding: 6px 0; color: #646966;">Notiz:</td><td style="padding: 6px 0;"><em>${notes}</em></td></tr>` : ''}
        </table>
      </div>
    </div>
  `;
}

function buildGuestHtml({
  type,
  bookingCode,
  date,
  time,
  guests,
  area,
  guestName,
  notes,
}) {
  const formattedDate = formatGermanDate(date);
  const isConfirmed = type === 'confirmed';

  const title = isConfirmed
    ? 'Ihre Tischreservierung ist bestätigt · Schloss Ardeck'
    : 'Ihre Reservierungsanfrage ist eingegangen · Schloss Ardeck';

  const intro = isConfirmed
    ? `Guten Tag ${guestName || 'Gast'}, Ihre Tischreservierung im <strong>Restaurant Schloss Ardeck</strong> ist nun <strong>verbindlich bestätigt</strong>. Wir freuen uns auf Ihren Besuch!`
    : `Guten Tag ${guestName || 'Gast'}, vielen Dank für Ihre Reservierungsanfrage im <strong>Restaurant Schloss Ardeck</strong>. Ihre Anfrage ist zunächst als <strong>offen (in Prüfung)</strong> vermerkt – sobald wir Ihren Tisch freigegeben haben, erhalten Sie eine separate Bestätigung.`;

  return `
    <div style="font-family: Arial, sans-serif; max-width: 560px; color: #1C1E1D;">
      <div style="background: #1E2D24; color: #FFFFFF; padding: 18px 22px; border-bottom: 3px solid #C5A059; border-radius: 10px 10px 0 0;">
        <h2 style="margin: 0; font-size: 20px;">${isConfirmed ? 'Reservierung bestätigt' : 'Anfrage erhalten'} · Schloss Ardeck</h2>
        <p style="margin: 4px 0 0; color: #D6D3C9; font-size: 13px;">Buchungscode: <strong>${bookingCode || '-'}</strong> · Status: <strong>${isConfirmed ? 'Bestätigt' : 'Offen (Pending)'}</strong></p>
      </div>
      <div style="border: 1px solid #E2DFD7; border-top: none; padding: 20px 22px; border-radius: 0 0 10px 10px; background: #FAF9F6;">
        <p style="margin-top: 0; font-size: 14px; line-height: 1.5;">${intro}</p>
        <table style="width: 100%; border-collapse: collapse; font-size: 14px; margin: 16px 0;">
          <tr><td style="padding: 6px 0; color: #646966;">Datum & Uhrzeit:</td><td style="padding: 6px 0;"><strong>${formattedDate} um ${time} Uhr</strong></td></tr>
          <tr><td style="padding: 6px 0; color: #646966;">Personen:</td><td style="padding: 6px 0;"><strong>${guests} ${Number(guests) === 1 ? 'Person' : 'Personen'}</strong></td></tr>
          <tr><td style="padding: 6px 0; color: #646966;">Bereich:</td><td style="padding: 6px 0;"><strong>${area || 'Gastraum'}</strong></td></tr>
          ${notes ? `<tr><td style="padding: 6px 0; color: #646966;">Ihre Notiz:</td><td style="padding: 6px 0;"><em>${notes}</em></td></tr>` : ''}
        </table>
        <p style="font-size: 13px; color: #646966; margin-bottom: 0; line-height: 1.5;">
          Bei Fragen oder Änderungswünschen erreichen Sie uns telefonisch unter <strong>0 67 25 - 42 44</strong>.<br />
          Schlossgasse 16 · 55435 Gau-Algesheim
        </p>
      </div>
    </div>
  `;
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const gmailUser = process.env.GMAIL_USER || NOTIFY_EMAIL;
  const gmailAppPassword = process.env.GMAIL_APP_PASSWORD;

  if (!gmailUser || !gmailAppPassword) {
    return res.status(500).json({
      error: 'Gmail-Konfiguration fehlt in Vercel (GMAIL_USER und GMAIL_APP_PASSWORD erforderlich)',
    });
  }

  const payload = req.body || {};
  const eventType = payload.type === 'confirmed' ? 'confirmed' : 'pending';
  const formattedDate = formatGermanDate(payload.date);
  const fromHeader = `"Restaurant Schloss Ardeck" <${gmailUser}>`;
  const cleanGuestEmail =
    typeof payload.guestEmail === 'string' ? payload.guestEmail.trim() : '';

  const transporter = nodemailer.createTransport({
    service: 'gmail',
    auth: {
      user: gmailUser,
      pass: gmailAppPassword,
    },
  });

  try {
    if (eventType === 'pending') {
      await transporter.sendMail({
        from: fromHeader,
        to: NOTIFY_EMAIL,
        replyTo: cleanGuestEmail || undefined,
        subject: `Neue Anfrage (Pending): ${formattedDate} · ${payload.time} Uhr (${payload.guests} Pers. – ${payload.guestName})`,
        html: buildRestaurantHtml({ ...payload, type: 'pending' }),
      });

      let guestSent = false;
      let guestWarning = null;

      if (cleanGuestEmail) {
        try {
          await transporter.sendMail({
            from: fromHeader,
            to: cleanGuestEmail,
            replyTo: NOTIFY_EMAIL,
            subject: `Ihre Reservierungsanfrage (${formattedDate} · ${payload.time} Uhr) · Schloss Ardeck`,
            html: buildGuestHtml({ ...payload, type: 'pending' }),
          });
          guestSent = true;
        } catch (err) {
          guestWarning = err.message;
          console.error('Gast-Eingangsmail fehlgeschlagen:', err);
        }
      }

      return res.status(200).json({ ok: true, type: 'pending', guestSent, guestWarning });
    }

    // eventType === 'confirmed': Finale Bestätigungsmail an den Gast senden
    if (!cleanGuestEmail) {
      return res.status(200).json({
        ok: true,
        type: 'confirmed',
        guestSent: false,
        reason: 'Keine Gast-E-Mail hinterlegt',
      });
    }

    await transporter.sendMail({
      from: fromHeader,
      to: cleanGuestEmail,
      replyTo: NOTIFY_EMAIL,
      subject: `Reservierungsbestätigung: ${formattedDate} um ${payload.time} Uhr · Schloss Ardeck`,
      html: buildGuestHtml({ ...payload, type: 'confirmed' }),
    });

    return res.status(200).json({ ok: true, type: 'confirmed', guestSent: true });
  } catch (err) {
    console.error('SMTP Versandfehler:', err);
    return res.status(500).json({ error: err.message || 'E-Mail-Versand fehlgeschlagen' });
  }
}
