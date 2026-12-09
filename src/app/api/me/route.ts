import { currentUser } from "@/lib/session";
import { json, jsonError } from "@/lib/http";

export async function GET() {
  const user = currentUser();
  if (!user) return jsonError("Unauthorized", 401);
  return json({
    user: {
      id: user.id,
      local_part: user.local_part,
      display_name: user.display_name,
      role: user.role,
      inbound_address: user.inbound_address,
    },
  });
}