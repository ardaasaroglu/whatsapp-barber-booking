import { afterEach, describe, expect, it, vi } from "vitest";
import { isLoginConfigured, pinMatches, sessionToken } from "@/server/auth";

afterEach(() => {
  vi.unstubAllEnvs();
});

function production(pin: string, secret = "a-long-random-secret-value") {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("BARBER_PIN", pin);
  vi.stubEnv("AUTH_SECRET", secret);
}

describe("sign-in rules in production", () => {
  it("keeps sign-in off until the PIN has 6+ digits and the secret 16+ characters", () => {
    production("1234");
    expect(isLoginConfigured()).toBe(false);
    production("12345a");
    expect(isLoginConfigured()).toBe(false);
    production("123456", "short");
    expect(isLoginConfigured()).toBe(false);
    production("123456");
    expect(isLoginConfigured()).toBe(true);
  });

  it("matches only the exact PIN", () => {
    production("482913");
    expect(pinMatches("482913")).toBe(true);
    expect(pinMatches("482914")).toBe(false);
    expect(pinMatches("")).toBe(false);
  });

  it("signs every device out when the PIN changes", () => {
    production("482913");
    const before = sessionToken();
    production("482914");
    expect(sessionToken()).not.toBe(before);
  });
});

describe("sign-in in development", () => {
  it("works out of the box with PIN 1234", () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("BARBER_PIN", "");
    vi.stubEnv("AUTH_SECRET", "");
    expect(isLoginConfigured()).toBe(true);
    expect(pinMatches("1234")).toBe(true);
  });
});
