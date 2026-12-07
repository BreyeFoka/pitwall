import { varlockNextConfigPlugin } from "@varlock/nextjs-integration/plugin";

// The Docker image resolves the env at boot through varlock/auto-load
const withVarlock = varlockNextConfigPlugin({ freezeIntoBundle: false });

import type { NextConfig } from "next";

const nextConfig: NextConfig = {
	reactCompiler: true,
	output: "standalone",
	images: {
		remotePatterns: [{ protocol: "https", hostname: "media.formula1.com" }],
	},
};

export default withVarlock(nextConfig);
