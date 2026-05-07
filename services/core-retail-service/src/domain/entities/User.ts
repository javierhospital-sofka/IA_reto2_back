import type { UserRole } from "../../../../../packages/shared-kernel/src";

export type DemoUser = {
  id: string;
  email: string;
  displayName: string;
  role: UserRole;
  password: string;
};
