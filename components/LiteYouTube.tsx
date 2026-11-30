"use client";

import { useState } from "react";
import type { VideoItem } from "@/lib/types";

interface LiteYouTubeProps {
  video: VideoItem;
}

export function LiteYouTube({ video }: LiteYouTubeProps) {
  const [playing, setPlaying] = useState(false);

  return (
    <article className="video-card" data-testid={`video-card-${video.videoId}`}>
      <div className="yt-facade">
        {playing ? (
          <iframe
            className="yt-iframe"
            src={`https://www.youtube-nocookie.com/embed/${video.videoId}?autoplay=1&rel=0`}
            title={video.title}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
            allowFullScreen
          />
        ) : (
          <button
            type="button"
            className="yt-facade-btn"
            onClick={() => setPlaying(true)}
            aria-label={`${video.title} 인라인 재생`}
            data-testid={`yt-play-${video.videoId}`}
          >
            <img
              className="yt-thumb"
              src={video.thumbnailUrl}
              alt={video.title}
              loading="lazy"
            />
            <span className="yt-play-overlay" aria-hidden="true">
              <span className="yt-play-circle">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M8 5v14l11-7z" />
                </svg>
              </span>
            </span>
            {video.durationText && <span className="yt-duration">{video.durationText}</span>}
          </button>
        )}
      </div>

      <div className="video-meta">
        <div className="video-title" title={video.title}>
          {video.title}
        </div>
        <div className="video-sub">
          {video.channelName && <span>{video.channelName}</span>}
          {video.viewCountText && <span>· {video.viewCountText}</span>}
          {video.publishedText && <span>· {video.publishedText}</span>}
          <a
            href={`https://www.youtube.com/watch?v=${video.videoId}`}
            target="_blank"
            rel="noopener noreferrer"
            style={{ marginLeft: "auto" }}
          >
            YouTube
          </a>
        </div>
      </div>
    </article>
  );
}
