import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import LeadNameLink from "@/components/LeadNameLink";

export default async function OrdersPage() {
  const supabase = await createClient();

  const { data: authData } = await supabase.auth.getUser();
  if (!authData.user) redirect("/login");

  const { data: me } = await supabase.from("users").select("role").eq("id", authData.user.id).single();
  if (!me || me.role !== "admin") redirect("/");

  const { data: rms } = await supabase.from("users").select("id, name").eq("role", "rm");
  const rmNameById: Record<string, string> = {};
  for (const r of rms || []) rmNameById[r.id] = r.name || "Unnamed";

  const { data: leads } = await supabase
    .from("leads")
    .select("id, name, phone, rm_id, order_id, awb, device_status")
    .or("order_id.not.is.null,awb.not.is.null")
    .order("created_at", { ascending: false });

  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-xl font-semibold">Orders</h1>
        <a href="/admin" className="text-sm text-blue-600 hover:underline">
          ← Back to Dashboard
        </a>
      </div>

      <p className="mb-2 text-sm text-gray-500">
        {leads?.length ?? 0} order{leads?.length === 1 ? "" : "s"} placed
      </p>

      <div className="overflow-x-auto rounded-lg border border-slate-200 shadow-sm">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-100 text-xs uppercase tracking-wide text-slate-500">
            <tr>
              <th className="p-3">Name</th>
              <th className="p-3">Number</th>
              <th className="p-3">RM</th>
              <th className="p-3">Order ID</th>
              <th className="p-3">AWB</th>
              <th className="p-3">Device Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {(leads || []).map((l, i) => (
              <tr
                key={l.id}
                className={`transition-colors hover:bg-blue-50 ${i % 2 === 1 ? "bg-slate-50/60" : "bg-white"}`}
              >
                <td className="p-3">
                  <LeadNameLink href={`/leads/${l.id}`}>{l.name}</LeadNameLink>
                </td>
                <td className="p-3">{l.phone || "No phone number"}</td>
                <td className="p-3 text-gray-600">{l.rm_id ? rmNameById[l.rm_id] || "Unknown" : "Unassigned"}</td>
                <td className="p-3">{l.order_id || "-"}</td>
                <td className="p-3">{l.awb || "-"}</td>
                <td className="p-3">{l.device_status || "Pending"}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {(!leads || leads.length === 0) && (
          <p className="p-4 text-gray-400">No orders placed yet.</p>
        )}
      </div>
    </div>
  );
}
