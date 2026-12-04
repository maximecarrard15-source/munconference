# MUN Conference Command Centre

A responsive preparation and live-negotiation dashboard for the CWMUN 2026 Security Council I delegation of Panama.

## Run locally

```bash
npm install
npm run dev
```

Build for deployment:

```bash
npm run build
npm run preview
```

## Features

- 15-member Security Council directory with recorded 2024 and 2025 UNGA vote summaries.
- Country search, P5/elected filters, country-specific conversation prompts and strategic notes.
- Argument and counterargument reference cards.
- Panama's three proposals, with the Safe Schools Declaration kept separate.
- Negotiation tracker with local browser persistence.
- Conference checklist, legal reminders and copyable diplomatic phrases.
- Compact emergency aide with contextual, locally stored reference responses.
- Responsive live mode for use during the conference.

## Shared cloud workspace

The negotiation tracker and conference checklist can sync between two delegates through Supabase.

1. Create a Supabase project.
2. In Authentication settings, enable anonymous sign-ins.
3. Open the SQL Editor and run `supabase/setup.sql` after replacing the example invitation code with a long random private code. Keep that code and share it only with your binôme.
4. Copy the project URL and the publishable/anon key into local `.env` using `.env.example` as a template.
5. Add the same variables to the hosting provider's environment settings and redeploy:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
6. Both delegates open the app and enter the same invitation code in **Share notes**.

The first successful connection merges notes already saved in that browser with notes in the cloud. It does not intentionally clear local entries. Each device signs in anonymously and is added to the workspace only after presenting the invitation code. Never put a Supabase service-role key in the browser or in Vite environment variables.

Existing browser data remains in local storage as a local copy. Cloud sync requires an internet connection; the app can still display locally cached notes while offline.

## Important accuracy notes

Country voting records are presented as evidence about those specific resolutions only. They should not be treated as proof that a delegation supports every proposed restriction. Suggested concerns and approaches are negotiation hypotheses, not official country positions. Verify them in the room.

The emergency aide is deliberately a local reference assistant, not a live generative AI service. It does not send conference notes to a third party and does not pretend to provide real-time research. A live AI backend can be added later with server-side API key handling.

Negotiation notes and checklist state are stored in the browser's local storage. They do not automatically sync between devices.

## Stack

React, TypeScript, Vite, Lucide React and custom CSS.