const BLOB_HOST = 'hyx28w95uynwxibt.public.blob.vercel-storage.com';

export function optimizedImageURL(value, width = window.innerWidth <= 640 ? 640 : 1080) {
  try {
    const url = new URL(value, location.href);
    if (location.protocol !== 'https:') return url.href;
    if (url.protocol === 'http:') url.protocol = 'https:';
    if (url.origin === location.origin && url.pathname === '/api/media' &&
        /\.(jpe?g|png|webp|avif)$/i.test(url.searchParams.get('key'))) {
      url.searchParams.set('w', width <= 320 ? 320 : width <= 640 ? 640 : 1080);
      return url.href;
    }
    const bundled = url.origin === location.origin && url.pathname.startsWith('/assets/montage/');
    const uploaded = url.hostname === BLOB_HOST && /^\/(milestones|avatars)\//.test(url.pathname);
    if ((!bundled && !uploaded) || !/\.(jpe?g|png|webp|avif)$/i.test(url.pathname)) return url.href;
    const source = bundled ? url.pathname : url.href;
    return `/_vercel/image?${new URLSearchParams({ url: source, w: String(width <= 640 ? 640 : 1080), q: '70' })}`;
  } catch { return ''; }
}

// Native lazy loading may start several screens ahead on mobile.
const pending = new WeakMap();
let observer;
function nearViewport(image, load) {
  if (image.loading !== 'lazy' || !window.IntersectionObserver) return load();
  observer ??= new IntersectionObserver(entries => {
    for (const { target, isIntersecting } of entries) {
      if (!isIntersecting) continue;
      observer.unobserve(target);
      pending.get(target)?.();
      pending.delete(target);
    }
  }, { rootMargin: '400px 0px' });
  pending.set(image, load);
  observer.observe(image);
}

export function setOptimizedImageSource(image, original, width, onError) {
  const optimized = optimizedImageURL(original, width);
  image.onerror = () => {
    if (optimized && image.getAttribute('src') === optimized && optimized !== new URL(original, location.href).href) {
      image.src = original;
    } else { image.onerror = null; onError?.(); }
  };
  image.decoding = 'async';
  nearViewport(image, () => { image.src = optimized; });
}
