'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Headphones, Play } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Meter, MonoLabel } from '@/components/ui/telemetry';

const readCount = (key: string) => {
  if (typeof window === 'undefined') return 0;
  const n = Number(window.sessionStorage.getItem(key));
  return Number.isInteger(n) && n > 0 ? n : 0;
};

/**
 * A listening question's recording (/api/mocks/audio). With `plays`, it can be started that
 * many times and then runs to its end without pausing, as a real paper's recording does; the
 * count is kept in session storage under `countKey`, so reloading the page does not reset it.
 * Without `plays`, as at A-Level, the student controls the recording.
 */
export function ListeningPlayer({ src, plays, countKey }: { src: string; plays: number | null; countKey: string }) {
  const [url, setUrl] = useState<string | null>(null);
  const [status, setStatus] = useState<'idle' | 'loading' | 'playing' | 'error'>(plays === null ? 'loading' : 'idle');
  const [used, setUsed] = useState(() => readCount(countKey));
  const [progress, setProgress] = useState(0);
  const player = useRef<HTMLAudioElement | null>(null);

  const fetchRecording = useCallback(async () => {
    const response = await fetch(src);
    if (!response.ok) throw new Error('Recording unavailable');
    return URL.createObjectURL(await response.blob());
  }, [src]);

  // The student controls an unlimited recording, so load it straight away.
  useEffect(() => {
    if (plays !== null) return;
    let cancelled = false;
    fetchRecording()
      .then((next) => {
        if (cancelled) return URL.revokeObjectURL(next);
        setUrl(next);
        setStatus('idle');
      })
      .catch(() => {
        if (!cancelled) setStatus('error');
      });
    return () => {
      cancelled = true;
    };
  }, [plays, fetchRecording]);

  useEffect(
    () => () => {
      if (url) URL.revokeObjectURL(url);
    },
    [url]
  );
  useEffect(() => () => player.current?.pause(), []);

  const left = plays === null ? null : Math.max(0, plays - used);

  const play = async () => {
    if (!left || status === 'playing' || status === 'loading') return;
    let source = url;
    if (!source) {
      setStatus('loading');
      try {
        source = await fetchRecording();
      } catch {
        setStatus('error');
        return;
      }
      setUrl(source);
    }
    // Counted as it starts, so stopping it early or reloading cannot buy another play.
    const count = readCount(countKey) + 1;
    window.sessionStorage.setItem(countKey, String(count));
    setUsed(count);
    const audio = new Audio(source);
    audio.ontimeupdate = () => setProgress(audio.duration ? audio.currentTime / audio.duration : 0);
    audio.onended = () => {
      setStatus('idle');
      setProgress(0);
    };
    player.current = audio;
    setStatus('playing');
    try {
      await audio.play();
    } catch {
      setStatus('error');
    }
  };

  return (
    <div className="mt-2 space-y-2 rounded-lg border border-subtle bg-surface-sunken p-4 print:hidden">
      <div className="flex items-center gap-2">
        <Headphones className="size-4 text-accent" />
        <MonoLabel>Recording</MonoLabel>
        {left !== null ? (
          <span className="ml-auto text-sm text-content-muted">{left === 1 ? '1 play left' : left + ' plays left'}</span>
        ) : null}
      </div>
      {status === 'error' ? (
        <p className="text-sm text-danger">The recording could not be loaded. Check your connection and reload the page.</p>
      ) : plays === null ? (
        url ? (
          <audio controls src={url} className="w-full" />
        ) : (
          <p className="text-sm text-content-muted">Loading the recording…</p>
        )
      ) : (
        <div className="flex items-center gap-3">
          <Button className="font-bold!" disabled={!left || status === 'playing' || status === 'loading'} onClick={play}>
            <Play className="size-4" />
            {status === 'playing' ? 'Playing…' : status === 'loading' ? 'Loading…' : left ? 'Play recording' : 'No plays left'}
          </Button>
          {status === 'playing' ? <Meter className="flex-1" fraction={progress} label="Recording progress" /> : null}
        </div>
      )}
    </div>
  );
}
