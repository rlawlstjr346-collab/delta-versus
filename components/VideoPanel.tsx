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

export function VideoPanel({ mode, nameA, nameB, category }: VideoPanelProps) {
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
        if (!res.ok) throw new Error(`영상을 불러오지 못했습니다 (${res.status})`);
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
    <div className="vp-root" data-testid="video-panel">
      <div className="vp-head">
        <div>
          <h3 className="vp-title">실제 유튜브 리뷰 · 비교 영상</h3>
          <p className="vp-sub">썸네일을 누르면 이 페이지 안에서 바로 재생됩니다.</p>
        </div>

        <div className="vp-controls">
          <div className="seg-switch" role="group" aria-label="영상 언어 선택">
            <button
              type="button"
              className={`seg-btn ${lang === "ko" ? "is-active" : ""}`}
              onClick={() => setLang("ko")}
            >
              한국어
            </button>
            <button
              type="button"
              className={`seg-btn ${lang === "global" ? "is-active" : ""}`}
              onClick={() => setLang("global")}
            >
              글로벌
            </button>
          </div>
          <label className="vp-checkbox">
            <input
              type="checkbox"
              checked={excludeShorts}
              onChange={(e) => setExcludeShorts(e.target.checked)}
            />
            <span>쇼츠 제외</span>
          </label>
          <button
            type="button"
            className="btn-soft btn-xs"
            onClick={() => setRefreshTick((t) => t + 1)}
            disabled={loading}
          >
            새로고침
          </button>
        </div>
      </div>

      {data && data.buckets.length > 0 && (
        <div className="vp-tabs" role="tablist">
          {data.buckets.map((b) => (
            <button
              key={b.bucket}
              type="button"
              role="tab"
              aria-selected={currentBucket?.bucket === b.bucket}
              className={`vp-tab ${currentBucket?.bucket === b.bucket ? "is-active" : ""}`}
              onClick={() => setActiveBucket(b.bucket)}
            >
              {b.label} <span className="tabular">({b.videos.length})</span>
            </button>
          ))}
        </div>
      )}

      {loading && (
        <div className="vp-loading">
          <span className="vp-spinner" aria-hidden="true" />
          <span>관련 유튜브 영상을 찾고 있습니다...</span>
        </div>
      )}

      {error && <div className="vp-empty">{error}</div>}

      {!loading && currentBucket && currentBucket.videos.length > 0 && (
        <div className="video-grid">
          {currentBucket.videos.map((v) => (
            <LiteYouTube key={v.videoId} video={v} />
          ))}
        </div>
      )}

      {!loading && currentBucket && currentBucket.videos.length === 0 && !error && (
        <div className="vp-empty">
          현재 언어({lang === "ko" ? "한국어" : "글로벌"})에서 표시할 영상이 없습니다. 상단 스위치를{" "}
          <strong>{lang === "ko" ? "글로벌" : "한국어"}</strong>로 전환해 보세요.
        </div>
      )}
    </div>
  );
}
