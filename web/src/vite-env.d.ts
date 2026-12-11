/// <reference types="vite/client" />
interface ImportMetaEnv {
  /** Telegram bot username (without @), once the bot exists. */
  readonly VITE_TELEGRAM_BOT?: string
  readonly VITE_SUPABASE_URL?: string
  readonly VITE_SUPABASE_ANON_KEY?: string
}
