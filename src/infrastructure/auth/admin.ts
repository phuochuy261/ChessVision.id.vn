/**
 * Site administrators, by account email (ADMIN_EMAILS, comma separated).
 * Admins can delete any tournament, watch every live game and moderate puzzles.
 */
const ADMIN_EMAILS = (process.env.ADMIN_EMAILS || "nguyenbaphuochuy@gmail.com")
  .split(",")
  .map((email) => email.trim().toLowerCase())
  .filter(Boolean);

export function isAdminEmail(email: string | null | undefined): boolean {
  return Boolean(email) && ADMIN_EMAILS.includes(String(email).trim().toLowerCase());
}
