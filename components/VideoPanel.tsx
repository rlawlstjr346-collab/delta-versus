"use client";

import { useEffect, useState } from "react";
import { LiteYouTube } from "./LiteYouTube";
import type { CategoryKey, VideoBucket, VideosResponse } from "@/lib/types";

interface VideoPanelProps {
  mode: "single" | "compare";
  nameA: string;
  nameB?: string | null;
  category: CategoryKey;
  embedded?: boolean;
}

export function VideoPanel({ mode, nameA, nameB, category, embedded = false }: VideoPanelProps) {
  const [lang, setLang] = useState<"ko" | "global">("ko");
  const [excludeShorts, setExcludeShorts] = useState(true);
  const [data, setData] = useState<VideosResponse | null>(null);
  const [activeBucket, setActiveBucket] = useState<VideoBucket | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams();
        params.set("q", nameA);
        if (mode === "compare" && nameB) params.set("b", nameB);
        params.set("lang", lang);
        params.set("category", category);
        params.set("excludeShorts", excludeShorts ? "1" : "0");
        if (refreshTick > 0) params.set("refresh", "1");

        const res = await fetch(`/api/videos?${params.toString()}`);
        if (!res.ok) throw new Error(`영상 조회 실패 (${res.status})`);
        const json = (await res.json()) as VideosResponse;
        if (!cancelled) {
          setData(json);
          const firstNonEmpty = json.buckets.find((b) => b.videos.length > 0) ?? json.buckets[0];
          setActiveBucket(firstNonEmpty?.bucket ?? null);
        }
      } catch (e) {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : "유튜브 영상을 불러오지 못했습니다.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [mode, nameA, nameB, category, lang, excludeShorts, refreshTick]);

  const currentBucket = data?.buckets.find((b) => b.bucket === activeBucket) ?? data?.buckets[0] ?? null;

  return (
    <div className={embedded ? "video-embedded" : "panel"} data-testid="video-panel">
      <div className="section-head" style={{ marginBottom: 10 }}>
        <div>
          <h2 className="section-title" style={{ marginBottom: 2 }}>
            실존 유튜브 리뷰 · 실측 영상 (페이지 내 즉시 재생)
          </h2>
          <div style={{ fontSize: "0.8rem", color: "var(--ink-muted)" }}>
            클릭 전에는 iframe을 로드하지 않으며(Lite Facade), 썸네일 클릭 시 바로 인라인 재생됩니다.
          </div>
        </div>

        <div className="toolbar-actions">
          <div className="region-switch" role="group" aria-label="영상 언어 선택">
            <button
              type="button"
              className={`region-btn ${lang === "ko" ? "active" : ""}`}
              onClick={() => setLang("ko")}
            >
              한국어
            </button>
            <button
              type="button"
              className={`region-btn ${lang === "global" ? "active" : ""}`}
              onClick={() => setLang("global")}
            >
              글로벌
            </button>
          </div>
          <label style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: "0.8rem", color: "var(--ink-secondary)" }}>
            <input
              type="checkbox"
              checked={excludeShorts}
              onChange={(e) => setExcludeShorts(e.target.checked)}
            />
            60초 미만 쇼츠 제외
          </label>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setRefreshTick((t) => t + 1)}
            disabled={loading}
          >
            새로고침
          </button>
        </div>
      </div>

      {data && data.buckets.length > 0 && (
        <div className="video-tabs" role="tablist">
          {data.buckets.map((b) => (
            <button
              key={b.bucket}
              type="button"
              role="tab"
              aria-selected={currentBucket?.bucket === b.bucket}
              className={`tab-btn ${currentBucket?.bucket === b.bucket ? "active" : ""}`}
              onClick={() => setActiveBucket(b.bucket)}
            >
              {b.label} <span className="tabular">({b.videos.length})</span>
            </button>
          ))}
        </div>
      )}

      {loading && (
        <div style={{ padding: "20px 0", fontSize: "0.88rem", color: "var(--ink-muted)" }}>
          실존 유튜브 영상 ID 리졸브 및 oEmbed 검증 중...
        </div>
      )}

      {error && <div className="status-banner error">{error}</div>}

      {!loading && currentBucket && currentBucket.videos.length > 0 && (
        <div className="video-grid">
          {currentBucket.videos.map((v) => (
            <LiteYouTube key={v.videoId} video={v} />
          ))}
        </div>
      )}

      {!loading && currentBucket && currentBucket.videos.length === 0 && !error && (
        <div style={{ padding: "14px 0", fontSize: "0.86rem", color: "var(--ink-muted)" }}>
          현재 언어({lang === "ko" ? "한국어" : "글로벌"})에서 검증된 영상이 없습니다. 상단 언어 스위치를{" "}
          <strong>{lang === "ko" ? "글로벌" : "한국어"}</strong>로 전환해 확인해 보세요.
        </div>
      )}
    </div>
  );
}
