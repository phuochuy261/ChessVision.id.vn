/** Login names: 3–20 characters, letters a–z, digits, "." and "_", stored lowercase. */
export const USERNAME_RULE = "Tên đăng nhập gồm 3–20 ký tự: chữ không dấu, số, dấu chấm hoặc gạch dưới";

export function normalizeUsername(raw: unknown): string {
  return String(raw ?? "").trim().toLowerCase();
}

export function usernameProblem(username: string): string | null {
  if (!/^[a-z0-9._]{3,20}$/.test(username)) return USERNAME_RULE;
  if (/^[._]|[._]$/.test(username) || /[._]{2}/.test(username)) return "Tên đăng nhập không được bắt đầu/kết thúc bằng dấu chấm hoặc gạch dưới, hay có hai dấu liền nhau";
  return null;
}
