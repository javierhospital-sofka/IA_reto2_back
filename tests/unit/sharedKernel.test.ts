import { describe, it, expect, vi } from "vitest";
import { ZodError, z } from "zod";
import {
  AppError,
  badRequest,
  conflict,
  created,
  errorHandler,
  forbidden,
  notFound,
  ok,
  paginated,
  unauthorized,
  upstreamUnavailable,
  asyncHandler,
  createIdGenerator
} from "../../packages/shared-kernel/src";
import { createJwtService } from "../../packages/shared-kernel/src/auth/JwtService";

const fakeRes = () => {
  const res: {
    statusCode?: number;
    body?: unknown;
    status: (code: number) => typeof res;
    json: (b: unknown) => typeof res;
  } = {
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(b: unknown) {
      this.body = b;
      return this;
    }
  };
  return res;
};

describe("AppError factories", () => {
  it.each([
    [badRequest, "BAD_REQUEST", 400],
    [unauthorized, "UNAUTHORIZED", 401],
    [forbidden, "FORBIDDEN", 403],
    [notFound, "NOT_FOUND", 404],
    [conflict, "CONFLICT", 409],
    [upstreamUnavailable, "UPSTREAM_UNAVAILABLE", 503]
  ] as const)("%p maps to status code", (factory, code, statusCode) => {
    const err = factory("msg") as AppError;
    expect(err).toBeInstanceOf(AppError);
    expect(err.code).toBe(code);
    expect(err.statusCode).toBe(statusCode);
    expect(err.message).toBe("msg");
  });

  it("unauthorized has a default message", () => {
    const err = unauthorized();
    expect(err.message).toBe("Bearer token is required");
  });

  it("forbidden has a default message", () => {
    expect(forbidden().message).toBe("Forbidden");
  });
});

describe("HTTP response helpers", () => {
  it("ok wraps payload as { data }", () => {
    const res = fakeRes();
    ok(res as never, { foo: 1 });
    expect(res.body).toEqual({ data: { foo: 1 } });
  });

  it("created sets status 201 and wraps payload", () => {
    const res = fakeRes();
    created(res as never, { id: "x" });
    expect(res.statusCode).toBe(201);
    expect(res.body).toEqual({ data: { id: "x" } });
  });

  it("paginated includes page/pageSize/total", () => {
    const res = fakeRes();
    paginated(res as never, [1, 2], 25, 2, 10);
    expect(res.body).toEqual({
      data: [1, 2],
      pagination: { page: 2, pageSize: 10, total: 25 }
    });
  });

  it("paginated defaults page=1 and pageSize=20", () => {
    const res = fakeRes();
    paginated(res as never, [], 0);
    expect(res.body).toEqual({
      data: [],
      pagination: { page: 1, pageSize: 20, total: 0 }
    });
  });
});

describe("asyncHandler", () => {
  it("forwards thrown errors to next()", async () => {
    const next = vi.fn();
    const handler = asyncHandler(async () => {
      throw new Error("boom");
    });
    handler({} as never, {} as never, next);
    await new Promise((r) => setTimeout(r, 0));
    expect(next).toHaveBeenCalledTimes(1);
    const arg = next.mock.calls[0]?.[0] as Error;
    expect(arg.message).toBe("boom");
  });

  it("does not call next() on success", async () => {
    const next = vi.fn();
    const handler = asyncHandler(async () => undefined);
    handler({} as never, {} as never, next);
    await new Promise((r) => setTimeout(r, 0));
    expect(next).not.toHaveBeenCalled();
  });
});

describe("errorHandler", () => {
  const next = vi.fn();

  it("returns 400 + details on ZodError", () => {
    const res = fakeRes();
    let zerr: ZodError | undefined;
    try {
      z.object({ a: z.number() }).parse({ a: "x" });
    } catch (e) {
      zerr = e as ZodError;
    }
    errorHandler(zerr, {} as never, res as never, next);
    expect(res.statusCode).toBe(400);
    const body = res.body as { error: { code: string; details: unknown[] } };
    expect(body.error.code).toBe("BAD_REQUEST");
    expect(body.error.details.length).toBeGreaterThan(0);
  });

  it("returns AppError statusCode + code", () => {
    const res = fakeRes();
    errorHandler(notFound("missing"), {} as never, res as never, next);
    expect(res.statusCode).toBe(404);
    expect(res.body).toEqual({
      error: { code: "NOT_FOUND", message: "missing" }
    });
  });

  it("returns 500 for plain Error", () => {
    const res = fakeRes();
    errorHandler(new Error("k"), {} as never, res as never, next);
    expect(res.statusCode).toBe(500);
    expect(res.body).toEqual({
      error: { code: "INTERNAL_ERROR", message: "k" }
    });
  });

  it("returns 500 for non-Error thrown values", () => {
    const res = fakeRes();
    errorHandler("string-error", {} as never, res as never, next);
    expect(res.statusCode).toBe(500);
    expect(res.body).toEqual({
      error: { code: "INTERNAL_ERROR", message: "Unexpected error" }
    });
  });
});

describe("idGenerator", () => {
  const ids = createIdGenerator();

  it("produces unique ids each call", () => {
    expect(ids.next()).not.toBe(ids.next());
  });

  it("prefixes when a kind is provided", () => {
    expect(ids.next("inv")).toMatch(/^inv_/);
    expect(ids.next("mov")).toMatch(/^mov_/);
  });

  it("returns a raw uuid when no prefix is given", () => {
    const value = ids.next();
    expect(value).toMatch(/^[0-9a-f-]{36}$/i);
  });
});

describe("JwtService", () => {
  const svc = createJwtService({
    secret: "test-secret",
    issuer: "test",
    audience: "test"
  });

  it("sign+verify round-trip", () => {
    const token = svc.sign({
      id: "u1",
      email: "u1@local",
      role: "viewer",
      displayName: "U"
    });
    const verified = svc.verify(token);
    expect(verified.id).toBe("u1");
    expect(verified.role).toBe("viewer");
  });

  it("verify throws unauthorized for tampered token", () => {
    expect(() => svc.verify("not.a.jwt")).toThrowError(/Invalid or expired token/);
  });

  it("verify throws unauthorized when signed with different secret", () => {
    const other = createJwtService({
      secret: "other",
      issuer: "test",
      audience: "test"
    });
    const tok = other.sign({
      id: "u1",
      email: "x@y",
      role: "viewer",
      displayName: "X"
    });
    expect(() => svc.verify(tok)).toThrow();
  });
});
