export default function NotFound() {
  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", minHeight: "100vh", fontFamily: "sans-serif" }}>
      <div style={{ textAlign: "center" }}>
        <h1 style={{ fontSize: "3rem", fontWeight: "bold", color: "#1f2937" }}>404</h1>
        <p style={{ color: "#6b7280", marginBottom: "1rem" }}>ページが見つかりません</p>
        <a href="/" style={{ color: "#3b82f6", textDecoration: "underline" }}>トップに戻る</a>
      </div>
    </div>
  );
}
