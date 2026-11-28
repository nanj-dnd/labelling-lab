import { NextResponse } from "next/server";
import {
  createLocalProject,
  listLocalProjects,
  LocalStoreError,
} from "@/app/labelling/lib/localStore";

export const runtime = "nodejs";

function errorResponse(caught: unknown) {
  if (caught instanceof LocalStoreError) {
    return NextResponse.json({ error: caught.message }, { status: caught.statusCode });
  }
  return NextResponse.json(
    { error: caught instanceof Error ? caught.message : "Local store request failed." },
    { status: 500 },
  );
}

export async function GET() {
  try {
    const projects = await listLocalProjects();
    return NextResponse.json({ projects });
  } catch (caught) {
    return errorResponse(caught);
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as unknown;
    const project = await createLocalProject(body);
    return NextResponse.json({ project }, { status: 201 });
  } catch (caught) {
    return errorResponse(caught);
  }
}
