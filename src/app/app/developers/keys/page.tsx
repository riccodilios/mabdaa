"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type KeyRow = {
  id: string;
  name: string;
  keyPrefix: string;
  masked: string;
  createdAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
};

async function fetchKeys(): Promise<KeyRow[]> {
  const res = await fetch("/api/keys");
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? "Failed to load keys");
  return data.keys ?? [];
}

export default function ApiKeysPage() {
  const [keys, setKeys] = useState<KeyRow[]>([]);
  const [name, setName] = useState("Default");
  const [secret, setSecret] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    fetchKeys()
      .then((rows) => {
        if (!cancelled) setKeys(rows);
      })
      .catch((e: unknown) => {
        if (!cancelled) setError(e instanceof Error ? e.message : "Failed");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const create = async () => {
    setError(null);
    setSecret(null);
    const res = await fetch("/api/keys", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error ?? "Create failed");
      return;
    }
    setSecret(data.key.secret);
    try {
      setKeys(await fetchKeys());
    } catch {
      /* ignore refresh errors */
    }
  };

  const revoke = async (id: string) => {
    await fetch(`/api/keys?id=${id}`, { method: "DELETE" });
    try {
      setKeys(await fetchKeys());
    } catch {
      /* ignore */
    }
  };

  return (
    <div className="mx-auto max-w-3xl p-6">
      <h1
        className="text-2xl font-semibold"
        style={{ fontFamily: "var(--font-display)" }}
      >
        API keys
      </h1>
      <p className="mt-2 text-sm text-[var(--mabdaa-text-muted)]">
        Keys authenticate against Mabdaa only. Plaintext is shown once at creation.
      </p>

      <div className="mt-6 flex gap-2">
        <Input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Key name"
        />
        <Button onClick={create}>Create key</Button>
      </div>

      {secret ? (
        <div className="mt-4 rounded-[12px] border border-[var(--mabdaa-accent)] bg-[var(--mabdaa-bg-elevated)] p-4 text-sm">
          <p className="font-medium">Copy your key now</p>
          <code className="mt-2 block break-all font-mono text-xs">{secret}</code>
          <p className="mt-2 text-xs text-[var(--mabdaa-text-muted)]">
            It will not be shown again.
          </p>
        </div>
      ) : null}

      {error ? (
        <p className="mt-4 text-sm text-[var(--mabdaa-danger)]">{error}</p>
      ) : null}

      <ul className="mt-8 space-y-3">
        {loading ? (
          <li className="text-sm text-[var(--mabdaa-text-muted)]">Loading…</li>
        ) : keys.length === 0 ? (
          <li className="text-sm text-[var(--mabdaa-text-muted)]">No keys yet.</li>
        ) : (
          keys.map((k) => (
            <li
              key={k.id}
              className="flex items-center justify-between rounded-[12px] border border-[var(--mabdaa-border)] bg-[var(--mabdaa-bg-elevated)] p-4"
            >
              <div>
                <p className="font-medium">{k.name}</p>
                <p className="font-mono text-xs text-[var(--mabdaa-text-muted)]">
                  {k.masked}
                </p>
                {k.revokedAt ? (
                  <p className="text-xs text-[var(--mabdaa-danger)]">Revoked</p>
                ) : null}
              </div>
              {!k.revokedAt ? (
                <Button variant="outline" size="sm" onClick={() => revoke(k.id)}>
                  Revoke
                </Button>
              ) : null}
            </li>
          ))
        )}
      </ul>
    </div>
  );
}
