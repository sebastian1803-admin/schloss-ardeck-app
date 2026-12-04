# Restaurant Schloss Ardeck – Tischreservierung & Dashboard

## Schnellstart für den Live-Betrieb (GitHub + Vercel + Supabase)

1. Dieses ZIP-Archiv entpacken.
2. Auf **github.com** ein neues privates Repository (z. B. `schloss-ardeck-app`) erstellen und alle entpackten Dateien dort hochladen.
3. Auf **vercel.com** mit GitHub anmelden -> **Add New... -> Project** -> das Repository auswählen.
4. Unter **Environment Variables** zwei Variablen anlegen:
   - `VITE_SUPABASE_URL`: Ihre Project URL aus Supabase (`https://....supabase.co`)
   - `VITE_SUPABASE_ANON_KEY`: Ihr Publishable / anon public key aus Supabase
5. Auf **Deploy** klicken. Danach erhalten Sie sofort Ihre Live-URL!

### Personal-PIN für die Restaurant-Übersicht
- Standard-PIN: `2001` (kann in `src/SchlossArdeckApp.jsx` ganz oben unter `DASHBOARD_PIN` angepasst werden).
