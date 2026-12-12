module.exports = {
  reactStrictMode: true,
  // The session cookie belongs to localhost, so sign-in fails when the app is opened at 127.0.0.1.
  async redirects() {
    if (process.env.NODE_ENV !== "development") return [];
    return [{
      source: "/:path*",
      has: [{ type: "host", value: "127.0.0.1" }],
      destination: "http://localhost:3000/:path*",
      permanent: false,
    }];
  },
};
