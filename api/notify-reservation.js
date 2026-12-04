export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const apiKey = process.env.RESEND_API_KEY;
  const toEmail = process.env.NOTIFY_EMAIL;

  if (!apiKey || !toEmail) {
    return res.status(500).json({ error: 'E-Mail-Konfiguration fehlt in Vercel' });
  }

  const {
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

  const formattedDate = date ? date.split('-').reverse().join('.') : '';

  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 560px; color: #1C1E1D;">
      <div style="background: #1E2D24; color: #FFFFFF; padding: 18px 22px; border-bottom: 3px solid #C5A059; border-radius: 10px 10px 0 0;">
        <h2 style="margin: 0; font-size: 20px;">Neue Tischreservierung · Schloss Ardeck</h2>
        <p style="margin: 4px 0 0; color: #D6D3C9; font-size: 13px;">Buchungscode: <strong>${bookingCode || '-'}</strong></p>
      </div>
      <div style="border: 1px solid #E2DFD7; border-top: none; padding: 20px 22px; border-radius: 0 0 10px 10px; background: #FAF9F6;">
        <table style="width: 100%; border-collapse: collapse; font-size: 14px;">
          <tr><td style="padding: 6px 0; color: #646966;">Datum & Uhrzeit:</td><td style="padding: 6px 0;"><strong>${formattedDate} um ${time} Uhr</strong></td></tr>
          <tr><td style="padding: 6px 0; color: #646966;">Personen:</td><td style="padding: 6px 0;"><strong>${guests} Personen</strong></td></tr>
          <tr><td style="padding: 6px 0; color: #646966;">Bereich & Tisch:</td><td style="padding: 6px 0;"><strong>${area} (${tableDisplay})</strong></td></tr>
          <tr><td style="padding: 6px 0; color: #646966;">Name:</td><td style="padding: 6px 0;"><strong>${guestName}</strong></td></tr>
          <tr><td style="padding: 6px 0; color: #646966;">Telefon:</td><td style="padding: 6px 0;"><a href="tel:${guestPhone}">${guestPhone}</a></td></tr>
          ${guestEmail ? `<tr><td style="padding: 6px 0; color: #646966;">E-Mail Gast:</td><td style="padding: 6px 0;">${guestEmail}</td></tr>` : ''}
          ${notes ? `<tr><td style="padding: 6px 0; color: #646966;">Notiz:</td><td style="padding: 6px 0;"><em>${notes}</em></td></tr>` : ''}
        </table>
      </div>
    </div>
  `;

  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: 'Restaurant Schloss Ardeck <onboarding@resend.dev>',
        to: [toEmail],
        subject: `Neue Reservierung: ${formattedDate} · ${time} Uhr (${guests} Pers. – ${guestName})`,
        html,
      }),
    });

    if (!response.ok) {
      const details = await response.text();
      return res.status(502).json({ error: 'Resend Fehler', details });
    }

    return res.status(200).json({ ok: true });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}
