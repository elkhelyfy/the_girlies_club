import type { APIRoute } from "astro";
import { getMedia } from "../../lib/images";

/** Serves photos uploaded through /dashboard. IDs are never reused, so cache hard. */
export const GET: APIRoute = async ({ params }) => {
  const id = Number(params.id);
  const media = Number.isInteger(id) ? await getMedia(id) : undefined;
  if (!media) return new Response("Not found", { status: 404 });

  return new Response(media.bytes as unknown as BodyInit, {
    headers: {
      "Content-Type": media.mime,
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
};
