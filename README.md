# Noel Rig — Shared 3D Christmas Tree & Fireworks Studio

A real-time, multiplayer 3D interactive rigged Christmas tree and fireworks web app built with **Vite + React 19 + TypeScript + Tailwind CSS v4 + Three.js (`@react-three/fiber` & `@react-three/drei`) + Firebase**.

Everyone visiting `/` shares the same global tree (`rooms/global-tree/ornaments`), or use `?room=your-slug` for private rooms. When Firebase environment variables are absent, the app seamlessly falls back to `localStorage` + `BroadcastChannel` so multi-tab real-time sync works out of the box.

## Local Development

```bash
npm install
npm run dev
```

Open two tabs at `http://localhost:5173` to verify live ornament sync, presence count (`● 2 online`), and synchronized fireworks.

### Scripts

- `npm run dev` — Start Vite dev server
- `npm run build` — Type-check and build production bundle
- `npm run typecheck` — Run `tsc --noEmit`
- `npm run lint` — Run ESLint across `src/`
- `npm run test` — Run Vitest unit tests

## URL Flags

- `?room=<slug>` — Join a named room (defaults to `global-tree`)
- `?debug=1` — Show the hidden Developer Rig Inspector (drag-and-drop `.glb` hot-swap, `SkeletonHelper` bone overlay, spring stiffness/damping sliders)
- `?admin=true` (or `?admin=<VITE_ADMIN_KEY>`) — Show the Remove button on any ornament

## Blender `.GLB` Rig Pipeline

Drop a rigged glTF 2.0 model at `public/models/christmas_tree.glb` (Draco compression supported) to replace the procedural pine automatically.

- **Root / Trunk bones**: named with `Root`, `Trunk`, or `Spine` (stiffer structural sway)
- **Hangable Branch bones**: prefixed with `Branch` (or child bones radiating from trunk segments) — softer damped springs, wind sway, localized ornament-drop bounce, and firework shockwave jiggle
- **Topper bone**: named with `Topper` or `Star`

Ornaments are stored in their target bone's **local space** (`boneName`, `localPosition`, `normal`) so they sway seamlessly with the armature across all viewers.

## Firebase Setup (Vercel Production)

Copy `.env.example` to `.env.local` (or set the same keys in Vercel Project Settings → Environment Variables):

- `VITE_FIREBASE_API_KEY`
- `VITE_FIREBASE_AUTH_DOMAIN`
- `VITE_FIREBASE_DATABASE_URL`
- `VITE_FIREBASE_PROJECT_ID`
- `VITE_FIREBASE_STORAGE_BUCKET`
- `VITE_FIREBASE_MESSAGING_SENDER_ID`
- `VITE_FIREBASE_APP_ID`
- `VITE_ADMIN_KEY` (optional)

Apply `firestore.rules` and `database.rules.json` to your Firebase project for schema validation and presence/fireworks indexing.
