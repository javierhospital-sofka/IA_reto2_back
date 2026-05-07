import type { DemoUser } from "../../domain/entities/User";
import type { UserRepository } from "../../application/ports/UserRepository";

export class InMemoryUserRepository implements UserRepository {
  private readonly users: DemoUser[];

  public constructor(email: string, password: string) {
    this.users = [
      {
        id: "usr-demo-admin",
        email,
        displayName: "Admin Retail",
        role: "inventory_admin",
        password
      }
    ];
  }

  public async findByEmail(email: string): Promise<DemoUser | undefined> {
    return this.users.find((user) => user.email === email);
  }

  public async findById(id: string): Promise<DemoUser | undefined> {
    return this.users.find((user) => user.id === id);
  }
}
