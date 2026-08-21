/**
 * Lớp lỗi tùy chỉnh dùng chung cho toàn hệ thống.
 * Có thể ném ra từ bất kỳ tầng nào (Domain, Use Case, Infra) mà không phụ thuộc vào Express.
 */
export class AppError extends Error {
  public readonly statusCode: number;
  public readonly isOperational: boolean;

  constructor(message: string, statusCode: number = 500, isOperational: boolean = true) {
    super(message);
    this.statusCode = statusCode;
    this.isOperational = isOperational;

    // Phục hồi lại prototype chain cho đúng cơ chế kế thừa của ES5/ES6 trong TS
    Object.setPrototypeOf(this, new.target.prototype);

    // Lưu vết stack trace
    Error.captureStackTrace(this, this.constructor);
  }
}

/**
 * Các lớp lỗi cụ thể để code rõ ràng và tường minh hơn.
 */

// Lỗi BadRequest (400)
export class BadRequestError extends AppError {
  constructor(message: string = "Dữ liệu không hợp lệ") {
    super(message, 400);
  }
}

// Lỗi Unauthorized (401)
export class UnauthorizedError extends AppError {
  constructor(message: string = "Yêu cầu xác thực tài khoản") {
    super(message, 401);
  }
}

// Lỗi Forbidden (403)
export class ForbiddenError extends AppError {
  constructor(message: string = "Không có quyền thực hiện hành động này") {
    super(message, 403);
  }
}

// Lỗi NotFound (404)
export class NotFoundError extends AppError {
  constructor(message: string = "Không tìm thấy tài nguyên yêu cầu") {
    super(message, 404);
  }
}

// Lỗi InternalServerError (500)
export class InternalServerError extends AppError {
  constructor(message: string = "Lỗi hệ thống nội bộ") {
    super(message, 500, false);
  }
}
