// Why a file is not imported, as far as its name and first bytes can tell, and which
// recordings are rides at all (AC-8).
import type { FailureReason } from './import.ts';

const FIT_NAME = /\.fit$/i;
// A .fit file is a header, that says how long the data is, the data and a checksum.
const HEADER_SIZES = [12, 14];
const SIGNATURE = '.FIT';
const SIGNATURE_AT = 8;
const DATA_LENGTH_AT = 4;
const CHECKSUM_BYTES = 2;

const CYCLING_SPORTS: unknown[] = ['cycling', 'e_biking'];
const NO_PARTICULAR_SPORT: unknown[] = [undefined, 'generic', 'all'];
const INDOOR_RIDES: unknown[] = ['indoor_cycling', 'spin'];

export class FileNotImported extends Error {
  readonly reason: FailureReason;

  constructor(reason: FailureReason, detail = `The file is not imported: ${reason}.`) {
    super(detail);
    this.reason = reason;
  }
}

/** Throws for a file that is not worth reading. */
export function checkFile(name: string, bytes: Buffer): void {
  if (!FIT_NAME.test(name)) {
    throw new FileNotImported('not_fit');
  }
  if (isCutShort(bytes)) {
    throw new FileNotImported('cut_short');
  }
}

/** True for a .fit file that ends before its header says it does, or is empty. */
function isCutShort(bytes: Buffer): boolean {
  const headerSize = bytes[0];
  if (headerSize === undefined) {
    return true;
  }
  const signature = bytes.toString('latin1', SIGNATURE_AT, SIGNATURE_AT + SIGNATURE.length);
  if (!HEADER_SIZES.includes(headerSize) || !SIGNATURE.startsWith(signature)) {
    return false;
  }
  return (
    bytes.length < headerSize ||
    bytes.length < headerSize + bytes.readUInt32LE(DATA_LENGTH_AT) + CHECKSUM_BYTES
  );
}

/** Only a clearly different sport is refused (AC-8). */
export function isRideSport(sport: unknown, subSport: unknown): boolean {
  return (
    CYCLING_SPORTS.includes(sport) ||
    NO_PARTICULAR_SPORT.includes(sport) ||
    // The FIT library gives a sport it does not know as its bare number.
    typeof sport === 'number' ||
    INDOOR_RIDES.includes(subSport)
  );
}
