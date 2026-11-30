import {recentAnnouncements} from "@/lib/announcements";
import {HomeAnnouncements} from "./home-announcements";
export async function HomeAnnouncementsSection(){return <HomeAnnouncements items={await recentAnnouncements()}/>;}
