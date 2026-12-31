import type {
  CreatorLetter,
  Letter,
  LetterPage,
  PublicLetter,
  TrialUsage,
} from "../domain/model";
export interface LetterRepository {
  create(owner: string, letter: Letter): Promise<CreatorLetter>;
  read(owner: string, id: string): Promise<CreatorLetter>;
  update(owner: string, id: string, letter: Letter): Promise<CreatorLetter>;
  list(
    owner: string,
    cursor: string | undefined,
    limit: number,
  ): Promise<LetterPage>;
  publish(
    owner: string,
    id: string,
    hash: string,
    rotate: boolean,
    freeDurationSeconds: number,
    trialLimit: number,
    trialOwner: string | null,
    paidOnly?: boolean,
    allowDebit?: boolean,
  ): Promise<{ expiresAt: string | null }>;
  revoke(owner: string, id: string): Promise<unknown>;
  delete(owner: string, id: string): Promise<unknown>;
  resolve(hash: string): Promise<PublicLetter>;
  trials(
    owner: string | null,
    limit: number,
    trialOwner: string | null,
  ): Promise<TrialUsage>;
  policy(): Promise<{ maxChars: number }>;
}
export interface ShareTokens {
  generate(): string;
  hash(token: string): string;
}
