export class DomainError extends Error {
  constructor(public readonly code: string) {
    super(code);
    this.name = "DomainError";
  }
}
export function requireResult<T>(value: T): T {
  if (value && typeof value === "object" && "error" in value)
    throw new DomainError(String(value.error));
  return value;
}
