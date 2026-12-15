// Sends shared event links (/?event=<id>) to the preview function, which adds the event's title, photo and data to the page.
export const config = { matcher: '/' };

export default function middleware(request: Request) {
  const url = new URL(request.url);
  const id = url.searchParams.get('event');
  if (!id) return; // the normal homepage
  const target = new URL('/api/event-preview', url.origin);
  target.searchParams.set('id', id);
  return new Response(null, { headers: { 'x-middleware-rewrite': target.toString() } });
}
