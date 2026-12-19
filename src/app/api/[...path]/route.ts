import { handle } from "@/server/api";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ path: string[] }> };

export async function GET(req: Request, { params }: Ctx) {
  return handle(req, (await params).path);
}

export async function POST(req: Request, { params }: Ctx) {
  return handle(req, (await params).path);
}
