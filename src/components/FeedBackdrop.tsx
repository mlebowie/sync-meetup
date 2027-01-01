import { HERO_PHOTO, heroPhotoSrcSet } from '@/lib/heroPhoto';

/** The landing page's sunset, still and behind the whole home feed, under the same deep wine tint. */
const FeedBackdrop = () => (
  <div aria-hidden className="pointer-events-none fixed inset-x-0 top-0 -z-10 h-[100lvh] overflow-hidden bg-[hsl(340_45%_13%)]">
    <img
      src={`${HERO_PHOTO}&w=1280`}
      srcSet={heroPhotoSrcSet}
      sizes="100vw"
      alt=""
      className="h-full w-full object-cover object-[center_70%]"
    />
    <div className="absolute inset-0 bg-[hsl(340_60%_11%/0.8)]" />
  </div>
);

export default FeedBackdrop;
