import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isSameOriginRequest } from "@/lib/same-origin-request";
export const dynamic = "force-dynamic";
export async function POST(request: NextRequest) {
  if (!isSameOriginRequest(request)) return NextResponse.json({error:"forbidden"},{status:403});
  const db = await createClient();
  const {data:{user}} = await db.auth.getUser();
  if (!user) return NextResponse.json({error:"unauthorized"},{status:401});
  const {data,error} = await db.rpc("claim_due_session_reminders" as never);
  if (error) return NextResponse.json({error:"sync_failed"},{status:500});
  return NextResponse.json({created:data??0},{headers:{"Cache-Control":"private, no-store"}});
}
