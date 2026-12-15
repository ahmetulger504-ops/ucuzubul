import { LanguageProvider } from "@/lib/i18n";
import { useUiLanguage } from "@/lib/i18n-context";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  HeadContent,
  Scripts,
} from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";

import appCss from "../styles.css?url";
import { reportLovableError } from "../lib/lovable-error-reporting";

function NotFoundComponent() {
  const { pick } = useUiLanguage();
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">
          {pick("Sayfa bulunamadı", "Page not found")}
        </h2>
        <p className="mt-2 text-sm text-muted-foreground">
          {pick(
            "Aradığın sayfa yok veya taşınmış.",
            "The page you're looking for doesn't exist or has been moved.",
          )}
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            {pick("Ana sayfa", "Go home")}
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: { error: unknown; reset: () => void }) {
  const { pick } = useUiLanguage();
  console.error(error);
  const router = useRouter();
  useEffect(() => {
    reportLovableError(error, { boundary: "tanstack_root_error_component" });
  }, [error]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          {pick("Sayfa yüklenemedi", "This page didn't load")}
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {pick(
            "Bir hata oluştu. Tekrar deneyebilir veya ana sayfaya dönebilirsin.",
            "Something went wrong. Try again or go back home.",
          )}
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            {pick("Tekrar dene", "Try again")}
          </button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            {pick("Ana sayfa", "Go home")}
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "UcuzBul — Sahibinden, Dolap, Letgo, Gardrops tek aramada" },
      {
        name: "description",
        content:
          "Sahibinden, Dolap, Letgo ve Gardrops'ta aynı anda arama yap. En ucuz 2. el ilanları filtrele, kusurlu ilanları otomatik ele.",
      },
      { name: "author", content: "UcuzBul" },
      {
        property: "og:title",
        content: "UcuzBul — Sahibinden, Dolap, Letgo, Gardrops tek aramada",
      },
      {
        property: "og:description",
        content:
          "Sahibinden, Dolap, Letgo ve Gardrops'ta aynı anda arama yap. En ucuz 2. el ilanları filtrele, kusurlu ilanları otomatik ele.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      {
        name: "twitter:title",
        content: "UcuzBul — Sahibinden, Dolap, Letgo, Gardrops tek aramada",
      },
      {
        name: "twitter:description",
        content:
          "Sahibinden, Dolap, Letgo ve Gardrops'ta aynı anda arama yap. En ucuz 2. el ilanları filtrele, kusurlu ilanları otomatik ele.",
      },
      {
        property: "og:image",
        content:
          "https://pub-bb2e103a32db4e198524a2e9ed8f35b4.r2.dev/8eb507bb-5a4a-4971-af9a-96b2e5044387/id-preview-a3f80999--b7cef752-855b-4e0f-b930-9aa3692bd6c2.lovable.app-1783877539639.png",
      },
      {
        name: "twitter:image",
        content:
          "https://pub-bb2e103a32db4e198524a2e9ed8f35b4.r2.dev/8eb507bb-5a4a-4971-af9a-96b2e5044387/id-preview-a3f80999--b7cef752-855b-4e0f-b930-9aa3692bd6c2.lovable.app-1783877539639.png",
      },
    ],
    links: [
      {
        rel: "stylesheet",
        href: appCss,
      },
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      {
        rel: "preconnect",
        href: "https://fonts.gstatic.com",
        crossOrigin: "anonymous",
      },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Manrope:wght@400;500;600;700;800&display=swap",
      },
      { rel: "icon", href: "/favicon.ico", type: "image/x-icon" },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="tr" suppressHydrationWarning>
      <head>
        <HeadContent />
      </head>
      <body>
        <LanguageProvider>{children}</LanguageProvider>
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();

  return (
    <QueryClientProvider client={queryClient}>
      {/* Required: nested routes render here. Removing <Outlet /> breaks all child routes. */}
      <Outlet />
    </QueryClientProvider>
  );
}
