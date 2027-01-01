// SPDX-FileCopyrightText: 2026 Pace Wisdom Solutions Pvt. Ltd.
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useRef } from "react";

export type VideoPlaybackState = "ready" | "playing" | "paused" | "ended";

type YTPlayer = {
  getDuration: () => number;
  getCurrentTime: () => number;
  destroy: () => void;
};

type YTPlayerEvent = { target: YTPlayer; data: number };

type YTPlayerOptions = {
  videoId: string;
  playerVars?: Record<string, string | number>;
  events?: {
    onReady?: (event: YTPlayerEvent) => void;
    onStateChange?: (event: YTPlayerEvent) => void;
  };
};

type YTNamespace = {
  Player: new (element: HTMLElement, options: YTPlayerOptions) => YTPlayer;
};

type YouTubeWindow = {
  YT?: YTNamespace;
  onYouTubeIframeAPIReady?: () => void;
};

const YT_SCRIPT_SRC = "https://www.youtube.com/iframe_api";
let ytApiPromise: Promise<YTNamespace> | null = null;

function loadYouTubeApi(): Promise<YTNamespace> {
  const win = window as unknown as YouTubeWindow;
  if (win.YT?.Player) return Promise.resolve(win.YT);
  if (!ytApiPromise) {
    ytApiPromise = new Promise<YTNamespace>((resolve) => {
      const previous = win.onYouTubeIframeAPIReady;
      win.onYouTubeIframeAPIReady = () => {
        previous?.();
        if (win.YT) resolve(win.YT);
      };
      if (!document.querySelector(`script[src="${YT_SCRIPT_SRC}"]`)) {
        const script = document.createElement("script");
        script.src = YT_SCRIPT_SRC;
        script.async = true;
        document.head.appendChild(script);
      }
      if (win.YT?.Player) resolve(win.YT);
    });
  }
  return ytApiPromise;
}

export default function VideoPlayer({
  title,
  yid,
  startSeconds,
  onReady,
  onPlayback,
}: {
  readonly title: string;
  readonly yid: string;
  readonly startSeconds?: number;
  readonly onReady?: (durationSeconds: number) => void;
  readonly onPlayback?: (
    state: VideoPlaybackState,
    positionSeconds: number,
    durationSeconds: number,
  ) => void;
}) {
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const callbacksRef = useRef({ onReady, onPlayback });
  const startRef = useRef(startSeconds);

  useEffect(() => {
    callbacksRef.current = { onReady, onPlayback };
  }, [onReady, onPlayback]);

  useEffect(() => {
    startRef.current = startSeconds;
  }, [startSeconds]);

  useEffect(() => {
    let cancelled = false;
    let player: YTPlayer | null = null;
    let pollId: number | null = null;

    const stopPolling = () => {
      if (pollId != null) {
        window.clearInterval(pollId);
        pollId = null;
      }
    };

    const report = (state: VideoPlaybackState) => {
      if (!player) return;
      const position = player.getCurrentTime?.() ?? 0;
      const duration = player.getDuration?.() ?? 0;
      callbacksRef.current.onPlayback?.(state, position, duration);
    };

    loadYouTubeApi()
      .then((YT) => {
        if (cancelled || !containerRef.current) return;
        const start = startRef.current;
        const playerVars: Record<string, string | number> = {
          rel: 0,
          modestbranding: 1,
          enablejsapi: 1,
          origin: window.location.origin,
        };
        if (start && start > 1) playerVars.start = Math.floor(start);

        player = new YT.Player(containerRef.current, {
          videoId: yid,
          playerVars,
          events: {
            onReady: (event) => {
              const iframe = wrapperRef.current?.querySelector("iframe");
              if (iframe) {
                iframe.setAttribute("title", title);
                iframe.setAttribute("allowfullscreen", "true");
              }
              const duration = event.target.getDuration?.() ?? 0;
              if (duration > 0) callbacksRef.current.onReady?.(duration);
            },
            onStateChange: (event) => {
              if (event.data === 1) {
                report("playing");
                stopPolling();
                pollId = window.setInterval(() => report("playing"), 1000);
              } else if (event.data === 0) {
                stopPolling();
                report("ended");
              } else if (event.data === 2 || event.data === 3) {
                stopPolling();
                report("paused");
              }
            },
          },
        });
      })
      .catch((err: unknown) => {
        console.error("Failed to load YouTube player", err);
      });

    return () => {
      cancelled = true;
      stopPolling();
      try {
        player?.destroy();
      } catch {
        // Player may not have finished initialising.
      }
    };
  }, [title, yid]);

  return (
    <div
      ref={wrapperRef}
      className="aspect-video w-full max-w-2xl mx-auto rounded-3xl overflow-hidden bg-black shadow-2xl transition-all duration-700"
    >
      <div ref={containerRef} className="w-full h-full" />
    </div>
  );
}
