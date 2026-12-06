export class ServiceError extends Error {
  constructor(public status: number, message: string, public details?: string[]) {
    super(message);
  }
}

export function required<T>(value: T | undefined, name: string): T {
  if (value === undefined) throw new ServiceError(404, `${name} was not found.`);
  return value;
}

export function databaseCode(error: unknown) {
  return typeof error === "object" && error !== null && "code" in error ? error.code : undefined;
}
