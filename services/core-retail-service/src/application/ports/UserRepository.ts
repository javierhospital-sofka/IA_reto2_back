import type { DemoUser } from "../../domain/entities/User";

export type UserRepository = {
  findByEmail(email: string): Promise<DemoUser | undefined>;
  findById(id: string): Promise<DemoUser | undefined>;
};
