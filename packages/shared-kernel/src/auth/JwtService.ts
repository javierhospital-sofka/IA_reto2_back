import jwt from "jsonwebtoken";
import { unauthorized } from "../errors/AppError";

export type UserRole = "inventory_admin" | "inventory_operator" | "viewer";

export type AuthenticatedUser = {
  id: string;
  email: string;
  role: UserRole;
  displayName: string;
};

export type JwtConfig = {
  secret: string;
  issuer: string;
  audience: string;
  expiresIn?: string;
};

export type JwtService = {
  sign(user: AuthenticatedUser): string;
  verify(token: string): AuthenticatedUser;
};

type TokenPayload = AuthenticatedUser & {
  sub: string;
};

export const createJwtService = (config: JwtConfig): JwtService => {
  const expiresIn = config.expiresIn ?? "2h";

  return {
    sign(user: AuthenticatedUser): string {
      const payload: TokenPayload = {
        ...user,
        sub: user.id
      };

      return jwt.sign(payload, config.secret, {
        issuer: config.issuer,
        audience: config.audience,
        expiresIn: expiresIn as jwt.SignOptions["expiresIn"]
      });
    },

    verify(token: string): AuthenticatedUser {
      try {
        const decoded = jwt.verify(token, config.secret, {
          issuer: config.issuer,
          audience: config.audience
        });

        if (typeof decoded === "string") {
          throw unauthorized("Invalid token payload");
        }

        const user = decoded as Partial<TokenPayload>;
        if (
          typeof user.id !== "string" ||
          typeof user.email !== "string" ||
          typeof user.role !== "string" ||
          typeof user.displayName !== "string"
        ) {
          throw unauthorized("Invalid token payload");
        }

        return {
          id: user.id,
          email: user.email,
          role: user.role as AuthenticatedUser["role"],
          displayName: user.displayName
        };
      } catch (error) {
        if (error instanceof Error && error.name === "AppError") {
          throw error;
        }
        throw unauthorized("Invalid or expired token");
      }
    }
  };
};
