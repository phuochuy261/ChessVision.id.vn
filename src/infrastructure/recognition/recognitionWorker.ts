import { spawn, ChildProcessWithoutNullStreams } from "child_process";
import path from "path";

/**
 * Keeps one Python recognition process alive (scripts/predict_fen.py --serve)
 * so the model is loaded once instead of on every request.
 *
 * - Started lazily on the first request; stopped after RECOGNITION_IDLE_MS
 *   without requests (default 15 min) to give memory back on Render Free.
 * - Requests run one at a time (Render Free has little RAM and ~0.1 CPU).
 * - If the process crashes or a request exceeds RECOGNITION_TIMEOUT_MS,
 *   it is killed and the next request starts a fresh one.
 */

export class RecognitionError extends Error {
  constructor(message: string, public readonly kind: "recognition" | "worker") {
    super(message);
    this.name = "RecognitionError";
  }
}

type Reply = Record<string, any> & { id: string | null; status: string; message?: string };

interface Pending {
  resolve: (value: Record<string, any>) => void;
  reject: (reason: Error) => void;
  timer: NodeJS.Timeout;
}

const RESOURCE_MESSAGE =
  "Tiến trình nhận diện bị dừng do máy chủ thiếu bộ nhớ hoặc tài nguyên. Vui lòng thử lại sau khi Render khởi động xong.";

function numberFromEnv(name: string, fallback: number): number {
  const value = Number(process.env[name]);
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

class RecognitionWorker {
  private child: ChildProcessWithoutNullStreams | null = null;
  private ready: Promise<void> | null = null;
  private pending = new Map<string, Pending>();
  private queue: Promise<unknown> = Promise.resolve();
  private idleTimer: NodeJS.Timeout | null = null;
  private stderrTail = "";
  private nextId = 1;

  private get timeoutMs() { return numberFromEnv("RECOGNITION_TIMEOUT_MS", 180_000); }
  private get idleMs() { return numberFromEnv("RECOGNITION_IDLE_MS", 15 * 60_000); }

  /** Recognise one image. Calls are serialised. */
  recognize(imageBase64: string, orientation: string): Promise<Record<string, any>> {
    const run = this.queue.then(() => this.runOne(imageBase64, orientation));
    this.queue = run.catch(() => undefined);
    return run;
  }

  private async runOne(imageBase64: string, orientation: string): Promise<Record<string, any>> {
    this.clearIdleTimer();
    try {
      await this.ensureStarted();
      const child = this.child;
      if (!child) throw new RecognitionError(this.workerFailureMessage(), "worker");
      const id = String(this.nextId++);
      return await new Promise<Record<string, any>>((resolve, reject) => {
        const timer = setTimeout(() => {
          this.pending.delete(id);
          reject(new RecognitionError("Nhận diện quá thời gian cho phép, vui lòng thử lại.", "worker"));
          this.stop();
        }, this.timeoutMs);
        this.pending.set(id, { resolve, reject, timer });
        child.stdin.write(JSON.stringify({ id, imageBase64, orientation }) + "\n");
      });
    } finally {
      this.scheduleIdleStop();
    }
  }

  private ensureStarted(): Promise<void> {
    if (this.child && this.ready) return this.ready;

    const pythonPath = process.env.PYTHON_PATH || "python3";
    const scriptPath = path.resolve(process.cwd(), "scripts", "predict_fen.py");
    this.stderrTail = "";
    const child = spawn(pythonPath, [scriptPath, "--serve"], {
      cwd: process.cwd(),
      env: {
        ...process.env,
        PYTHONUNBUFFERED: "1",
        PYTHONIOENCODING: "utf-8",
        OMP_NUM_THREADS: "1",
        MKL_NUM_THREADS: "1",
        OPENBLAS_NUM_THREADS: "1",
      },
    });
    this.child = child;

    this.ready = new Promise<void>((resolve, reject) => {
      let settled = false;
      const settle = (error?: Error) => {
        if (settled) return;
        settled = true;
        if (error) reject(error);
        else resolve();
      };

      let buffered = "";
      child.stdout.setEncoding("utf8");
      child.stdout.on("data", (chunk: string) => {
        buffered += chunk;
        let newline = buffered.indexOf("\n");
        while (newline >= 0) {
          const line = buffered.slice(0, newline).trim();
          buffered = buffered.slice(newline + 1);
          if (line) handleLine(line);
          newline = buffered.indexOf("\n");
        }
      });

      const handleLine = (line: string) => {
        let reply: Reply;
        try {
          reply = JSON.parse(line);
        } catch {
          return; // not a protocol line
        }
        if (reply.id === null) {
          if (reply.status === "ready") settle();
          else settle(new RecognitionError(reply.message || "Không thể nạp mô hình nhận diện", "worker"));
          return;
        }
        const job = this.pending.get(String(reply.id));
        if (!job) return;
        this.pending.delete(String(reply.id));
        clearTimeout(job.timer);
        if (reply.status === "success") job.resolve(reply);
        else job.reject(new RecognitionError(reply.message || "Lỗi nhận diện", "recognition"));
      };

      child.stderr.on("data", (data) => {
        this.stderrTail = (this.stderrTail + data.toString()).slice(-2000);
      });

      child.on("error", (err) => {
        this.handleExit(child);
        settle(new RecognitionError(`Không chạy được Python (${pythonPath}): ${err.message}`, "worker"));
      });

      child.on("exit", () => {
        this.handleExit(child);
        settle(new RecognitionError(this.workerFailureMessage(), "worker"));
      });
    });

    this.ready.catch(() => undefined);
    return this.ready;
  }

  private workerFailureMessage(): string {
    const lastLine = this.stderrTail.trim().split(/\r?\n/).filter(Boolean).pop();
    return lastLine ? `Tiến trình nhận diện bị dừng: ${lastLine}` : RESOURCE_MESSAGE;
  }

  private handleExit(child: ChildProcessWithoutNullStreams) {
    if (this.child !== child) return;
    this.child = null;
    this.ready = null;
    const error = new RecognitionError(this.workerFailureMessage(), "worker");
    for (const [id, job] of this.pending) {
      clearTimeout(job.timer);
      job.reject(error);
      this.pending.delete(id);
    }
  }

  private clearIdleTimer() {
    if (this.idleTimer) clearTimeout(this.idleTimer);
    this.idleTimer = null;
  }

  private scheduleIdleStop() {
    this.clearIdleTimer();
    this.idleTimer = setTimeout(() => this.stop(), this.idleMs);
    this.idleTimer.unref();
  }

  stop() {
    this.clearIdleTimer();
    const child = this.child;
    if (!child) return;
    child.stdin.end();
    child.kill();
    this.handleExit(child);
  }
}

export const recognitionWorker = new RecognitionWorker();

process.once("exit", () => recognitionWorker.stop());
