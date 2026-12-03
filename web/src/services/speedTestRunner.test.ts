import { describe, expect, it, vi } from "vitest";
import { runAuthorizedSpeedTest } from "./speedTestRunner";

describe("runAuthorizedSpeedTest", () => {
  it("refuses to fake a speed test when browser is offline", async () => {
    const spy = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    const result = await runAuthorizedSpeedTest(() => {});
    expect(result.status).toBe("failed");
    expect(result.downloadMbps).toBeNull();
    expect(result.uploadMbps).toBeNull();
    expect(result.failureReason).toMatch(/Internet connectivity is required/i);
    spy.mockRestore();
  });
});
