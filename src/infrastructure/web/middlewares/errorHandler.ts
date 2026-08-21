import { Request, Response, NextFunction } from "express";
import { AppError } from "../../../domain/errors/AppError";

/**
 * Middleware xử lý lỗi tập trung cho toàn bộ ứng dụng Express.
 */
export const errorHandler = (
  err: Error,
  req: Request,
  res: Response,
  next: NextFunction
): void => {
  // Mặc định lỗi là 500 (Internal Server Error)
  let statusCode = 500;
  let message = "Có lỗi xảy ra trên hệ thống. Vui lòng thử lại sau!";
  let errors: any = null;

  // Nếu là lỗi AppError (lỗi nghiệp vụ đã kiểm soát được)
  if (err instanceof AppError) {
    statusCode = err.statusCode;
    message = err.message;
  } 
  // Nếu là lỗi validation từ các thư viện ngoài (như Zod)
  else if (err.name === "ZodError" || (err as any).issues) {
    statusCode = 400;
    message = "Dữ liệu đầu vào không hợp lệ";
    errors = (err as any).issues || err.message;
  }

  // Log lỗi nếu là lỗi hệ thống nghiêm trọng (500)
  if (statusCode === 500) {
    console.error(">>> SYSTEM ERROR:", err);
  }

  const isDevelopment = process.env.NODE_ENV !== "production";

  res.status(statusCode).json({
    status: "error",
    message,
    ...(errors && { errors }),
    ...(isDevelopment && { stack: err.stack }),
  });
};
