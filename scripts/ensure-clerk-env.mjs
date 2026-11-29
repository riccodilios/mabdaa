import fs from "fs";

const path = ".env.local";
let t = fs.readFileSync(path, "utf8");

const adds = {
  NEXT_PUBLIC_CLERK_SIGN_IN_URL: "/sign-in",
  NEXT_PUBLIC_CLERK_SIGN_UP_URL: "/sign-up",
  NEXT_PUBLIC_CLERK_AFTER_SIGN_IN_URL: "/app",
  NEXT_PUBLIC_CLERK_AFTER_SIGN_UP_URL: "/app",
  NEXT_PUBLIC_CLERK_SIGN_IN_FALLBACK_REDIRECT_URL: "/app",
  NEXT_PUBLIC_CLERK_SIGN_UP_FALLBACK_REDIRECT_URL: "/app",
};

for (const [k, v] of Object.entries(adds)) {
  const re = new RegExp(`^${k}=.*$`, "m");
  if (re.test(t)) {
    t = t.replace(re, `${k}=${v}`);
  } else if (/^CLERK_SECRET_KEY=.*$/m.test(t)) {
    t = t.replace(/^(CLERK_SECRET_KEY=.*)$/m, `$1\n${k}=${v}`);
  } else {
    t += `\n${k}=${v}\n`;
  }
}

t = t.replace(
  /^MABDAA_DEV_API_KEY=.*$/m,
  "MABDAA_DEV_API_KEY=mabdaa_dev_local_only",
);

fs.writeFileSync(path, t);
console.log("Clerk redirect URLs ensured in .env.local");
