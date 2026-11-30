// Gives an admin a 5-minute link to one advocate's verification document.
// Replaces the storage policy that let admins read the verification-documents
// bucket directly (dropped in 0087), so that bucket's rules now mention only
// the advocate who owns each file.
//
// Service role is used for one thing only: signing the URL for the file of
// the one request asked for, after the caller has proved they are an admin
// using their own JWT.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const LINK_SECONDS = 60 * 5;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: unknown, status: number) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const authHeader = req.headers.get("Authorization");
  if (!authHeader) return json({ error: "Unauthorized" }, 401);

  let requestId: unknown;
  try {
    ({ request_id: requestId } = await req.json());
  } catch {
    return json({ error: "Bad request" }, 400);
  }
  if (typeof requestId !== "string" || !UUID.test(requestId)) return json({ error: "Bad request" }, 400);

  // As the caller: RLS on `admins` only shows a user their own row.
  const userClient = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false },
  });
  const { data: userData, error: userError } = await userClient.auth.getUser();
  if (userError || !userData.user) return json({ error: "Unauthorized" }, 401);
  const { data: adminRow } = await userClient.from("admins").select("user_id").eq("user_id", userData.user.id).maybeSingle();
  if (!adminRow) return json({ error: "Only admins can view verification documents" }, 403);

  const service = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false },
  });
  const { data: request } = await service
    .from("verification_requests")
    .select("document_storage_path")
    .eq("id", requestId)
    .maybeSingle();
  if (!request) return json({ error: "Verification request not found" }, 404);

  const { data: signed, error: signError } = await service.storage
    .from("verification-documents")
    .createSignedUrl(request.document_storage_path, LINK_SECONDS);
  if (signError || !signed) return json({ error: "Couldn't create link" }, 500);

  return json({ url: signed.signedUrl }, 200);
});
