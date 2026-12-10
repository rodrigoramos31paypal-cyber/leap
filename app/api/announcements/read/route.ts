import { NextRequest, NextResponse } from "next/server";
import { acknowledgeClientAnnouncement } from "@/lib/announcements";
import { isSameOriginRequest } from "@/lib/same-origin-request";
export const dynamic = "force-dynamic";
export async function POST(request: NextRequest) {
  if (!isSameOriginRequest(request)) return NextResponse.json({error:"forbidden"},{status:403});
  const body = await request.json().catch(()=>null);
  if (typeof body?.id !== "string" || !/^[0-9a-f-]{36}$/i.test(body.id)) return NextResponse.json({error:"invalid_id"},{status:400});
  const result = await acknowledgeClientAnnouncement(body.id);
  return NextResponse.json(result,{status:result.error?403:200,headers:{"Cache-Control":"private, no-store"}});
}
