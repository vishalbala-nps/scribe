import type { NextConfig } from "next"

// The Content Security Policy is set in proxy.ts, because the dashboard needs a
// new one for each request.
const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
]

const nextConfig: NextConfig = {
    allowedDevOrigins: ['192.168.1.18'],
    // Keeps `next dev` from adding upgrade instructions for AI tools to AGENTS.md.
    experimental: { agentUpgrade: false },
    async headers() {
        return [{ source: "/:path*", headers: securityHeaders }]
    },
}

export default nextConfig
