export function isDesktopMode(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.CALCULATJSP_DESKTOP === "1";
}

export function shouldLoadDotenv(env: NodeJS.ProcessEnv = process.env): boolean {
  return !isDesktopMode(env);
}

export function shouldRegisterCloudIntegrations(env: NodeJS.ProcessEnv = process.env): boolean {
  return !isDesktopMode(env);
}
