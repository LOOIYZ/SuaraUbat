import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { AppNav } from "../components/app-nav";
import { InstallAppButton } from "../components/install-app-button";
import { AppFooter, LanguageSwitcher } from "../components/language-switcher";
import { OnboardingTutorial, TutorialButton } from "../components/onboarding-tutorial";
import { ReminderCenter } from "../components/reminder-center";
import { ThemeToggle, themeScript } from "../components/theme-toggle";
import { UiLanguageProvider } from "../lib/ui-i18n";
import "./globals.css";

export const metadata: Metadata = {
  title: "SuaraUbat",
  description: "Read, schedule and get reminded about the medicines on your medicine bag.",
  appleWebApp: {
    capable: true,
    title: "SuaraUbat",
    statusBarStyle: "default",
  },
  icons: {
    icon: "/icon-192.png",
    apple: "/icon-192.png",
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f7f5f0" },
    { media: "(prefers-color-scheme: dark)", color: "#12141a" },
  ],
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en-MY" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Atkinson+Hyperlegible:wght@400;700&family=Fraunces:ital,opsz,SOFT,wght@0,9..144,50,400..600;1,9..144,50,400&display=swap"
        />
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>
        <UiLanguageProvider>
          <div className="app-shell">
            <header className="app-header">
              <span className="wordmark">Suara<em>Ubat</em></span>
              <div className="header-actions">
                <InstallAppButton />
                <LanguageSwitcher />
                <TutorialButton />
                <ThemeToggle />
              </div>
            </header>
            <div className="app-content">{children}</div>
            <AppFooter />
            <AppNav />
          </div>
          <ReminderCenter />
          <OnboardingTutorial />
        </UiLanguageProvider>
      </body>
    </html>
  );
}
