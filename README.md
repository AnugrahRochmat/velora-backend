# Velora Backend

REST API for the Velora cycling dashboard. Node + TypeScript + Fastify. Publishes an OpenAPI spec that the frontend builds against.

## Branches

- `main`: released code.
- `develop`: integration branch. Pull requests target this branch.
- `feature/<task-id>-<slug>` and `fix/<task-id>-<slug>`: created from `develop`.

## Local setup

Needs Node 26.

```
npm ci
npm run dev
```

`npm run dev` serves `http://127.0.0.1:4681`, restarts on changes, and serves `../frontend/dist` if it has been built. It accepts connections from this computer only.

Settings are optional: copy `.env.example` to `.env` to change one. `.env` is git-ignored. Warnings and errors are written to `velora.log` in the data folder.

## Commands

| Command             | What it does                                       |
| ------------------- | -------------------------------------------------- |
| `npm test`          | Runs the tests                                     |
| `npm run lint`      | Code rules, including which layer may import which |
| `npm run typecheck` | Type check                                         |
| `npm run format`    | Formats the files (`format:check` only checks)     |
| `npm run openapi`   | Writes `openapi.json` again after an API change    |

## Folders

| Path            | Holds                                          |
| --------------- | ---------------------------------------------- |
| `src/api`       | Routes, error answers and serving the frontend |
| `src/storage`   | Reading and writing data                       |
| `src/config.ts` | Settings and fixed numbers                     |
| `openapi.json`  | The API contract the frontend builds against   |

Node runs the TypeScript files directly; there is no build step.
