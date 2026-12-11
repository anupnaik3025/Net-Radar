import { describe, expect, it } from "vitest";
import { normalizeBackendApiUrl } from "./nativeAndroidBridge";

describe("normalizeBackendApiUrl", () => {
  it("appends /api/v1 when missing and trims trailing slashes", () => {
    expect(normalizeBackendApiUrl("http://192.168.1.25:8000/")).toBe(
      "http://192.168.1.25:8000/api/v1"
    );
    expect(normalizeBackendApiUrl("https://api.netradar.example/api/v1/")).toBe(
      "https://api.netradar.example/api/v1"
    );
  });

  it("falls back to Android emulator host default when empty", () => {
    expect(normalizeBackendApiUrl("   ")).toBe("http://10.0.2.2:8000/api/v1");
  });
});
