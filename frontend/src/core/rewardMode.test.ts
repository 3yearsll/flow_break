import { describe, expect, it } from "vitest";
import { selectRewardMode } from "./rewardMode";
import { defaultSettings } from "./settings";

describe("rewardMode", () => {
  it("keeps an explicit darkroom selection even when no photos are readable", () => {
    expect(selectRewardMode({ ...defaultSettings, rewardMode: "memory" }, 0)).toBe("memory");
  });

  it("falls back to coffee for random breaks without photos", () => {
    expect(selectRewardMode({ ...defaultSettings, rewardMode: "random" }, 0)).toBe("zen");
  });
});
