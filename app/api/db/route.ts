import { NextRequest, NextResponse } from "next/server";
import { executeServerDbOp, type DbOperationPayload } from "@/lib/firebaseDbEngine";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as DbOperationPayload;
    const result = await executeServerDbOp(body, true);
    return NextResponse.json(result, {
      status: result.error ? 400 : 200,
    });
  } catch (err) {
    return NextResponse.json(
      { data: null, error: { message: err instanceof Error ? err.message : "DB API error" } },
      { status: 500 }
    );
  }
}
