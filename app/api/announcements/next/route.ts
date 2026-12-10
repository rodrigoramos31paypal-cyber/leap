import { NextResponse } from "next/server";
import { nextAnnouncement } from "@/lib/announcements";
export const dynamic = "force-dynamic";
export async function GET() {
  return NextResponse.json(await nextAnnouncement(), {headers:{"Cache-Control":"private, no-store"}});
}
