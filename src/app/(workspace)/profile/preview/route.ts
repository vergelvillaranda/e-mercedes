import { requireActiveProfile } from "@/lib/auth/server";
import { handleProfilePreview } from "@/features/profile/transport.server";
export async function POST(request: Request) { return handleProfilePreview(request, requireActiveProfile); }
