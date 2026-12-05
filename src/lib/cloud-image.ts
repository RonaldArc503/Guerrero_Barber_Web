const IMAGE_UPLOAD = '/image/upload/';

export function cloudImage(url: string, width: 600 | 1080 | 1440) {
  if (!url.startsWith('https://res.cloudinary.com/') || !url.includes(IMAGE_UPLOAD)) return url;
  const tail = url.slice(url.indexOf(IMAGE_UPLOAD) + IMAGE_UPLOAD.length);
  if (/^[^/]*(?:f_auto|q_auto)/.test(tail)) return url;
  return url.replace(IMAGE_UPLOAD, IMAGE_UPLOAD + 'f_auto,q_auto,w_' + width + ',c_limit/');
}

export const coverSizes = '(max-width: 720px) calc(100vw - 48px), (max-width: 959px) calc(100vw - 72px), (max-width: 1400px) 51vw, 700px';

export function coverSources(url: string) {
  return ([600, 1080, 1440] as const).map(width => cloudImage(url, width) + ' ' + width + 'w').join(', ');
}
