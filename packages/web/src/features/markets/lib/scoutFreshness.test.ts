import { describe, expect, it } from "vitest";
import {
  formatScoutStamp,
  nameUpdatedLine,
  resolveNameStamp,
  resolveUniverseStamp,
  stampIsLastNight,
  universeTapeBusyLine,
  universeTapeSourceLine,
  universeUpdatedLine,
} from "@/features/markets/lib/scoutFreshness";

describe("formatScoutStamp", () => {
  it("formats a calendar day as DD MMM YY", () => {
    expect(formatScoutStamp("2026-09-11")).toBe("11 Sep 26");
  });

  it("formats a publish ISO in UK local time", () => {
    expect(formatScoutStamp("2026-09-11T05:07:32.278Z")).toBe("11 Sep 26, 06:07");
  });

  it("says not yet when the stamp is missing or junk", () => {
    expect(formatScoutStamp(null)).toBe("not yet");
    expect(formatScoutStamp("")).toBe("not yet");
    expect(formatScoutStamp("   ")).toBe("not yet");
    expect(formatScoutStamp("not-a-date")).toBe("not yet");
  });
});

describe("resolveUniverseStamp", () => {
  it("uses overlay asOf, not last-bar days on names", () => {
    expect(
      resolveUniverseStamp({
        asOf: "2026-09-11T05:07:32.278Z",
        sessionDay: "2026-09-10",
        items: [{ tapeUpdatedAt: "2026-09-03" }, { tapeUpdatedAt: "2026-09-04" }],
      }),
    ).toBe("2026-09-11T05:07:32.278Z");
    expect(
      resolveUniverseStamp({
        asOf: "",
        sessionDay: "2026-09-10",
        items: [{ tapeUpdatedAt: "2026-09-04" }],
      }),
    ).toBe("2026-09-10");
    expect(
      resolveUniverseStamp({
        items: [
          { tapeUpdatedAt: "2026-09-03" },
          { tapeUpdatedAt: "2026-09-04" },
          { tapeUpdatedAt: "2026-09-11T05:07:32.278Z" },
        ],
      }),
    ).toBe("2026-09-11T05:07:32.278Z");
    expect(
      resolveUniverseStamp({
        items: [{ tapeUpdatedAt: "2026-09-03" }, { tapeUpdatedAt: "2026-09-04" }],
      }),
    ).toBeNull();
    expect(resolveUniverseStamp({})).toBeNull();
  });
});

describe("resolveNameStamp", () => {
  it("uses overlay publish for scored names and stays empty otherwise", () => {
    expect(resolveNameStamp("2026-09-03", "2026-09-11T05:07:32.278Z")).toBe(
      "2026-09-11T05:07:32.278Z",
    );
    expect(resolveNameStamp("2026-09-11T05:07:32.278Z", null)).toBe(
      "2026-09-11T05:07:32.278Z",
    );
    expect(resolveNameStamp(null, "2026-09-11T05:07:32.278Z")).toBeNull();
    expect(resolveNameStamp(null, null)).toBeNull();
  });
});

describe("Scout freshness lines", () => {
  it("builds the list and per-name copy from the publish stamp", () => {
    expect(
      universeUpdatedLine({ asOf: "2026-09-11T05:07:32.278Z" }),
    ).toBe("List last updated 11 Sep 26, 06:07");
    expect(
      universeUpdatedLine({
        items: [{ tapeUpdatedAt: "2026-09-03" }],
      }),
    ).toBe("List not dated yet");
    expect(universeUpdatedLine({})).toBe("List not dated yet");
    expect(
      nameUpdatedLine("2026-09-04", "2026-09-11T05:07:32.278Z"),
    ).toBe("Updated 11 Sep 26, 06:07");
    expect(nameUpdatedLine(null, "2026-09-11T05:07:32.278Z")).toBe("");
  });

  it("does not describe an undated or older list as last night", () => {
    const undated = [
      universeTapeSourceLine({ today: "2026-09-22" }),
      universeTapeSourceLine({
        items: [{ tapeUpdatedAt: "2026-09-03" }],
        today: "2026-09-22",
      }),
      universeTapeBusyLine({ today: "2026-09-22" }),
      universeTapeSourceLine({
        asOf: "2026-09-11T05:07:32.278Z",
        today: "2026-09-22",
      }),
    ];
    for (const line of undated) {
      expect(line).not.toMatch(/last night/i);
    }
    expect(universeUpdatedLine({})).toBe("List not dated yet");
    expect(stampIsLastNight("2026-09-11T05:07:32.278Z", "2026-09-22")).toBe(
      false,
    );
  });

  it("names last night only for yesterday, and today only for today’s session", () => {
    const lastNight = {
      asOf: "2026-09-21T22:20:00.000Z",
      today: "2026-09-22",
    };
    expect(stampIsLastNight(lastNight.asOf, lastNight.today)).toBe(true);
    expect(universeTapeSourceLine(lastNight)).toMatch(/last night/i);
    expect(universeTapeSourceLine(lastNight)).not.toMatch(/\btoday\b/i);
    expect(universeTapeBusyLine(lastNight)).toMatch(/last night/i);

    const sessionToday = {
      asOf: "2026-09-22T22:20:00.000Z",
      sessionDay: "2026-09-22",
      today: "2026-09-22",
    };
    expect(stampIsLastNight("2026-09-22", "2026-09-22")).toBe(false);
    expect(universeTapeSourceLine(sessionToday)).toMatch(/today/i);
    expect(universeTapeSourceLine(sessionToday)).not.toMatch(/last night/i);
    expect(universeTapeBusyLine(sessionToday)).toMatch(/today/i);
    expect(universeTapeBusyLine(sessionToday)).not.toMatch(/last night/i);

    const publishedTodaySessionYesterday = {
      asOf: "2026-09-22T22:20:00.000Z",
      sessionDay: "2026-09-21",
      today: "2026-09-22",
    };
    expect(universeTapeSourceLine(publishedTodaySessionYesterday)).toMatch(
      /last night/i,
    );
    expect(universeTapeSourceLine(publishedTodaySessionYesterday)).not.toMatch(
      /\btoday\b/i,
    );

    const publishedTodayNoSession = {
      asOf: "2026-09-22T22:20:00.000Z",
      today: "2026-09-22",
    };
    expect(universeTapeSourceLine(publishedTodayNoSession)).not.toMatch(
      /last night/i,
    );
    expect(universeTapeSourceLine(publishedTodayNoSession)).not.toMatch(
      /\btoday\b/i,
    );
  });
});
