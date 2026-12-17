export const AppConfig = {
  COMMUNITY_WHATSAPP_URL: 'https://chat.whatsapp.com/De2Im4U8G6W7spo3YZfZ6B',
  GITHUB_OWNER: 'abhay-bhagat-319',
  GITHUB_REPO: 'Project_S',
  REPO_WEB_URL: 'https://github.com/abhay-bhagat-319/Project_S',
  EXTENSION_REPO_URL: 'https://github.com/abhay-bhagat-319/IISERB-shiksha-portal-attendance-extension',
  RELEASES_WEB_URL: 'https://github.com/abhay-bhagat-319/Project_S/releases/latest',
  // Set your deployed Cloudflare Worker URL (e.g. 'https://project-s-ping.<subdomain>.workers.dev')
  // and build-time HMAC secret via GitHub Actions Secrets / EXPO_PUBLIC_* env vars.
  PING_SERVER_URL: process.env.EXPO_PUBLIC_PING_SERVER_URL || '',
  PING_HMAC_SECRET: process.env.EXPO_PUBLIC_PING_HMAC_SECRET || '',
};
