/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  images: {
    // Portraits are referenced straight from the JoJo wiki CDN. They are only
    // ever rendered through <FighterPortrait/>, which uses a plain <img> so a
    // dead URL degrades into an inked silhouette instead of a broken-image icon.
    remotePatterns: [{ protocol: 'https', hostname: 'static.jojowiki.com' }],
  },
  eslint: {
    // `npm run lint` is the gate; the build should not re-run it a second time.
    ignoreDuringBuilds: true,
  },
};

export default nextConfig;
