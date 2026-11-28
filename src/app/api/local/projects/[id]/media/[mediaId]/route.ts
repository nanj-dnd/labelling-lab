import { createReadStream } from "node:fs";
import { Readable } from "node:stream";
import { NextResponse } from "next/server";
import {
  deleteLocalMedia,
  getLocalMediaInfo,
  LocalStoreError,
  parseByteRange,
} from "@/app/labelling/lib/localStore";

export const runtime = "nodejs";

function errorResponse(caught: unknown) {
  if (caught instanceof LocalStoreError) {
    return NextResponse.json({ error: caught.message }, { status: caught.statusCode });
  }
  return NextResponse.json(
    { error: caught instanceof Error ? caught.message : "Media request failed." },
    { status: 500 },
  );
}

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string; mediaId: string }> },
) {
  try {
    const { id, mediaId } = await context.params;
    const { filePath, meta, sizeBytes } = await getLocalMediaInfo(id, mediaId);
    const range = parseByteRange(request.headers.get("range"), sizeBytes);

    if (range) {
      const length = range.end - range.start + 1;
      const nodeStream = createReadStream(filePath, {
        start: range.start,
        end: range.end,
      });
      const webStream = Readable.toWeb(nodeStream) as ReadableStream;
      return new Response(webStream, {
        status: 206,
        headers: {
          "Content-Type": meta.mimeType,
          "Content-Range": `bytes ${range.start}-${range.end}/${sizeBytes}`,
          "Accept-Ranges": "bytes",
          "Content-Length": String(length),
          "Cache-Control": "private, max-age=3600",
        },
      });
    }

    const nodeStream = createReadStream(filePath);
    const webStream = Readable.toWeb(nodeStream) as ReadableStream;
    return new Response(webStream, {
      status: 200,
      headers: {
        "Content-Type": meta.mimeType,
        "Accept-Ranges": "bytes",
        "Content-Length": String(sizeBytes),
        "Cache-Control": "private, max-age=3600",
      },
    });
  } catch (caught) {
    return errorResponse(caught);
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string; mediaId: string }> },
) {
  try {
    const { id, mediaId } = await context.params;
    await deleteLocalMedia(id, mediaId);
    return NextResponse.json({ ok: true });
  } catch (caught) {
    return errorResponse(caught);
  }
}
