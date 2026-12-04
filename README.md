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

## Important accuracy notes

Country voting records are presented as evidence about those specific resolutions only. They should not be treated as proof that a delegation supports every proposed restriction. Suggested concerns and approaches are negotiation hypotheses, not official country positions. Verify them in the room.

The emergency aide is deliberately a local reference assistant, not a live generative AI service. It does not send conference notes to a third party and does not pretend to provide real-time research. A live AI backend can be added later with server-side API key handling.

Negotiation notes and checklist state are stored in the browser's local storage. They do not automatically sync between devices.

## Stack

React, TypeScript, Vite, Lucide React and custom CSS.