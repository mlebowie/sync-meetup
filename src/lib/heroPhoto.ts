/**
 * Sunset over the Douro from a Porto miradouro, people in silhouette: the landing page hero and the
 * background of the members' home feed.
 * Pavol Svantner on Unsplash (Unsplash License, free for commercial use):
 * https://unsplash.com/photos/IdlhTcYldV8
 */
export const HERO_PHOTO = 'https://images.unsplash.com/photo-1619165165475-af0902f4124d?auto=format&fit=crop&q=70';
export const heroPhotoSrcSet = [800, 1280, 1920, 2560].map(w => `${HERO_PHOTO}&w=${w} ${w}w`).join(', ');
