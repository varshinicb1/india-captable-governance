// Requests the Worker turns away itself, before Next.js runs (saves CPU time on the free plan).

// Paths that only vulnerability scanners and bots ask for. None of them are app routes.
const SCANNER_PREFIX =
  /^\/(?:wp-[^/]*|wordpress|xmlrpc\.php|phpmyadmin|pma|cgi-bin|\.git|\.svn|\.hg|\.aws|\.ssh|\.vscode|\.idea|vendor\/phpunit|actuator|server-status|owa|autodiscover|boaform|HNAP1)(?:\/|$)/i;
const SCANNER_SUFFIX = /\.(?:php\d?|asp|aspx|jsp|cgi|env|ini|sql|bak|old|swp)$|\/\.DS_Store$|\/\.env(?:\.[\w-]+)?$/i;

export function isScannerPath(pathname: string): boolean {
  return SCANNER_PREFIX.test(pathname) || SCANNER_SUFFIX.test(pathname);
}

const ALLOWED_METHODS = new Set(["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"]);

export function isAllowedMethod(method: string): boolean {
  return ALLOWED_METHODS.has(method.toUpperCase());
}
