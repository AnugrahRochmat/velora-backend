import { writeFileSync } from 'node:fs';
import path from 'node:path';

import { createOpenApiDocument } from './api/openapi.ts';
import { BACKEND_DIR } from './config.ts';

const document = await createOpenApiDocument();
writeFileSync(path.join(BACKEND_DIR, 'openapi.json'), `${JSON.stringify(document, null, 2)}\n`);
