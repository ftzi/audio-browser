# Audio Browser

> **Keyword Usage:** Use **MUST** and **NEVER** to enforce critical requirements. These signal mandatory behavior that AI agents MUST follow without exception.

[Bun](https://bun.sh/) + [Vite+](https://vite.dev/plus/) + [shadcn](https://ui.shadcn.com/) (base-nova). Audio file browser for `.ogg` files with directory tree navigation and streaming playback.

---

## Quick Reference

### Commands

| Command      | Description                                      |
| :----------- | :----------------------------------------------- |
| `bun dev`    | Start server + client concurrently               |
| `bun build`  | Build client for production                      |
| `bun ok`     | Type check + lint + format + tests — **run after every task** |
| `bun ok:ci`  | Same without auto-fixes (CI)                     |
| `bun start`  | Start server only (production)                   |

### Quality Verification

- **ALWAYS run `bun ok` after finishing any task** — a task is NOT complete until it passes
- **`bun ok` MUST run from the project root** — NEVER from subdirectories
- **NEVER run `tsc`, `vp build`, `vp lint`, or `vp fmt` directly** — always use `bun ok`

---

## Architecture

### Project Structure

| Path         | Description                                         |
| :----------- | :-------------------------------------------------- |
| `server.ts`  | Express backend — scans directories for `.ogg` files, serves audio with Range support |
| `client/`    | Vite+ React SPA — file browser with directory tree, search, audio player |

### Backend (`server.ts`)

Express server that:
- Recursively scans `SOUNDS_DIR` (from `.env`) for `.ogg` files
- Caches file listing for 30 seconds
- `GET /api/files` — paginated/searchable file list
- `GET /api/audio/*` — streams audio with HTTP Range support for seeking
- Serves built client from `client/dist/` in production

### Frontend (`client/`)

React 19 + Vite+ + shadcn (base-nova) app:
- Left sidebar: collapsible directory tree built from file paths
- Main content: paginated file list with search, breadcrumbs, tree view
- Bottom bar: audio player with play/pause, seek, time display
- Click a file → plays immediately

### TypeScript

- Server: `tsc --noEmit` from root `tsconfig.json`
- Client: `tsc -b` (project references: `tsconfig.app.json` + `tsconfig.node.json`)

### Linting & Formatting

[Vite+](https://vite.dev/plus/) (`vite-plus`) for Oxlint + Oxfmt. Config in `client/vite.config.ts` (`lint` + `fmt` sections). **Do NOT install Oxlint, Oxfmt, or Vitest directly** — Vite+ bundles them.

| Rule                 | Value  | Note                              |
| :------------------- | :----- | :-------------------------------- |
| `semi`               | false  | No semicolons                     |
| `singleQuote`        | false  | Double quotes                     |
| `verbatimModuleSyntax` | true | Type-only imports use `import type` |

---

## Stack

### Environment Variables

`.env` at project root:
- `SOUNDS_DIR` — directory to scan for `.ogg` files (e.g. `/Users/ftzi/Music`)
- `PORT` — server port (default: 3001)

### Dependencies

| Package                            | Purpose                             |
| :--------------------------------- | :---------------------------------- |
| `express`, `cors`, `dotenv`        | Backend server                      |
| `concurrently`                     | Run server + client in parallel     |
| `react`, `react-dom` (v19)         | Frontend framework                  |
| `@base-ui/react`                   | Headless UI primitives (button, input, slider, scroll-area) |
| `@tailwindcss/vite`, `tailwindcss` | Tailwind CSS v4                     |
| `shadcn`, `class-variance-authority`, `clsx`, `tailwind-merge` | Component system |
| `lucide-react`                     | Icons                               |
| `@vitejs/plugin-react`             | Vite React plugin                   |
| `@voidzero-dev/vite-plus-core`     | Vite+ core (replaces `vite`)        |
| `vite-plus`                        | Vite+ CLI (`vp`)                    |

### Package Overrides

```json
"overrides": {
  "vite": "npm:@voidzero-dev/vite-plus-core@latest",
  "vitest": "4.1.9"
}
```

---

## Development Rules

### General Rules

- **Take user instructions LITERALLY.** When the user says to change a specific file or location, do EXACTLY that.
- **ZERO TOLERANCE for warnings, errors, or noise in dev/build output.** If a tool emits warnings, FIX the root cause.
- **NEVER remove features, UI, or existing code unless explicitly asked.**
- **NEVER run `build` commands unless explicitly asked.** Use `bun ok` for verification.
- MUST reference code as `file_path:line_number`
- NEVER run dev servers or call API endpoints — they're already running in watch mode
- NEVER undo changes unless explicitly instructed
- **Do it the way you're told.** NEVER substitute with workarounds.
- NEVER use `setTimeout`, `sleep`, or `timeout` on bash commands
- NEVER run background tasks

### Testing

Tests live alongside source files with `.test.ts` extension. Run via `vp test` (included in `bun ok`).

---

## Key Files

| File                              | Purpose                                   |
| :-------------------------------- | :---------------------------------------- |
| `server.ts`                       | Express backend                           |
| `.env`                            | Environment variables                     |
| `tsconfig.json`                   | Root TypeScript config (server)           |
| `client/vite.config.ts`           | Vite+ config (plugins, lint, fmt, proxy)  |
| `client/components.json`          | shadcn config (base-nova, lucide icons)   |
| `client/tsconfig.json`            | Client TS project references root         |
| `client/tsconfig.app.json`        | Client app TS config                      |
| `client/tsconfig.node.json`       | Client node TS config (vite.config.ts)    |
| `client/src/main.tsx`             | React entry point + ThemeProvider         |
| `client/src/App.tsx`              | Main app component + tree builder         |
| `client/src/index.css`            | Tailwind v4 + shadcn theme                |
| `client/src/lib/utils.ts`         | `cn()` helper + `formatSize`/`formatDate` |
| `client/src/components/ui/`       | shadcn UI components (base-ui primitives) |
| `client/src/components/theme-provider.tsx` | Dark/light/system theme provider   |

<!--VITE PLUS START-->

# Using Vite+, the Unified Toolchain for the Web

This project is using Vite+, a unified toolchain built on top of Vite, Rolldown, Vitest, tsdown, Oxlint, Oxfmt, and Vite Task. Vite+ wraps runtime management, package management, and frontend tooling in a single global CLI called `vp`. Vite+ is distinct from Vite, but it invokes Vite through `vp dev` and `vp build`.

## Vite+ Workflow

`vp` is a global binary that handles the full development lifecycle. Run `vp help` to print a list of commands and `vp <command> --help` for information about a specific command.

### Start

- create - Create a new project from a template
- migrate - Migrate an existing project to Vite+
- config - Configure hooks and agent integration
- staged - Run linters on staged files
- install (`i`) - Install dependencies
- env - Manage Node.js versions

### Develop

- dev - Run the development server
- check - Run format, lint, and TypeScript type checks
- lint - Lint code
- fmt - Format code
- test - Run tests

### Execute

- run - Run monorepo tasks
- exec - Execute a command from local `node_modules/.bin`
- dlx - Execute a package binary without installing it as a dependency
- cache - Manage the task cache

### Build

- build - Build for production
- pack - Build libraries
- preview - Preview production build

### Manage Dependencies

Vite+ automatically detects and wraps the underlying package manager such as pnpm, npm, or Yarn through the `packageManager` field in `package.json` or package manager-specific lockfiles.

- add - Add packages to dependencies
- remove (`rm`, `un`, `uninstall`) - Remove packages from dependencies
- update (`up`) - Update packages to latest versions
- dedupe - Deduplicate dependencies
- outdated - Check for outdated packages
- list (`ls`) - List installed packages
- why (`explain`) - Show why a package is installed
- info (`view`, `show`) - View package information from the registry
- link (`ln`) / unlink - Manage local package links
- pm - Forward a command to the package manager

### Maintain

- upgrade - Update `vp` itself to the latest version

## Common Pitfalls

- **Using the package manager directly:** Do not use pnpm, npm, or Yarn directly. Vite+ can handle all package manager operations.
- **Always use Vite commands to run tools:** Don't attempt to run `vp vitest` or `vp oxlint`. They do not exist. Use `vp test` and `vp lint` instead.
- **Running scripts:** Vite+ built-in commands (`vp dev`, `vp build`, `vp test`, etc.) always run the Vite+ built-in tool, not any `package.json` script of the same name. To run a custom script that shares a name with a built-in command, use `vp run <script>`. For example, if you have a custom `dev` script that runs multiple services concurrently, run it with `vp run dev`, not `vp dev` (which always starts Vite's dev server).
- **Do not install Vitest, Oxlint, Oxfmt, or tsdown directly:** Vite+ wraps these tools. They must not be installed directly. You cannot upgrade these tools by installing their latest versions. Always use Vite+ commands.
- **Import JavaScript modules from `vite-plus`:** Instead of importing from `vite` or `vitest`, all modules should be imported from the project's `vite-plus` dependency. For example, `import { defineConfig } from 'vite-plus';` or `import { expect, test, vi } from 'vite-plus/test';`. You must not install `vitest` to import test utilities.
- **Type-Aware Linting:** There is no need to install `oxlint-tsgolint`, `vp lint --type-aware` works out of the box.

## Review Checklist for Agents

- [ ] Run `vp install` after pulling remote changes and before getting started.
- [ ] Run `vp check` and `vp test` to validate changes.

<!--VITE PLUS END-->
