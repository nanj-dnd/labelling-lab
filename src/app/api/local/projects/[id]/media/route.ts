import { NextResponse } from "next/server";
import { LocalStoreError, saveLocalMedia } from "@/app/labelling/lib/localStore";

export const runtime = "nodejs";

function errorResponse(caught: unknown) {
  if (caught instanceof LocalStoreError) {
    return NextResponse.json({ error: caught.message }, { status: caught.statusCode });
  }
  return NextResponse.json(
    { error: caught instanceof Error ? caught.message : "Media upload failed." },
    { status: 500 },
  );
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const contentType = request.headers.get("content-type") ?? "";

    if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData();
      const file = formData.get("file");
      if (!(file instanceof File)) {
        return NextResponse.json({ error: "Missing 'file' field in multipart upload." }, { status: 400 });
      }
      const bytes = new Uint8Array(await file.arrayBuffer());
      const meta = await saveLocalMedia(id, {
        filename: file.name || "upload",
        mimeType: file.type || "application/octet-stream",
        bytes,
      });
      return NextResponse.json(
        {
          media: meta,
          url: `/api/local/projects/${encodeURIComponent(id)}/media/${encodeURIComponent(meta.id)}`,
        },
        { status: 201 },
      );
    }

    const bytes = new Uint8Array(await request.arrayBuffer());
    const rawFilename = request.headers.get("x-file-name") || "upload";
    const filename = decodeURIComponent(rawFilename);
    const meta = await saveLocalMedia(id, {
      filename,
      mimeType: contentType || "application/octet-stream",
      bytes,
    });
    return NextResponse.json(
      {
        media: meta,
        url: `/api/local/projects/${encodeURIComponent(id)}/media/${encodeURIComponent(meta.id)}`,
      },
      { status: 201 },
    );
  } catch (caught) {
    return errorResponse(caught);
  }
}
