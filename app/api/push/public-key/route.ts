import { NextResponse } from "next/server";
export function GET() {
  return NextResponse.json({key:process.env.VAPID_PUBLIC_KEY?.trim() || process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim() || null}, {headers:{"Cache-Control":"no-store"}});
}
