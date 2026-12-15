/** The static build generates smaller cards. Dev serves the originals from public/. */
export function priceSrcset(src: string) {
  const file = /^\/img\/price\/([a-z0-9-]+\.webp)$/.exec(src)?.[1];
  if (!import.meta.env.PROD || !file || file.startsWith('cover-')) return;
  return `/img/price/160/${file} 160w, /img/price/320/${file} 320w, ${src} 540w`;
}
