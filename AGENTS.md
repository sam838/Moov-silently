You are writing a Devvit web application that will be executed on Reddit.com.

## Tech Stack

- **Frontend**: Three.js, Vite
- **Backend**: Node.js serverless environment (Devvit), Hono, plain JSON routes under `/api`
- **Communication**: shared request/response types in `src/shared/api.ts`

Read `MOO-VE-QUIETLY.md` first. Game rules live only in `src/shared/logic.ts`.

## Layout & Architecture

- `/src/server`: **Backend Code**. This runs in a secure, serverless environment.
  - `routes/api.ts`: API routes (`/api/init`, `/api/stage-complete`, `/api/leaderboard`, `/api/herd`).
  - `routes/farms.ts`: player farms (`/api/farms`, `/api/farm-complete`, `/api/farms/top`); storage in `farms.ts`.
  - `index.ts`: Main server entry point (Hono app).
  - Access `redis`, `reddit`, and `context` here via `@devvit/web/server`.
- `/src/client`: **Frontend Code**. This is executed inside of an iFrame on reddit.com
  - To add an entrypoint, create a HTML file and add to the mapping inside of `devvit.json`
  - Entrypoints:
    - `game.html`: The main React entry point (Expanded View).
    - `splash.html`: The initial React entry point (Inline View). This will be shown in the reddit.com feed. Please keep it fast and keep heavy dependencies inside of `game.html`
- `/src/shared`: **Shared Code**. Code to share between the client and server

## Frontend

### Rules

- Instead of `window.location` or `window.assign`, use `navigateTo` from `@devvit/web/client`

### Limitations

- `window.alert`: Use `showToast` or `showForm` from `@devvit/web/client`
- File downloads: Use clipboard API with `showToast` to confirm
- Geolocation, camera, microphone, and notifications web APIs: No alternatives
- Inline script tags inside of `html` files: Use a script tag and separate js/ts file

## Commands

- `npm run test:types`: Check typescript types
- `npm run lint`: Check the linter
- `npm test`: Vitest unit tests (`tests/`)
- `npm run validate-levels`: solve all levels and write par

## Code Style

- Prefer type aliases over interfaces when writing typescript
- Prefer named exports over default exports
- Never cast typescript types

## Global Rules

- You may find code that references blocks or `@devvit/public-api` while building a feature. Do NOT use this code as this project is configured to use Devvit web only.
- Whenever you add an endpoint for a new menu item action, ensure that you've added the corresponding mapping to `devvit.json` so that it is properly registered

Docs: https://developers.reddit.com/docs/llms.txt.
