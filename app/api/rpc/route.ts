import { NextRequest, NextResponse } from "next/server";
import { executeFirebaseRpc } from "@/lib/firebaseRpcEngine";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      fn?: string;
      args?: Record<string, unknown>;
    };
    const fn = typeof body?.fn === "string" ? body.fn.trim() : "";
    if (!fn) {
      return NextResponse.json(
        { data: null, error: { message: "Missing RPC function name" } },
        { status: 400 }
      );
    }
    const result = await executeFirebaseRpc(fn, body.args ?? {});
    return NextResponse.json(result, {
      status: result.error ? 400 : 200,
    });
  } catch (err) {
    return NextResponse.json(
      {
        data: null,
        error: { message: err instanceof Error ? err.message : "RPC execution error" },
      },
      { status: 500 }
    );
  }
}
