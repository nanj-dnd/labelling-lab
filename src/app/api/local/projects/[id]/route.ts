import { NextResponse } from "next/server";
import {
  deleteLocalProject,
  getLocalProject,
  LocalStoreError,
  updateLocalProject,
} from "@/app/labelling/lib/localStore";

export const runtime = "nodejs";

function errorResponse(caught: unknown) {
  if (caught instanceof LocalStoreError) {
    return NextResponse.json({ error: caught.message }, { status: caught.statusCode });
  }
  return NextResponse.json(
    { error: caught instanceof Error ? caught.message : "Local project request failed." },
    { status: 500 },
  );
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const project = await getLocalProject(id);
    return NextResponse.json({ project });
  } catch (caught) {
    return errorResponse(caught);
  }
}

export async function PUT(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const body = (await request.json()) as unknown;
    const project = await updateLocalProject(id, body);
    return NextResponse.json({ project });
  } catch (caught) {
    return errorResponse(caught);
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    await deleteLocalProject(id);
    return NextResponse.json({ ok: true });
  } catch (caught) {
    return errorResponse(caught);
  }
}
