"use client";

import { useEffect, useState } from "react";
import { Auth } from "./components/Auth";
import { MailApp, MailUser } from "./components/MailApp";

export default function Home() {
  const [session, setSession] = useState<MailUser | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/me")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => setSession(data?.user ? data.user : null))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <div style={{ padding: 24 }}>Loading…</div>;

  return session ? (
    <MailApp user={session} />
  ) : (
    <Auth onAuthed={(u) => setSession(u)} />
  );
}