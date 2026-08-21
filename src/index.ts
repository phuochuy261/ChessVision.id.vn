import app from "./infrastructure/web/app";

const PORT = process.env.PORT || 5000;

const server = app.listen(PORT, () => {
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
