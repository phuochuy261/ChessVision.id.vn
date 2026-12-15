import http from "http";
import app, { getAllowedOrigins } from "./infrastructure/web/app";
import { attachOnlineChess } from "./infrastructure/realtime/onlineChess";

const PORT = process.env.PORT || 5000;

const server = http.createServer(app);
attachOnlineChess(server, getAllowedOrigins());

server.listen(PORT, () => {
  console.log(`==================================================`);
  console.log(`🚀 Server đang chạy tại: http://localhost:${PORT}`);
  console.log(`🏥 Health check: http://localhost:${PORT}/health`);
  console.log(`==================================================`);
});

// Xử lý các lỗi bất thường (Unhandled Rejections, Uncaught Exceptions)
process.on("unhandledRejection", (err: Error) => {
  console.error(">>> UNHANDLED REJECTION! Đang tắt server...");
  console.error(err.name, err.message);
  server.close(() => {
    process.exit(1);
  });
});

process.on("uncaughtException", (err: Error) => {
  console.error(">>> UNCAUGHT EXCEPTION! Đang tắt server...");
  console.error(err.name, err.message);
  server.close(() => {
    process.exit(1);
  });
});
