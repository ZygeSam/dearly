import "server-only";
import { revealsRepository } from "@/modules/reveals/infrastructure/repository";
import { hashOpaqueToken } from "@/composition/group-enterprise";

export const reveals = revealsRepository;

export async function resolveLetterReveal(token: string) {
  try {
    return await revealsRepository.getByTokenHash(hashOpaqueToken(token));
  } catch {
    return {};
  }
}
