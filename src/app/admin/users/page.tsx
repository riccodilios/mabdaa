import { desc } from "drizzle-orm";
import { requireAdmin } from "@/lib/auth/session";
import { tryGetDb } from "@/lib/db";
import { users } from "@/lib/db/schema";

export const dynamic = "force-dynamic";

export default async function AdminUsersPage() {
  await requireAdmin();
  const db = tryGetDb();
  const rows = db
    ? await db.select().from(users).orderBy(desc(users.createdAt)).limit(100)
    : [];

  return (
    <div>
      <h1 className="text-2xl font-semibold" style={{ fontFamily: "var(--font-display)" }}>
        Users
      </h1>
      <table className="mt-6 w-full text-left text-sm">
        <thead className="text-xs text-[var(--mabdaa-text-muted)]">
          <tr>
            <th className="py-2">Email</th>
            <th className="py-2">Role</th>
            <th className="py-2">Plan</th>
            <th className="py-2">Status</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((u) => (
            <tr key={u.id} className="border-t border-[var(--mabdaa-border-subtle)]">
              <td className="py-2">{u.email}</td>
              <td className="py-2">{u.role}</td>
              <td className="py-2">{u.plan}</td>
              <td className="py-2">{u.status}</td>
            </tr>
          ))}
          {rows.length === 0 ? (
            <tr>
              <td colSpan={4} className="py-6 text-[var(--mabdaa-text-muted)]">
                No users (or database not configured).
              </td>
            </tr>
          ) : null}
        </tbody>
      </table>
    </div>
  );
}
