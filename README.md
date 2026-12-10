# NoiseWatch — HTML + CSS + JavaScript + Supabase

A responsive community noise reporting demo with account sign-in, complaint submission and tracking, staff status updates, dashboard charts, a map, and rule-based data insights.

## 1. Preview in demo mode

Open `index.html` using VS Code Live Server or any static web server. Without Supabase configuration, the app uses browser `localStorage` so you can test the interface and basic workflows in one browser. Demo data is not shared between devices/browsers and is not secure.

## 2. Connect a real shared database (Supabase)

1. Create a free project at https://supabase.com/.
2. Open **SQL Editor** in the Supabase dashboard.
3. Paste and run all contents of `supabase-schema.sql`.
4. Go to **Project Settings → API**. Copy the Project URL and the `anon` / publishable public key.
5. Open `config.js` and replace `YOUR_SUPABASE_PROJECT_URL` and `YOUR_SUPABASE_ANON_PUBLIC_KEY`.
6. Save and deploy the folder as a static website (GitHub Pages works).

Do not put the `service_role` secret key in `config.js` or any browser file.

## 3. Create Admin and Authority accounts

1. Register a normal account through the app.
2. In Supabase SQL Editor run the relevant statement, replacing the email:
   ```sql
   update public.profiles
   set role = 'admin'
   where id = (select id from auth.users where email = 'your-admin@email.com');
   ```
3. Repeat with `role = 'authority'` for an authority account.
4. Sign out and sign in again to refresh the role.

New registrations always receive the `resident` role. Users cannot select their own privileged role in the signup form.

## Included features

- Responsive professional landing page and navigation
- Resident account creation and sign-in
- Submit a noise complaint with category, date, time, duration, location, coordinates and description
- Reference number for complaint tracking
- Complaint list and status filters
- Admin and authority role-gated workspaces
- Staff status and authority-note updates
- Dashboard statistics and Chart.js charts
- Leaflet + OpenStreetMap markers for reports with coordinates
- Rule-based summaries in the Insights section

## Important project limitations

- The Insights page is transparent rule-based analytics, not a connected generative AI model.
- The map only places markers for reports that include latitude and longitude.
- This is a student project/demo, not an official government complaint service or emergency channel.
- For production use, review the SQL policies, add email verification and abuse protection, and have a developer security-review the project.
- External CDN libraries and map tiles require an internet connection.
