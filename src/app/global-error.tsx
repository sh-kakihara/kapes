"use client";

export default function GlobalError({ reset }: { error: Error; reset: () => void }) {
  return (
    <html lang="ja">
      <body style={{ display: "flex", alignItems: "center", justifyContent: "center", minHeight: "100vh", fontFamily: "sans-serif" }}>
        <div style={{ textAlign: "center" }}>
          <p style={{ color: "#6b7280", marginBottom: "1rem" }}>予期しないエラーが発生しました</p>
          <button
            onClick={() => reset()}
            style={{ padding: "0.5rem 1.5rem", background: "#3b82f6", color: "white", border: "none", borderRadius: "0.375rem", cursor: "pointer" }}
          >
            再試行
          </button>
        </div>
      </body>
    </html>
  );
}
