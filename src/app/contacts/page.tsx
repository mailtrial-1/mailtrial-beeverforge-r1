"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

export default function ContactsPage() {
  const [contacts, setContacts] = useState<any[]>([]);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");

  useEffect(() => {
    fetch("/api/contacts").then((r) => r.json()).then((d) => setContacts(d.contacts ?? []));
  }, []);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    await fetch("/api/contacts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, email }),
    });
    setName(""); setEmail("");
    fetch("/api/contacts").then((r) => r.json()).then((d) => setContacts(d.contacts ?? []));
  }

  async function del(id: string) {
    await fetch("/api/contacts", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id }),
    });
    setContacts((c) => c.filter((x) => x.id !== id));
  }

  return (
    <div style={{ padding: 24, maxWidth: 640 }}>
      <h1>Contacts</h1>
      <Link href="/">← Back to mail</Link>
      <form onSubmit={add} style={{ display: "flex", gap: 8, margin: "16px 0" }}>
        <input aria-label="Contact name" placeholder="Name" value={name} onChange={(e) => setName(e.target.value)} />
        <input aria-label="Contact email" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        <button className="primary" type="submit">Add</button>
      </form>
      <ul style={{ listStyle: "none", padding: 0 }}>
        {contacts.map((c) => (
          <li key={c.id} style={{ display: "flex", justifyContent: "space-between", padding: "8px 0", borderBottom: "1px solid var(--border)" }}>
            <span>{c.name} &lt;{c.email}&gt; {c.source === "recent" && "(recent)"}</span>
            <button className="danger" onClick={() => del(c.id)}>Delete</button>
          </li>
        ))}
      </ul>
    </div>
  );
}