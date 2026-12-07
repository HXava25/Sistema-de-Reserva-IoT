import tailwind from "@tailwindcss/vite";
export default {
  server: {
    host: "127.0.0.1",
    proxy: { "/api": "http://127.0.0.1:3000" },
  },
  plugins: [tailwind()],
};
