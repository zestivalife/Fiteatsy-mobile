import { ImageResponse } from "next/og";

export const alt = "Art Affair — creative art and craft workshops in Pune";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", background: "#171914", color: "#f5f5f0", padding: "70px 80px", fontFamily: "Arial, sans-serif" }}>
      <div style={{ display: "flex", color: "#39C9C3", fontSize: 28, fontWeight: 700 }}>ART AFFAIR · PUNE</div>
      <div style={{ display: "flex", flexDirection: "column" }}><div style={{ display: "flex", fontSize: 92, lineHeight: 0.95, letterSpacing: -5, fontWeight: 700 }}>Meet. Create.<br/>Connect.</div><div style={{ display: "flex", marginTop: 34, fontSize: 30, color: "#c8ceca" }}>Beginner-friendly art & craft workshops in Pune</div></div>
      <div style={{ display: "flex", alignItems: "center", gap: 18, fontSize: 23 }}><span style={{ display: "flex", width: 24, height: 24, borderRadius: 99, background: "#39C9C3" }} />artaffair.online</div>
    </div>,
    size,
  );
}
