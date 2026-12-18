import tailwindcss from "@tailwindcss/vite";

const quickEkycProxy = {
  "/api/quickekyc": {
    target: "https://api.quickekyc.com",
    changeOrigin: true,
    rewrite: (path: string) => path.replace(/^\/api\/quickekyc/, ""),
  },
};

export default {
  plugins: [tailwindcss()],
  server: { proxy: quickEkycProxy },
  preview: { proxy: quickEkycProxy },
};
