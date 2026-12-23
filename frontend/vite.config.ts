import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// 开发期前端直接调用 http://127.0.0.1:8000（跨源，后端已配置 CORS）。
// 容器化部署时把 VITE_API_BASE 设为 /api，经 nginx 反代，与后端同源。
export default defineConfig({
  plugins: [react()],
  server: {
    host: "127.0.0.1",
    port: 5173,
    strictPort: true,
  },
});
