/* ============================================================
   站点配置（可选）
   ------------------------------------------------------------
   · 部署到 GitHub Pages 后，页面会自动识别仓库地址，
     并把「下载 Windows 版」指向 Releases 最新版的
     ImageLayoutTool-win64.exe，通常不需要改这里。
   · 如果自动识别不生效（例如使用了自定义域名），
     或者想把 exe 直接放在仓库里下载，按下面说明填写即可。
   ============================================================ */
window.SITE_CONFIG = {
  // 1) 仓库信息（自动识别失败时手动填写）
  //    例：{ owner: "your-github-name", repo: "image-layout-tool" }
  repo: { owner: "", repo: "" },

  // 2) 自定义下载链接，填写后优先于 Releases 地址
  //    例："./downloads/ImageLayoutTool-win64.exe"
  downloadUrl: "",

  // 3) 上传到 Releases 的 exe 文件名（区分大小写）
  assetName: "ImageLayoutTool-win64.exe",
};
