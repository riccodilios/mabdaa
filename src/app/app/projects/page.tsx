import { requireSession } from "@/lib/auth/session";
import { tryGetDb } from "@/lib/db";
import { projects } from "@/lib/db/schema";
import { desc, eq } from "drizzle-orm";

export default async function ProjectsPage() {
  const session = await requireSession();
  const db = tryGetDb();
  const rows =
    db && session?.user
      ? await db
          .select()
          .from(projects)
          .where(eq(projects.userId, session.user.id))
          .orderBy(desc(projects.updatedAt))
      : [];

  return (
    <div className="mx-auto max-w-3xl p-6">
      <h1
        className="text-2xl font-semibold"
        style={{ fontFamily: "var(--font-display)" }}
      >
        Projects
      </h1>
      <p className="mt-2 text-sm text-[var(--mabdaa-text-muted)]">
        Organize conversations into projects. Create projects via the API or
        upcoming UI controls.
      </p>
      {rows.length === 0 ? (
        <p className="mt-8 text-sm text-[var(--mabdaa-text-muted)]">
          No projects yet.
        </p>
      ) : (
        <ul className="mt-8 divide-y divide-[var(--mabdaa-border-subtle)]">
          {rows.map((p) => (
            <li key={p.id} className="py-3">
              <p className="font-medium">{p.name}</p>
              {p.description ? (
                <p className="text-sm text-[var(--mabdaa-text-muted)]">
                  {p.description}
                </p>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
