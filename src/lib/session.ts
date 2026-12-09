import { cookies } from "next/headers";
import { getDb } from "./db";
import { isSessionValid } from "./auth";

export const SESSION_COOKIE = "mailtrial_session";

export function currentUser() {
  const c = cookies();
  const token = c.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  return isSessionValid(getDb(), token);
}