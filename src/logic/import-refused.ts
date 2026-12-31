export type Refusal = 'unknown' | 'already_running' | 'ended' | 'not_listed' | 'already_listed';

const REFUSALS: Record<Refusal, string> = {
  unknown: 'Velora does not know this import.',
  already_running: 'An import is already running.',
  ended: 'This import has ended.',
  not_listed: 'The files of this import are not listed yet.',
  already_listed: 'The files of this import are already listed.',
};

export class ImportRefused extends Error {
  readonly refusal: Refusal;

  constructor(refusal: Refusal) {
    super(REFUSALS[refusal]);
    this.refusal = refusal;
  }
}
