import { afterEach, describe, expect, it, vi } from "vitest";
import { IntegrationError, NOT_CONFIGURED_MESSAGE } from "./http";
import { oauthConfigured, startOAuth, validateOrigin } from "./providers";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("OAuth provider safeguards", () => {
  it("normalizes HTTPS origins and permits local HTTP development origins", () => {
    expect(validateOrigin("https://app.example.test/some/path")).toBe("https://app.example.test");
    expect(validateOrigin("http://localhost:3000/path")).toBe("http://localhost:3000");
    expect(validateOrigin("http://127.0.0.1:5173")).toBe("http://127.0.0.1:5173");
  });

  it.each(["not a URL", "http://app.example.test", "ftp://app.example.test"]) (
    "rejects unsafe OAuth origin %s",
    origin => {
      expect(() => validateOrigin(origin)).toThrow(IntegrationError);
      try {
        validateOrigin(origin);
      } catch (error) {
        expect(error).toMatchObject({ provider: "internal", code: "invalid_request" });
      }
    }
  );

  it("reports OAuth as unconfigured without contacting a provider", async () => {
    vi.stubEnv("GOOGLE_CLIENT_ID", "");
    vi.stubEnv("GOOGLE_CLIENT_SECRET", "");
    const db = {} as never;

    expect(oauthConfigured("google")).toBe(false);
    await expect(startOAuth(db, "google", "https://app.example.test")).rejects.toMatchObject({
      provider: "google",
      code: "not_configured",
      message: NOT_CONFIGURED_MESSAGE,
    });
  });
});
