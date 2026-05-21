/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // xlsx is CommonJS; keep it server-only and don't bundle into the client.
  serverExternalPackages: ["xlsx"],
};

export default nextConfig;
