import { Type } from 'typebox';

import {
  FAILURE_REASONS,
  IMPORT_STATUSES,
  NOT_SENT_REASONS,
  type Import,
} from '../logic/import.ts';

const count = () => Type.Integer({ minimum: 0 });
const orNull = <T extends Type.TSchema>(schema: T) => Type.Union([schema, Type.Null()]);
const oneOf = <T extends string>(values: readonly T[]) =>
  Type.Unsafe<T>({ type: 'string', enum: [...values] });
const closed = <T extends Type.TProperties>(properties: T) =>
  Type.Object(properties, { additionalProperties: false });

export const importSchema = Type.Object(
  {
    id: Type.String(),
    status: oneOf(IMPORT_STATUSES),
    totalFiles: orNull(count()),
    folderCount: orNull(count()),
    filesRead: count(),
    currentFileName: orNull(Type.String()),
    addedCount: count(),
    newestAdded: Type.Array(
      closed({
        startedAt: Type.String({ format: 'date-time' }),
        distanceKm: Type.Number(),
      }),
      { maxItems: 5 },
    ),
    skipped: closed({ duplicates: count(), tooShort: count() }),
    failed: Type.Array(closed({ name: Type.String(), reason: oneOf(FAILURE_REASONS) })),
    ridesInVelora: count(),
  },
  { $id: 'Import', additionalProperties: false },
);

export const errorSchema = Type.Object(
  { message: Type.String() },
  { $id: 'Error', additionalProperties: false },
);

const errorAnswer = (description: string) =>
  Type.Unsafe<{ message: string }>({ $ref: 'Error#', description });
const importRef = () => Type.Unsafe<Import>({ $ref: 'Import#' });
const importAnswer = (description: string) =>
  Type.Object({ import: importRef() }, { description, additionalProperties: false });

const BAD_REQUEST = errorAnswer('Velora could not read the request.');
const UNKNOWN = errorAnswer('Velora does not know this import.');
const params = closed({ id: Type.String() });

export const startImportSchema = {
  operationId: 'startImport',
  summary: 'Start an import',
  body: closed({}),
  response: {
    201: importAnswer('The import, looking for files.'),
    400: BAD_REQUEST,
    409: errorAnswer('An import is already running.'),
  },
};

export const foundFilesSchema = {
  operationId: 'reportFoundFiles',
  summary: 'The files of an import are listed',
  description: 'totalFiles 0 ends the import at once; firstName is then left out.',
  params,
  body: closed({
    totalFiles: count(),
    folderCount: count(),
    firstName: Type.Optional(Type.String()),
  }),
  response: {
    200: importAnswer('The import, running, or finished without files.'),
    400: BAD_REQUEST,
    404: UNKNOWN,
    409: errorAnswer('The files were already listed, or the import has ended.'),
  },
};

export const importFileSchema = {
  operationId: 'importFile',
  summary: 'Import one file',
  description:
    'The body is the bytes of the file, at most 50 MB. nextName is left out for the last file, which ends the import. A file that is not taken is a normal answer, listed in failed or skipped.',
  consumes: ['application/octet-stream'],
  params,
  querystring: closed({
    name: Type.String({ minLength: 1 }),
    nextName: Type.Optional(Type.String({ minLength: 1 })),
  }),
  // Bytes are not checked against a schema; this only describes them.
  body: Type.Unsafe<Buffer>({ description: 'The bytes of the file.' }),
  response: {
    200: importAnswer('The import after this file.'),
    400: BAD_REQUEST,
    404: UNKNOWN,
    409: errorAnswer('The import is not running.'),
    413: errorAnswer('The file is larger than 50 MB.'),
  },
};

export const fileNotSentSchema = {
  operationId: 'reportFileNotSent',
  summary: 'A file the browser does not send',
  description:
    'Counted as read and listed in failed. nextName is left out for the last file, which ends the import.',
  params,
  body: closed({
    name: Type.String({ minLength: 1 }),
    reason: oneOf(NOT_SENT_REASONS),
    nextName: Type.Optional(Type.String({ minLength: 1 })),
  }),
  response: {
    200: importAnswer('The import after this file.'),
    400: BAD_REQUEST,
    404: UNKNOWN,
    409: errorAnswer('The import is not running.'),
  },
};

export const currentImportSchema = {
  operationId: 'getCurrentImport',
  summary: 'What the panel should show',
  description: 'The running import, or an ended one that has not been seen yet, else null.',
  response: {
    200: Type.Object(
      { import: orNull(importRef()) },
      { description: 'That import, or null.', additionalProperties: false },
    ),
  },
};

export const getImportSchema = {
  operationId: 'getImport',
  summary: 'One import, seen or not',
  params,
  response: {
    200: importAnswer('The import.'),
    404: errorAnswer('Velora does not know this import, or a newer one replaced it.'),
  },
};

export const stopImportSchema = {
  operationId: 'stopImport',
  summary: 'Stop an import',
  description:
    'No body. Also while looking for files. Rides already added stay; files not read are totalFiles minus filesRead. An import that has ended is not changed.',
  params,
  response: {
    200: importAnswer('The import: stopped, or finished if it ended first.'),
    404: UNKNOWN,
  },
};

export const seenImportSchema = {
  operationId: 'markImportSeen',
  summary: 'The result has been shown',
  description: 'No body. For an import that is still running nothing changes.',
  params,
  response: {
    200: importAnswer('The import.'),
    404: UNKNOWN,
  },
};

export const connectionSchema = {
  operationId: 'openImportConnection',
  summary: 'Held open by the importing tab',
  description:
    'Server-sent events, without any event: an open connection says that the tab is there. Velora closes it when the import ends. An import without a connection for 6 seconds, from its start or after a break, is stopped.',
  params,
  response: {
    200: {
      description: 'Open until the import ends.',
      content: { 'text/event-stream': { schema: Type.String() } },
    },
    204: Type.Null({ description: 'The import is not running.' }),
  },
};
