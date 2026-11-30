"use client";

import { useState } from "react";
import type { CategoryKey, MarketLink } from "@/lib/types";
import { VideoPanel } from "./VideoPanel";

const MARKET_KIND_LABEL: Record<string, string> = {
  new: "신품",
  resale: "리셀",
  used: "중고",
  community: "커뮤니티",
  global: "해외/직구",
};

interface AuxiliaryPanelSingleProps {
  mode: "single";
  nameA: string;
  category: CategoryKey;
  marketLinks: MarketLink[];
}

interface AuxiliaryPanelCompareProps {
  mode: "compare";
  nameA: string;
  nameB: string;
  category: CategoryKey;
  marketLinks: { a: MarketLink[]; b: MarketLink[] };
}

type AuxiliaryPanelProps = AuxiliaryPanelSingleProps | AuxiliaryPanelCompareProps;

export function AuxiliaryPanel(props: AuxiliaryPanelProps) {
  const [activeTab, setActiveTab] = useState<"none" | "videos" | "markets">("none");

  const marketCount =
    props.mode === "single"
      ? props.marketLinks.length
      : props.marketLinks.a.length + props.marketLinks.b.length;

  function toggleTab(tab: "videos" | "markets") {
    setActiveTab((prev) => (prev === tab ? "none" : tab));
  }

  return (
    <section className="panel aux-panel" data-testid="auxiliary-panel">
      <div className="aux-bar">
        <div className="aux-heading">
          <span className="aux-kicker">보조 검증 도구</span>
          <span className="aux-desc">실사용 벤치마크 영상(Lite Facade) · 국내/직구 시세 장터</span>
        </div>

        <div className="aux-tabs" role="tablist" aria-label="하단 보조 탭">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "videos"}
            className={`tab-btn ${activeTab === "videos" ? "active" : ""}`}
            onClick={() => toggleTab("videos")}
            data-testid="aux-tab-videos"
          >
            {activeTab === "videos" ? "▾ " : "▸ "}유튜브 벤치마크·실사용 영상 보기
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "markets"}
            className={`tab-btn ${activeTab === "markets" ? "active" : ""}`}
            onClick={() => toggleTab("markets")}
            data-testid="aux-tab-markets"
          >
            {activeTab === "markets" ? "▾ " : "▸ "}신품·중고 시세 바로가기 <span className="tabular">({marketCount})</span>
          </button>
        </div>
      </div>

      {activeTab === "videos" && (
        <div className="aux-body">
          <VideoPanel
            mode={props.mode}
            nameA={props.nameA}
            nameB={props.mode === "compare" ? props.nameB : null}
            category={props.category}
            embedded
          />
        </div>
      )}

      {activeTab === "markets" && (
        <div className="aux-body" data-testid="aux-markets-content">
          {props.mode === "single" ? (
            <div className="market-links">
              {props.marketLinks.map((link) => (
                <a
                  key={link.url}
                  href={link.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="market-pill"
                >
                  <span>{link.platform}</span>
                  <span className="market-kind">{MARKET_KIND_LABEL[link.kind] ?? link.kind}</span>
                </a>
              ))}
            </div>
          ) : (
            <div className="verdict-grid" style={{ marginTop: 0 }}>
              <div className="verdict-box">
                <h4>A · {props.nameA} 중고 처분 / 시세</h4>
                <div className="market-links">
                  {props.marketLinks.a.map((link) => (
                    <a
                      key={link.url}
                      href={link.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="market-pill"
                    >
                      <span>{link.platform}</span>
                      <span className="market-kind">{MARKET_KIND_LABEL[link.kind] ?? link.kind}</span>
                    </a>
                  ))}
                </div>
              </div>

              <div className="verdict-box">
                <h4>B · {props.nameB} 신품 / 중고 시세</h4>
                <div className="market-links">
                  {props.marketLinks.b.map((link) => (
                    <a
                      key={link.url}
                      href={link.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="market-pill"
                    >
                      <span>{link.platform}</span>
                      <span className="market-kind">{MARKET_KIND_LABEL[link.kind] ?? link.kind}</span>
                    </a>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
