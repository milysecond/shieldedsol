import type { Metadata, Viewport } from 'next';
import Script from 'next/script';
import { SITE_URL, SITE_NAME, GA_ID } from '@/lib/constants';
import './globals.css';

/** Bump with OG design changes so X/TG/FB refetch the image */
const OG_IMAGE = `${SITE_URL}/api/og?v=20261112a`;

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: `${SITE_NAME} — Solana Privacy Protocol TVL Tracker`,
    template: `%s | ${SITE_NAME}`,
  },
  description:
    'Track Solana privacy protocol TVL in real-time. Monitor Privacy Cash, Umbra, Cloak, Helius Rings, and other privacy pools with live balances, historical charts, and TVL alerts.',
  openGraph: {
    title: `${SITE_NAME} - Real-Time Solana Privacy Pool Tracker`,
    description:
      'Track Solana privacy protocol TVL in real-time. Monitor Privacy Cash, Umbra, Cloak, Helius Rings, and other privacy pools with live balances, historical charts, and TVL alerts.',
    url: SITE_URL,
    siteName: SITE_NAME,
    type: 'website',
    images: [
      {
        url: OG_IMAGE,
        width: 1200,
        height: 630,
        alt: 'Shielded Sol — live Solana privacy pool TVL with SOL and USD totals',
        type: 'image/png',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    site: '@shieldedsol',
    creator: '@shieldedsol',
    title: `${SITE_NAME} - Real-Time Solana Privacy Pool Tracker`,
    description:
      'Track Solana privacy protocol TVL in real-time. Monitor Privacy Cash, Umbra, Cloak, Helius Rings, and other privacy pools with live balances, historical charts, and TVL alerts.',
    images: [
      {
        url: OG_IMAGE,
        width: 1200,
        height: 630,
        alt: 'Shielded Sol — live Solana privacy pool TVL',
      },
    ],
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-image-preview': 'large',
      'max-snippet': -1,
      'max-video-preview': -1,
    },
  },
  icons: {
    icon: [
      { url: '/favicon.svg', type: 'image/svg+xml' },
      { url: '/logo.png', sizes: '192x192', type: 'image/png' },
    ],
    apple: '/logo.png',
  },
  manifest: '/manifest.json',
  other: {
    'mobile-web-app-capable': 'yes',
    'apple-mobile-web-app-capable': 'yes',
    'apple-mobile-web-app-status-bar-style': 'black-translucent',
    'apple-mobile-web-app-title': 'ShieldedSol',
    'theme-color': '#9945FF',
    'telegram:channel': '@shieldedsol',
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link
          rel="preconnect"
          href="https://fonts.gstatic.com"
          crossOrigin="anonymous"
        />
        <link
          rel="alternate"
          type="text/plain"
          title="llms.txt"
          href="/llms.txt"
        />
        <link
          href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500;600&display=swap"
          rel="stylesheet"
        />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify([
              {
                '@context': 'https://schema.org',
                '@type': 'WebSite',
                '@id': `${SITE_URL}/#website`,
                name: SITE_NAME,
                alternateName: ['ShieldedSol', 'shieldedsol.com'],
                url: SITE_URL,
                description:
                  'Live TVL tracker for Solana privacy protocols: Privacy Cash, Helius Rings, Umbra, Cloak, Arcium and more.',
                inLanguage: 'en',
                publisher: { '@id': `${SITE_URL}/#organization` },
              },
              {
                '@context': 'https://schema.org',
                '@type': 'Organization',
                '@id': `${SITE_URL}/#organization`,
                name: SITE_NAME,
                alternateName: 'ShieldedSol',
                url: SITE_URL,
                logo: {
                  '@type': 'ImageObject',
                  url: `${SITE_URL}/logo.png`,
                  width: 192,
                  height: 192,
                },
                description:
                  'Independent tracker of total value locked in Solana privacy protocols, measured from on-chain balances.',
                sameAs: [
                  'https://x.com/shieldedsol',
                  'https://github.com/milysecond/shieldedsol',
                ],
              },
              {
                '@context': 'https://schema.org',
                '@type': 'WebApplication',
                name: SITE_NAME,
                url: SITE_URL,
                description:
                  'Real-time Solana privacy pool TVL tracker with live on-chain balances, historical charts, TVL alerts and a free public API.',
                applicationCategory: 'FinanceApplication',
                operatingSystem: 'Web',
                isAccessibleForFree: true,
                offers: {
                  '@type': 'Offer',
                  price: '0',
                  priceCurrency: 'USD',
                },
                publisher: { '@id': `${SITE_URL}/#organization` },
              },
            ]),
          }}
        />
        <Script
          src={`https://www.googletagmanager.com/gtag/js?id=${GA_ID}`}
          strategy="afterInteractive"
        />
        <Script id="google-analytics" strategy="afterInteractive">
          {`
            window.dataLayer = window.dataLayer || [];
            function gtag(){dataLayer.push(arguments);}
            gtag('js', new Date());
            gtag('config', '${GA_ID}');
          `}
        </Script>
      </head>
      <body>{children}</body>
    </html>
  );
}
