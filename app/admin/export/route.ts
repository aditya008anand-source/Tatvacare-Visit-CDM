import { createClient } from "@/lib/supabase/server";
import * as XLSX from "xlsx";
import { NextRequest } from "next/server";

export async function GET(request: NextRequest) {
  const supabase = await createClient();

  const { data: authData } = await supabase.auth.getUser();
  if (!authData.user) {
    return new Response("Not logged in.", { status: 401 });
  }
  const { data: me } = await supabase.from("users").select("role").eq("id", authData.user.id).single();
  if (!me || me.role !== "admin") {
    return new Response("Admin access required.", { status: 403 });
  }

  const sp = request.nextUrl.searchParams;
  const q = sp.get("q") || undefined;
  const from = sp.get("from") || undefined;
  const to = sp.get("to") || undefined;
  const rm = sp.get("rm") || undefined;
  const status = sp.get("status") || undefined;

  const { data: rms } = await supabase.from("users").select("id, name").eq("role", "rm");
  const rmNameById: Record<string, string> = {};
  for (const r of rms || []) rmNameById[r.id] = r.name || "Unnamed";

  let query = supabase
    .from("leads")
    .select("id, name, phone, client, device_status, pincode, city, state, address_line, rm_id")
    .order("created_at", { ascending: false });

  if (q) query = query.or(`name.ilike.%${q}%,phone.ilike.%${q}%`);
  if (from) query = query.gte("enrolment_date", from);
  if (to) query = query.lte("enrolment_date", to);
  if (rm === "unassigned") query = query.is("rm_id", null);
  else if (rm) query = query.eq("rm_id", rm);
  if (status === "pending") query = query.is("device_status", null);
  else if (status) query = query.eq("device_status", status);

  const { data: leads } = await query;
  const leadList = leads || [];
  const leadIds = leadList.map((l) => l.id);

  const { data: callRows } = leadIds.length
    ? await supabase
        .from("call_logs")
        .select("lead_id, created_at, comment")
        .in("lead_id", leadIds)
        .order("created_at", { ascending: true })
    : { data: [] as { lead_id: string; created_at: string; comment: string | null }[] };

  const callCounts: Record<string, number> = {};
  for (const row of callRows || []) {
    callCounts[row.lead_id] = (callCounts[row.lead_id] || 0) + 1;
  }

  function hasAddress(l: { pincode: string | null; city: string | null; state: string | null; address_line: string | null }) {
    return Boolean(l.address_line || l.city || l.state || l.pincode);
  }

  const leadsSheetData = leadList.map((l) => ({
    Name: l.name,
    Number: l.phone || "No phone number",
    Client: l.client || "-",
    RM: l.rm_id ? rmNameById[l.rm_id] || "Unknown" : "Unassigned",
    "Device Status": l.device_status || "Pending",
    Address: hasAddress(l) ? "Yes" : "No",
    "Call Attempt Count": callCounts[l.id] || 0,
  }));

  const leadById: Record<string, { name: string; phone: string | null }> = {};
  for (const l of leadList) leadById[l.id] = { name: l.name, phone: l.phone };

  const callDumpData = (callRows || []).map((c) => ({
    "Lead Name": leadById[c.lead_id]?.name || "Unknown",
    Number: leadById[c.lead_id]?.phone || "No phone number",
    "Call Date": c.created_at ? new Date(c.created_at).toLocaleString() : "-",
    Comment: c.comment || "-",
  }));

  const workbook = XLSX.utils.book_new();
  const leadsSheet = XLSX.utils.json_to_sheet(leadsSheetData);
  XLSX.utils.book_append_sheet(workbook, leadsSheet, "Leads");
  const dumpSheet = XLSX.utils.json_to_sheet(callDumpData);
  XLSX.utils.book_append_sheet(workbook, dumpSheet, "Call Log Dump");

  const buffer = XLSX.write(workbook, { type: "buffer", bookType: "xlsx" });

  return new Response(buffer, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": 'attachment; filename="leads-export.xlsx"',
    },
  });
}
