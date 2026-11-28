import React, { useEffect, useState } from 'react';
import { ExternalLink, Loader2, Play, RefreshCw, Video } from 'lucide-react';
import { auth } from '../lib/firebase';

export interface RecipeVideoItem {
  videoId: string;
  title: string;
  channel: string;
  duration: string;
  thumbnail: string;
  embedUrl: string;
  watchUrl: string;
}

interface CachedVideoLookup {
  videos: RecipeVideoItem[];
  searchUrl: string;
}

const clientVideoCache = new Map<string, CachedVideoLookup>();

interface RecipeVideoPlayerProps {
  query: string;
  title?: string;
  compact?: boolean;
}

export const RecipeVideoPlayer: React.FC<RecipeVideoPlayerProps> = ({
  query,
  title,
  compact = false,
}) => {
  const normalizedQuery = query.trim();
  const [videos, setVideos] = useState<RecipeVideoItem[]>([]);
  const [searchUrl, setSearchUrl] = useState<string>(
    `https://www.youtube.com/results?search_query=${encodeURIComponent(`${normalizedQuery} receta facil paso a paso`)}`
  );
  const [activeIdx, setActiveIdx] = useState(0);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [reloadTick, setReloadTick] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const cacheKey = normalizedQuery.toLowerCase();

    const loadVideos = async () => {
      if (!normalizedQuery) {
        setLoading(false);
        return;
      }

      if (reloadTick === 0 && clientVideoCache.has(cacheKey)) {
        const hit = clientVideoCache.get(cacheKey)!;
        setVideos(hit.videos);
        setSearchUrl(hit.searchUrl);
        setActiveIdx(0);
        setErrorMsg('');
        setLoading(false);
        return;
      }

      setLoading(true);
      setErrorMsg('');

      try {
        const token = await auth.currentUser?.getIdToken();
        const headers: Record<string, string> = {};
        if (token) {
          headers.Authorization = `Bearer ${token}`;
        }

        const resp = await fetch(
          `/api/recipes/videos?q=${encodeURIComponent(normalizedQuery)}`,
          { headers }
        );
        const data = (await resp.json().catch(() => ({}))) as {
          videos?: RecipeVideoItem[];
          searchUrl?: string;
          error?: string;
        };

        if (cancelled) return;

        const found = Array.isArray(data.videos) ? data.videos : [];
        const resolvedSearchUrl =
          data.searchUrl ||
          `https://www.youtube.com/results?search_query=${encodeURIComponent(`${normalizedQuery} receta facil paso a paso`)}`;

        setVideos(found);
        setSearchUrl(resolvedSearchUrl);
        setActiveIdx(0);

        if (found.length > 0) {
          clientVideoCache.set(cacheKey, { videos: found, searchUrl: resolvedSearchUrl });
        } else if (!resp.ok && data.error) {
          setErrorMsg(data.error);
        }
      } catch {
        if (!cancelled) {
          setErrorMsg('No se pudo conectar para cargar el video de preparación.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void loadVideos();
    return () => {
      cancelled = true;
    };
  }, [normalizedQuery, reloadTick]);

  const activeVideo = videos[activeIdx] || null;

  if (loading) {
    return (
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 overflow-hidden">
        <div className="aspect-video w-full bg-slate-200/70 dark:bg-slate-800 flex flex-col items-center justify-center gap-2 text-slate-500 dark:text-slate-400">
          <Loader2 className="w-6 h-6 animate-spin text-emerald-600" />
          <p className="text-xs font-medium">Buscando videos de preparación...</p>
        </div>
      </div>
    );
  }

  if (!activeVideo) {
    return (
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 p-5 text-center space-y-3">
        <div className="w-10 h-10 rounded-xl bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 flex items-center justify-center mx-auto">
          <Video className="w-5 h-5" />
        </div>
        <div className="space-y-1">
          <p className="text-sm font-semibold text-slate-900 dark:text-white">
            {errorMsg || 'No encontramos un video incrustado disponible para esta receta'}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Puedes reintentar aquí o abrir directamente los tutoriales paso a paso en YouTube.
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            onClick={() => setReloadTick((n) => n + 1)}
            className="min-h-[40px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Reintentar
          </button>
          <a
            href={searchUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[40px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            Ver tutoriales en YouTube
          </a>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {/* Embedded 16:9 Player */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-950 overflow-hidden">
        <div className="aspect-video w-full">
          <iframe
            key={activeVideo.videoId}
            src={activeVideo.embedUrl}
            title={activeVideo.title || title || 'Video de preparación'}
            className="w-full h-full border-0"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
          />
        </div>
        <div className="px-4 py-3 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
              {activeVideo.title}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {activeVideo.channel}
              {activeVideo.duration ? ` · ${activeVideo.duration}` : ''}
            </p>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <a
              href={activeVideo.watchUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:underline inline-flex items-center gap-1 whitespace-nowrap"
            >
              <span>Abrir en YouTube</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        </div>
      </div>

      {/* Alternative video selector strip */}
      {videos.length > 1 && (
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-slate-600 dark:text-slate-400">
              Otras opciones de video ({videos.length})
            </p>
            <a
              href={searchUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-xs text-slate-500 dark:text-slate-400 hover:text-emerald-700 dark:hover:text-emerald-400 hover:underline whitespace-nowrap"
            >
              Ver más en YouTube
            </a>
          </div>
          <div className={`grid gap-2 ${compact ? 'grid-cols-2' : 'grid-cols-2 sm:grid-cols-4'}`}>
            {videos.map((v, idx) => {
              const isSelected = idx === activeIdx;
              return (
                <button
                  key={v.videoId}
                  type="button"
                  onClick={() => setActiveIdx(idx)}
                  className={`text-left rounded-xl border overflow-hidden transition-colors ${
                    isSelected
                      ? 'border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/40'
                      : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-emerald-300 dark:hover:border-emerald-800'
                  }`}
                >
                  <div className="relative aspect-video bg-slate-200 dark:bg-slate-800 overflow-hidden">
                    <img
                      src={v.thumbnail}
                      alt={v.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/15 to-transparent flex items-end justify-between p-1.5">
                      <span className="w-5 h-5 rounded-full bg-black/65 text-white flex items-center justify-center">
                        <Play className="w-2.5 h-2.5 fill-current ml-0.5" />
                      </span>
                      {v.duration && (
                        <span className="text-[10px] font-mono tabular-nums text-white bg-black/70 px-1.5 py-0.5 rounded">
                          {v.duration}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="p-2">
                    <p className="text-[11px] font-medium text-slate-800 dark:text-slate-200 line-clamp-2 leading-snug">
                      {v.title}
                    </p>
                    <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                      {v.channel}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
