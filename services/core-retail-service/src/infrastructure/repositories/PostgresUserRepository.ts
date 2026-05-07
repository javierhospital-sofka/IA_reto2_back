import { Pool } from "pg";
import type { UserRepository } from "../../application/ports/UserRepository";
import type { DemoUser } from "../../domain/entities/User";

type UserRow = {
  id: string;
  email: string;
  display_name: string;
  role: DemoUser["role"];
  password: string;
};

export class PostgresUserRepository implements UserRepository {
  public constructor(private readonly pool: Pool) {}

  public async findByEmail(email: string): Promise<DemoUser | undefined> {
    const result = await this.pool.query<UserRow>(
      "select id, email, display_name, role, password from retail_users where email = $1",
      [email]
    );
    const row = result.rows[0];
    return row ? mapUser(row) : undefined;
  }

  public async findById(id: string): Promise<DemoUser | undefined> {
    const result = await this.pool.query<UserRow>(
      "select id, email, display_name, role, password from retail_users where id = $1",
      [id]
    );
    const row = result.rows[0];
    return row ? mapUser(row) : undefined;
  }
}

const mapUser = (row: UserRow): DemoUser => ({
  id: row.id,
  email: row.email,
  displayName: row.display_name,
  role: row.role,
  password: row.password
});
