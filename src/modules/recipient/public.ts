export { reactionChoices, type Reaction } from "./domain/reactions";
export function createReactionService(
  repo: {
    save(
      hash: string,
      actor: string,
      reaction: import("./domain/reactions").Reaction,
    ): Promise<{ ok: boolean; reaction: string }>;
  },
  hash: (value: string) => string,
) {
  return {
    react: (
      token: string,
      actor: string,
      reaction: import("./domain/reactions").Reaction,
    ) => repo.save(hash(token), actor, reaction),
  };
}
