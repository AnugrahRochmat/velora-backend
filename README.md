# Velora Backend

REST API for the Velora cycling dashboard. Node + TypeScript + Fastify. Publishes an OpenAPI spec that the frontend builds against.

## Branches

- `main`: released code.
- `develop`: integration branch. Pull requests target this branch.
- `feature/<task-id>-<slug>` and `fix/<task-id>-<slug>`: created from `develop`.

## Local setup

Needs Node 26 or newer.

```
npm ci
npm run dev
```

`npm run dev` serves `http://127.0.0.1:4681`, restarts on changes, and serves `../frontend/dist` if it has been built. It accepts connections from this computer only.

After an update, the first start may copy the database (`velora-before-v<number>.db`) and upgrade it. Rides saved before shapes existed get one then, from their kept original, before Velora answers.

Settings are optional: copy `.env.example` to `.env` to change one. `.env` is git-ignored. Warnings and errors are written to `velora.log` in the data folder.

## Data folders

The data folder holds the database (`velora.db`: the rides, each with its shape, and the result of the last import), the original ride files (`originals/`) and `velora.log`.

| How Velora runs               | Data folder                       | Port |
| ----------------------------- | --------------------------------- | ---- |
| `npm run dev`                 | `DEV_DATA_DIR` (`../../data-dev`) | 4681 |
| `npm start`                   | `DEV_DATA_DIR`                    | 4681 |
| `node src/launch.js`          | `DEV_DATA_DIR`                    | 4680 |
| Start Velora (`--real-rides`) | `DATA_DIR` (`../../data`)         | 4680 |

`PORT` overrides the port of `npm start` and Start Velora. Start Velora passes `--real-rides`, so it opens your real rides. With it, Velora only starts when this repo and `../frontend` are on `develop` or `main` with no changed files.

## Full local run

```
npm ci                 # here and in ../frontend
npm run build          # in ../frontend
npm start              # here
```

`npm start` serves the built frontend at `http://127.0.0.1:4681` and opens the browser. Ctrl+C stops it. It shares its port with `npm run dev`, so run one at a time. The double-click file Start Velora runs the same program, `src/launch.js`, which exits with a code other than 0 when something went wrong.

## Commands

| Command                 | What it does                                                                                                                           |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `npm test`              | Runs the tests                                                                                                                         |
| `npm run lint`          | Code rules, including which layer may import which                                                                                     |
| `npm run typecheck`     | Type check                                                                                                                             |
| `npm run format`        | Formats the files (`format:check` only checks)                                                                                         |
| `npm run openapi`       | Writes `openapi.json` again after an API change                                                                                        |
| `npm run check:samples` | Local only: imports the sample rides (`SAMPLES_DIR`, default `../../samples`) into a temporary folder and compares them with the files |

## Folders

| Path            | Holds                                                         |
| --------------- | ------------------------------------------------------------- |
| `src/api`       | Routes, input checks, the Host check and serving the frontend |
| `src/storage`   | Reading and writing data                                      |
| `src/logic`     | Rules and texts, as plain functions                           |
| `src/system`    | The address, the browser, stop signals and git                |
| `src/start.ts`  | The steps of a start, in order                                |
| `src/launch.js` | First file of `npm start`; checks Node                        |
| `src/config.ts` | Settings and fixed numbers                                    |
| `openapi.json`  | The API contract the frontend builds against                  |

Node runs the TypeScript files directly; there is no build step. `launch.js` and two files in `logic` are plain JavaScript, so that they also run on a Node that is too old.
