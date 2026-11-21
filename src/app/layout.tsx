import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "LLM 额度总览",
  description: "聚合各平台大模型额度与用量的仪表盘（适配器架构）",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#0b0c0e",
};

const themeInit = `(function(){try{var q=new URLSearchParams(location.search).get('theme');var t=q==='light'||q==='dark'?q:localStorage.getItem('theme');if(t==='light'||t==='dark')document.documentElement.dataset.theme=t;if(t==='light')document.querySelector('meta[name="theme-color"]')?.setAttribute('content','#f4f4f5');}catch{}})();`;

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="zh-CN" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInit }} />
      </head>
      <body>
        {children}
      </body>
    </html>
  );
}
