import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "NEXORA", template: "%s · NEXORA" },
  description: "NEXORA — Retail Intelligence & Management System. See Performance. Build Excellence.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#0b1a3f",
};

// Applies the saved theme before first paint (no light/dark flash).
// The DB is the source of truth; the nx_theme cookie mirrors it and is
// rewritten on sign-in and whenever the user changes the setting.
const THEME_SCRIPT = `(function(){try{var m=document.cookie.match(/(?:^|; )nx_theme=([^;]+)/);var t=m?decodeURIComponent(m[1]):"system";if(t!=="light"&&t!=="dark")t="system";document.documentElement.setAttribute("data-theme",t);}catch(e){}})();`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="id" data-theme="system" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="min-h-full">{children}</body>
    </html>
  );
}
