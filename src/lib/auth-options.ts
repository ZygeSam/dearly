// Keep local installations without Google usable. Rebuild after changing this flag.
export const showEmailAuth = (googleEnabled?: boolean) =>
  !googleEnabled || process.env.NEXT_PUBLIC_SHOW_EMAIL_AUTH === "true";
