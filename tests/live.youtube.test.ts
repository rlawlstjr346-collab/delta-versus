import { describe, expect, it } from "vitest";
import { resolveVideoBuckets } from "@/lib/youtube";

const VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/;

describe("LIVE YouTube Resolver — 실존 11자리 videoId + oEmbed HTTP 200 검증", () => {
  it("단독 모드 (Sony WH-1000XM5, global) 버킷별 실존 영상 반환", async () => {
    const res = await resolveVideoBuckets({
      mode: "single",
      a: "Sony WH-1000XM5",
      category: "headphone",
      lang: "global",
      forceRefresh: true,
      limitPerBucket: 3,
    });

    expect(res.mode).toBe("single");
    expect(res.buckets.map((b) => b.bucket)).toEqual(["review", "issues", "test"]);

    const allVideos = res.buckets.flatMap((b) => b.videos);
    expect(allVideos.length).toBeGreaterThanOrEqual(3);

    const ids = new Set<string>();
    for (const v of allVideos) {
      expect(v.videoId).toMatch(VIDEO_ID_RE);
      expect(v.verified).toBe(true);
      expect(v.title.length).toBeGreaterThan(2);
      expect(v.thumbnailUrl).toContain(v.videoId);
      expect(ids.has(v.videoId)).toBe(false);
      ids.add(v.videoId);
    }
  });

  it("비교 모드 (Sony WH-1000XM5 vs Sony WH-1000XM6, ko) versus 버킷 최우선 반환", async () => {
    const res = await resolveVideoBuckets({
      mode: "compare",
      a: "Sony WH-1000XM5",
      b: "Sony WH-1000XM6",
      category: "headphone",
      lang: "ko",
      forceRefresh: true,
      limitPerBucket: 3,
    });

    expect(res.mode).toBe("compare");
    expect(res.buckets[0].bucket).toBe("versus");
    const totalVideos = res.buckets.flatMap((b) => b.videos);
    expect(totalVideos.length).toBeGreaterThanOrEqual(2);
    for (const v of totalVideos) {
      expect(v.videoId).toMatch(VIDEO_ID_RE);
      expect(v.verified).toBe(true);
    }
  });
});
