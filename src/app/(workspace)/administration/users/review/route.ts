import { requireActiveProfile } from "@/lib/auth/server";
import { handleUserReview } from "@/features/users/transport.server";
export async function POST(request: Request) { return handleUserReview(request, requireActiveProfile); }
