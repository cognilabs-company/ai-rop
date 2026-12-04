import { NextRequest } from "next/server";

/**
 * Headers that belong to this hop only and must not be forwarded.
 * content-length is kept: the body is streamed through unchanged, and Django's
 * WSGI server reads exactly CONTENT_LENGTH bytes (it does not handle chunked
 * request bodies), so dropping it would hand Django an empty upload.
 * `expect: 100-continue` (curl adds it to large bodies) makes Node's fetch throw.
 */
const HOP_BY_HOP = ["host", "connection", "keep-alive", "transfer-encoding", "upgrade", "expect"];

async function proxy(request: NextRequest, { params }: { params: Promise<{ path: string[] }> }) {
  const backendUrl = process.env.AI_ROP_BACKEND_URL;
  if (!backendUrl) {
    return Response.json({ detail: "AI_ROP_BACKEND_URL is not configured." }, { status: 500 });
  }

  let origin: string;
  try {
    // Only the origin matters: any path on the configured URL (/docs/, /api/) is ignored.
    origin = new URL(backendUrl).origin;
  } catch {
    return Response.json({ detail: `AI_ROP_BACKEND_URL is not a valid URL: ${backendUrl}` }, { status: 500 });
  }

  const { path } = await params;
  // Django requires the trailing slash; without it APPEND_SLASH answers a redirect.
  const target = new URL(`/${path.join("/")}/`, origin);
  // append, not set: repeated keys (?status=a&status=b) must all survive.
  request.nextUrl.searchParams.forEach((value, key) => target.searchParams.append(key, value));

  const headers = new Headers(request.headers);
  HOP_BY_HOP.forEach((header) => headers.delete(header));

  const hasBody = !["GET", "HEAD"].includes(request.method) && request.body !== null;

  let response: Response;
  try {
    // The body is streamed, never buffered or decoded as text: a 500 MB ZIP
    // must neither sit in memory nor be corrupted by a UTF-8 round trip.
    response = await fetch(target, {
      method: request.method,
      headers,
      body: hasBody ? request.body : undefined,
      // Required by Node's fetch for a ReadableStream request body.
      ...(hasBody ? { duplex: "half" } : {}),
      redirect: "manual",
    } as RequestInit);
  } catch (error) {
    return Response.json(
      { detail: `Unable to reach the backend at ${origin}. ${error instanceof Error ? error.message : ""}`.trim() },
      { status: 502 },
    );
  }

  const responseHeaders = new Headers(response.headers);
  responseHeaders.delete("content-encoding");
  responseHeaders.delete("content-length");

  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers: responseHeaders,
  });
}

export const GET = proxy;
export const POST = proxy;
export const PUT = proxy;
export const PATCH = proxy;
export const DELETE = proxy;
