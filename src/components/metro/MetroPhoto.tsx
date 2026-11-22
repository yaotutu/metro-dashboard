'use client';

import { ImageIcon } from 'lucide-react';
import { useEffect, useRef, useSyncExternalStore, type ReactNode } from 'react';
import type { MetroPhotoImage, TileSpan } from './types';

const COMPACT_PORTRAIT = '(max-width: 579px) and (orientation: portrait)';
const PHOTO_DWELL_MS = 8_000;
const PHOTO_FADE_MS = 250;
const PAN_END = 'translate(var(--photo-pan-x), var(--photo-pan-y))';

type PhotoFrame = { image: HTMLImageElement; index: number };

function subscribeToCompact(listener: () => void) {
  const media = window.matchMedia(COMPACT_PORTRAIT);
  media.addEventListener('change', listener);
  return () => media.removeEventListener('change', listener);
}

function fitPhoto(image: HTMLImageElement, width: number, height: number) {
  const scale = Math.max(width / image.naturalWidth, height / image.naturalHeight);
  const imageWidth = image.naturalWidth * scale;
  const imageHeight = image.naturalHeight * scale;
  image.style.width = `${imageWidth}px`;
  image.style.height = `${imageHeight}px`;
  // Start centered and move only into the extra image area, on the axis that was cropped.
  image.style.setProperty('--photo-pan-x', `${-Math.min((imageWidth - width) / 2, width / 3)}px`);
  image.style.setProperty('--photo-pan-y', `${-Math.min((imageHeight - height) / 2, height / 3)}px`);
}

function playPhotos(viewport: HTMLDivElement, photos: readonly MetroPhotoImage[], cycle: boolean) {
  const screen = viewport.closest<HTMLElement>('.metro-screen');
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const failed = new Set<string>();
  let inView = false;
  let disposed = false;
  let animation: Animation | undefined;
  let fading = false;
  let wake: (() => void) | undefined;
  const visible = () => inView && !document.hidden;
  const playing = () => visible() && !reduced.matches
    && !screen?.matches('[data-paused="true"], [data-editing="true"]');

  const sync = () => {
    if (animation) {
      if (playing()) {
        if (animation.playState === 'paused') animation.play();
      } else if (animation.playState === 'running') {
        // Leave a complete photo on screen if playback stops during a cross-fade.
        if (fading) animation.finish();
        else animation.pause();
      }
    }
    wake?.();
  };
  const waitUntil = (ready: () => boolean) => new Promise<boolean>((resolve) => {
    wake = () => {
      if (!disposed && !ready()) return;
      wake = undefined;
      resolve(!disposed);
    };
    wake();
  });
  const fit = (image: HTMLImageElement) => fitPhoto(image, viewport.clientWidth, viewport.clientHeight);
  const size = new ResizeObserver(() => {
    for (const image of viewport.querySelectorAll('img')) fit(image);
  });
  size.observe(viewport);
  const intersection = new IntersectionObserver(([entry]) => {
    inView = entry.isIntersecting && entry.intersectionRatio >= .01;
    sync();
  }, { root: screen, threshold: .01 });
  intersection.observe(viewport);
  const controls = new MutationObserver(sync);
  if (screen) controls.observe(screen, { attributes: true, attributeFilter: ['data-paused', 'data-editing'] });
  reduced.addEventListener('change', sync);
  document.addEventListener('visibilitychange', sync);

  async function loadFrom(start: number, count: number, ready: () => boolean): Promise<PhotoFrame | undefined> {
    for (let offset = 0; offset < count; offset += 1) {
      const index = (start + offset) % photos.length;
      const photo = photos[index];
      if (failed.has(photo.src)) continue;
      if (!await waitUntil(ready) || disposed) return;
      const image = new Image();
      image.className = 'photo-image';
      image.alt = photo.alt ?? '';
      image.decoding = 'async';
      image.draggable = false;
      image.src = photo.src;
      try {
        await image.decode();
        if (!disposed) return { image, index };
        return;
      } catch {
        failed.add(photo.src);
      }
    }
  }

  async function run() {
    const first = await loadFrom(0, photos.length, visible);
    if (!first || !await waitUntil(visible) || disposed) return;
    let current: PhotoFrame = first;
    fit(current.image);
    viewport.append(current.image);
    if (!cycle) return;

    while (await waitUntil(playing) && !disposed) {
      const pan = current.image.animate([
        { transform: 'none', easing: 'ease-in-out' },
        { transform: PAN_END, offset: .85 },
        { transform: PAN_END },
      ], { duration: PHOTO_DWELL_MS, fill: 'forwards' });
      animation = pan;
      const [next] = await Promise.all([
        loadFrom(current.index + 1, photos.length - 1, playing),
        pan.finished.catch(() => undefined),
      ]);
      if (!next || !await waitUntil(playing) || disposed) return;

      fit(next.image);
      next.image.setAttribute('aria-hidden', 'true');
      viewport.append(next.image);
      fading = true;
      const fade = next.image.animate([{ opacity: 0 }, { opacity: 1 }], {
        duration: PHOTO_FADE_MS, easing: 'ease-out', fill: 'both',
      });
      animation = fade;
      await fade.finished.catch(() => undefined);
      if (disposed) return;
      current.image.remove();
      pan.cancel();
      next.image.removeAttribute('aria-hidden');
      fade.cancel();
      animation = undefined;
      fading = false;
      current = next;
    }
  }
  void run();

  return () => {
    disposed = true;
    wake?.();
    size.disconnect();
    intersection.disconnect();
    controls.disconnect();
    reduced.removeEventListener('change', sync);
    document.removeEventListener('visibilitychange', sync);
    for (const motion of viewport.getAnimations({ subtree: true })) motion.cancel();
    viewport.replaceChildren();
  };
}

/** Full-bleed photos with a fixed caption and a player-owned slideshow. */
export function MetroPhoto({ title, images, cover, span, controls }: {
  title: string;
  images: readonly MetroPhotoImage[];
  cover?: MetroPhotoImage;
  span: TileSpan;
  controls?: ReactNode;
}) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const compact = useSyncExternalStore(subscribeToCompact, () => window.matchMedia(COMPACT_PORTRAIT).matches, () => false);
  const size = (compact ? span.compact : undefined) ?? span;
  const small = size.columns === 1 && size.rows === 1;
  const playlist = small && cover ? [cover, ...images.filter(({ src }) => src !== cover.src)] : images;
  // A title or layout refresh must not restart the same ordered list of photos.
  const playlistKey = JSON.stringify(playlist);
  const cycle = !small && images.length > 1;
  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    return playPhotos(viewport, JSON.parse(playlistKey) as MetroPhotoImage[], cycle);
  }, [playlistKey, cycle]);

  return (
    <figure className="photo-content" data-controls={controls != null}>
      <ImageIcon className="photo-placeholder tile-glyph" size={24} aria-hidden="true" />
      <div className="photo-film" ref={viewportRef} />
      <figcaption className={small ? 'sr-only' : 'tile-caption photo-caption'}>{title}</figcaption>
      {controls && <div className="tile-motion-controls">{controls}</div>}
    </figure>
  );
}
