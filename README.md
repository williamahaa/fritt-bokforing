# Fritt Bokföring

Lokal bokföringsapp för svenska företag. Electron + React + SQLite. All data stannar på din maskin.

## Krav

- macOS, Linux eller Windows
- Node.js (versionen i `.node-version`)
- Apple Silicon-Mac rekommenderas (primärt målsystem)

## Kör i utvecklarläge

```bash
git clone https://github.com/williamahaa/fritt-bokforing.git
cd fritt-bokforing
npm install
npm run dev
```

`npm install` kompilerar om `better-sqlite3` mot Electron via `postinstall`. Det tar någon minut första gången.

`npm run dev` startar Vite (renderer) och Electron (main) parallellt.

## Bygga en distribution

```bash
npm run dist:mac     # .dmg för Apple Silicon
npm run dist:win     # .exe (NSIS)
npm run dist:linux   # AppImage
```

Resultatet hamnar i `release/`.

## Övriga kommandon

```bash
npm test             # Vitest
npm run test:e2e     # Playwright
npm run typecheck
npm run lint
```

## Licens

MIT. Se `LICENSE`. Fonter har egen licens — se `LICENSE-FONTS.txt`.
