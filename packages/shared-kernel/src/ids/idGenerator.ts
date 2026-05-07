import { randomUUID } from "crypto";

export type IdGenerator = {
  next(prefix?: string): string;
};

export const createIdGenerator = (): IdGenerator => ({
  next(prefix?: string): string {
    const value = randomUUID();
    return prefix ? `${prefix}_${value}` : value;
  }
});
