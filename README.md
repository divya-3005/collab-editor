# CollabDocs

A real-time collaborative rich-text editor built with React, ProseMirror (via Tiptap), Express, Socket.io, and PostgreSQL.

## Why it is structured this way

- **Step-based sync instead of HTML snapshots over sockets:** Naive string diffs and full-HTML broadcasts overwrite concurrent formatting and break cursor positions. CollabDocs runs ProseMirror's `prosemirror-collab` protocol on the client and a lightweight central step sequencer (`server/src/ot/collab.js`) on the server so concurrent edits rebase cleanly.
- **Synced base checkpoints:** When an idle client autosaves to PostgreSQL (`PATCH /api/documents/:id`), the server advances `baseHtml` and trims confirmed steps up to `collabVersion`. Clients joining mid-session receive `baseHtml` plus all uncheckpointed steps so they converge regardless of autosave timing.
- **Scoped access and input sanitization:** Auth tokens (`type: 'auth'`) and share links (`type: 'share'`) are separated across both Express middleware and Socket.io room joins. Document writes pass through an allowlist HTML sanitizer (`server/src/utils/sanitize.js`), and version restores run inside `prisma.$transaction`.

## Features

- Concurrent multi-user editing with live colored cursors and room discussion
- Rich blocks: headings, lists, task checklists, quotes, code blocks, links, slash menu (`/`), and selection formatting menu
- Named version snapshots with word-level diff comparison and atomic rollback
- Email collaborator sharing (`DocumentShare`) and revocable guest links (`ShareLink`) with `view` or `edit` permissions
- Export to Markdown, HTML, plain text, or Print/PDF

## Stack

- **Frontend:** React 19, Vite, Tiptap / ProseMirror, Tailwind CSS, Axios, Socket.io Client
- **Backend:** Node.js, Express, Socket.io, Prisma ORM, PostgreSQL, Passport (Google OAuth 2.0)

## Local Setup

1. Clone and install dependencies:
   ```bash
   git clone https://github.com/divya-3005/collab-editor.git
   cd collab-editor

   cd server && npm install
   cd ../client && npm install --legacy-peer-deps
   ```

2. Configure `server/.env` (copy from `server/.env.example`):
   ```env
   PORT=3001
   CLIENT_URL=http://localhost:5173
   DATABASE_URL="postgresql://collab:collab123@localhost:5432/collabeditor?schema=public"
   JWT_SECRET="replace-with-at-least-32-random-characters"
   ```

3. Start PostgreSQL and push the Prisma schema:
   ```bash
   docker compose up -d postgres
   cd server && npx prisma db push
   ```

4. Start both servers:
   ```bash
   # Terminal 1
   cd server && npm run dev

   # Terminal 2
   cd client && npm run dev
   ```

Open `http://localhost:5173`. You can click **Try demo workspace** to explore with seeded documents or create your own account.

## Verification

```bash
# Server unit tests (step sequencer, sanitizer, auth middleware) & syntax check
cd server
npm test
npm run lint

# Client ESLint & production build
cd ../client
npm run lint
npm run build
```

## License

MIT — see [LICENSE](LICENSE).
