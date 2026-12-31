export const responsesEnabled = () =>
  process.env.PRIVATE_RESPONSES_ENABLED === "true" &&
  process.env.ACCOUNT_AUTH_ENABLED === "true";
