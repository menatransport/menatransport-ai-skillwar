"use client"; // Error boundaries must be Client Components

import { useEffect } from "react";
import { TriangleAlert } from "lucide-react";

/**
 * Route error boundary. Shows a polite Thai message and a retry button.
 * The error itself is only logged for developers and never rendered
 * (no message, digest or stack on screen).
 */
export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main className="grid min-h-[60vh] flex-1 place-items-center bg-ground p-6">
      <div className="w-full max-w-md rounded-[18px] border border-line bg-card p-8 text-center">
        <div role="alert">
          <span className="mx-auto grid size-11 place-items-center rounded-full bg-clarify-bg">
            <TriangleAlert size={20} aria-hidden="true" className="text-clarify-fg" />
          </span>
          <h1 className="mt-4 text-xl font-semibold text-ink">ขออภัย หน้าจอเกิดข้อผิดพลาดชั่วคราว</h1>
          <p className="mt-2 text-ink-2">
            ข้อมูลที่กรอกไว้อาจต้องกรอกใหม่ กรุณากดปุ่มด้านล่างเพื่อโหลดหน้าจออีกครั้ง
          </p>
        </div>
        <button
          type="button"
          onClick={() => retry()}
          className="mt-6 h-11 rounded-[10px] bg-ink px-5 font-semibold text-white transition-colors duration-150 hover:bg-ink-2"
        >
          ลองอีกครั้ง
        </button>
      </div>
    </main>
  );
}
