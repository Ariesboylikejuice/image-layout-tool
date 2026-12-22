/* ==========================================================================
   图片排版工具 — 站点交互 + 在线工具逻辑
   --------------------------------------------------------------------------
   · 站点部分：下载链接自动推导、推荐设备标签、右下角支持卡片折叠
   · 在线工具：图片排版 / PDF 合并 / PDF 拆分 / PDF 预览
     全部在浏览器本地完成（pdf-lib 读写 PDF，pdf.js 渲染预览，JSZip 打包）
   ========================================================================== */
(function () {
  'use strict';

  // ======================================================================
  // 基础工具
  // ======================================================================
  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  var MM = 72 / 25.4;             // 1mm = 72/25.4 pt
  var PAGE_W = 297 * MM;          // A4 横向 宽（pt）
  var PAGE_H = 210 * MM;          // A4 横向 高（pt）
  var MARGIN_X = 9, MARGIN_Y = 7; // 左右 / 上下页边距（mm），与桌面版一致
  var PAD_X = 2, PAD_Y = 3;       // 每格内留白（mm），与桌面版一致

  var IMG_EXT_RE = /\.(png|jpe?g|webp|bmp|gif)$/i;
  var PDF_EXT_RE = /\.pdf$/i;

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function uid() {
    return 'f' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }
  function stripExt(name) {
    var i = String(name).lastIndexOf('.');
    return i > 0 ? String(name).slice(0, i) : String(name);
  }
  function pad2(n) { return String(n).padStart(2, '0'); }
  function fmtSize(bytes) {
    if (!isFinite(bytes) || bytes < 0) return '-';
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
    if (bytes < 1024 * 1024 * 1024) return (bytes / 1024 / 1024).toFixed(2) + ' MB';
    return (bytes / 1024 / 1024 / 1024).toFixed(2) + ' GB';
  }
  function isPdfFile(f) {
    return !!f && (f.type === 'application/pdf' || PDF_EXT_RE.test(f.name || ''));
  }
  function isImageFile(f) {
    return !!f && ((/^image\/(png|jpe?g|webp|bmp|gif)$/i.test(f.type || '') && !/tiff?/i.test(f.type || '')) || IMG_EXT_RE.test(f.name || ''));
  }

  // 轻提示
  var toastTimer = null;
  function toast(msg, type) {
    var el = $('#toast');
    if (!el) return;
    el.textContent = msg;
    el.className = 'toast show' + (type ? ' ' + type : '');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.className = 'toast' + (type ? ' ' + type : ''); }, 3400);
  }

  // 触发浏览器下载（Blob → 临时 <a>）
  function downloadBlob(blob, filename) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename || 'download';
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    setTimeout(function () {
      try { a.remove(); } catch (e) {}
      URL.revokeObjectURL(url);
    }, 2000);
  }

  // 第三方库路径（相对当前页面，兼容 GitHub Pages 子路径）
  // 标准布局：vendor/pdf-lib.min.js、vendor/jszip.min.js、vendor/pdfjs/{pdf.min.js, pdf.worker.min.js, cmaps/, standard_fonts/}
  // 平铺布局：上传时如果把 vendor 里的文件直接拖到了仓库根目录，库文件和 *.bcmap 都在根目录、standard_fonts/ 也在根目录
  // 下面两个变量由 ensureLibs() 自动探测后更新，默认按标准布局
  var PDFJS_LAYOUT = 'nested';
  var PDFJS_BASE = new URL('vendor/pdfjs/', window.location.href).href;
  function pdfjsOptions(data) {
    return {
      data: data,
      cMapUrl: PDFJS_LAYOUT === 'flat' ? PDFJS_BASE : PDFJS_BASE + 'cmaps/',
      cMapPacked: true,
      standardFontDataUrl: PDFJS_BASE + 'standard_fonts/',
    };
  }

  function friendlyPdfError(err) {
    var s = String((err && (err.name + ' ' + err.message)) || err || '');
    if (/encrypt|password/i.test(s)) return 'PDF 已加密，需要密码才能处理';
    if (/Invalid PDF|No PDF header|Missing PDF/i.test(s)) return '不是有效的 PDF 文件，或文件已损坏';
    return (err && err.message) || '文件无法读取';
  }

  // 等待浏览器完成一次重绘（用于长时间任务中刷新进度文字）
  function nextFrame() {
    return new Promise(function (resolve) { setTimeout(resolve, 0); });
  }

  // ======================================================================
  // 一、站点部分
  // ======================================================================

  // 推导仓库信息：配置优先，其次根据 GitHub Pages 域名 / 路径自动识别
  function detectRepo() {
    var cfg = window.SITE_CONFIG || {};
    if (cfg.repo && cfg.repo.owner && cfg.repo.repo) {
      return { owner: String(cfg.repo.owner).trim(), repo: String(cfg.repo.repo).trim() };
    }
    var host = window.location.hostname || '';
    if (/\.github\.io$/i.test(host)) {
      var owner = host.split('.')[0];
      var seg = window.location.pathname.split('/').filter(Boolean)[0];
      if (seg) {
        var repo = seg;
        try { repo = decodeURIComponent(seg); } catch (e) {}
        return { owner: owner, repo: repo };
      }
    }
    return null;
  }

  function initSiteLinks() {
    var cfg = window.SITE_CONFIG || {};
    var repo = detectRepo();
    var asset = cfg.assetName || 'ImageLayoutTool-win64.exe';

    // 下载地址：自定义链接 > Releases 最新版附件
    var downloadUrl = cfg.downloadUrl || (repo
      ? 'https://github.com/' + repo.owner + '/' + repo.repo + '/releases/latest/download/' + encodeURIComponent(asset)
      : '');
    var githubUrl = repo ? 'https://github.com/' + repo.owner + '/' + repo.repo : '';

    $$('.js-download-win').forEach(function (a) {
      if (downloadUrl) {
        a.href = downloadUrl;
        a.setAttribute('rel', 'noopener');
      } else if (a.id === 'btnDownloadWin') {
        // 没有可用下载地址时给出明确提示（Hero 里的按钮则保留滚动到下载区）
        a.addEventListener('click', function (e) {
          e.preventDefault();
          toast('还没有配置下载地址：请编辑 assets/config.js 填写仓库信息或下载链接', 'warn');
        });
      }
    });

    if (githubUrl) {
      ['#btnGithub', '#navGithub', '#footGithub'].forEach(function (sel) {
        var el = $(sel);
        if (el) el.href = githubUrl;
      });
      var footPages = $('#footPages');
      if (footPages) footPages.href = githubUrl + '#readme';
    }

    // 「推荐你的设备」标签：Windows 系统显示在桌面版卡片上
    var reco = $('#recoWin');
    if (reco && /Windows/i.test(navigator.userAgent || '')) reco.hidden = false;
  }

  // 右下角「支持作者」二维码卡片
  //  · 点击 × 收起为右下角小胶囊「♥ 支持作者」，点击小胶囊再次展开
  //  · 小屏默认收起为小胶囊
  //  · 桌面端自动避让：当二维码卡片会挡住「在线工具卡 / 下载卡片」时自动收起，不遮挡按钮
  // 点击页面里的「支持作者」入口（导航栏、页脚）：平滑滚动到二维码模块并闪烁高亮
  function initSupportJump() {
    var card = $('#supportTeaser');
    if (!card) return;
    $$('.js-goto-support').forEach(function (el) {
      el.addEventListener('click', function (e) {
        e.preventDefault();
        try { card.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (err) { card.scrollIntoView(); }
        card.classList.remove('flash');
        void card.offsetWidth; // 强制重排，保证连续点击也能重播动画
        card.classList.add('flash');
        clearTimeout(card._flashTimer);
        card._flashTimer = setTimeout(function () { card.classList.remove('flash'); }, 2300);
      });
    });
  }

  // 三个功能页签切换
  var TAB_NOTES = {
    layout: 'A4 横向 · 2 / 3 / 4 张每页 · 支持发票排版',
    merge: '原样合并 · 保留文字与清晰度',
    split: '每页拆分 / 按页码范围分组',
  };
  function initTabs() {
    var tabs = $$('.tool-tab');
    tabs.forEach(function (btn) {
      btn.addEventListener('click', function () {
        var key = btn.dataset.tab;
        tabs.forEach(function (b) {
          var on = b === btn;
          b.classList.toggle('active', on);
          b.setAttribute('aria-selected', on ? 'true' : 'false');
        });
        $$('.tool-panel').forEach(function (p) {
          var on = p.dataset.panel === key;
          p.classList.toggle('active', on);
          p.hidden = !on;
        });
        var note = $('#toolTabNote');
        if (note) note.textContent = TAB_NOTES[key] || '';
      });
    });
  }

  // ======================================================================
  // 二、图片排版
  // ======================================================================
  var layout = { items: [], perPage: 2, mode: 'normal', busy: false };

  // 当前生效的每页张数：发票排版固定 2 张（每张旋转 90°，和示例排版一致）
  function layoutPerPage() {
    return layout.mode === 'invoice' ? 2 : layout.perPage;
  }

  // 读取图片的像素尺寸
  function imageDims(file) {
    if (window.createImageBitmap) {
      return createImageBitmap(file).then(function (bmp) {
        var d = { w: bmp.width, h: bmp.height };
        if (bmp.close) bmp.close();
        return d;
      }).catch(function () { return imageDimsByTag(file); });
    }
    return imageDimsByTag(file);
  }
  function imageDimsByTag(file) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () {
        var d = { w: img.naturalWidth, h: img.naturalHeight };
        URL.revokeObjectURL(url);
        resolve(d);
      };
      img.onerror = function () {
        URL.revokeObjectURL(url);
        reject(new Error('图片无法读取'));
      };
      img.src = url;
    });
  }

  function imageKind(file) {
    var n = (file.name || '').toLowerCase();
    var t = (file.type || '').toLowerCase();
    if (t === 'image/jpeg' || /\.(jpe?g)$/.test(n)) return 'jpeg';
    if (t === 'image/png' || /\.png$/.test(n)) return 'png';
    return 'other';
  }

  function revokeLayoutItems(items) {
    items.forEach(function (it) {
      if (it.thumbUrl) { try { URL.revokeObjectURL(it.thumbUrl); } catch (e) {} }
    });
  }

  // 把一个 PDF 的每一页渲染成 PNG，当作图片条目（和桌面版「PDF 页按图片排」一致）
  function pdfFileToImageItems(file, onProgress) {
    return file.arrayBuffer().then(function (buf) {
      var bytes = new Uint8Array(buf);
      return pdfjsLib.getDocument(pdfjsOptions(bytes.slice())).promise;
    }).then(function (doc) {
      var items = [];
      var chain = Promise.resolve();
      for (var i = 1; i <= doc.numPages; i++) {
        (function (pageNo) {
          chain = chain.then(function () {
            onProgress && onProgress(pageNo, doc.numPages);
            return doc.getPage(pageNo);
          }).then(function (page) {
            var vp1 = page.getViewport({ scale: 1 });
            var maxSide = Math.max(vp1.width, vp1.height);
            var scale = Math.max(0.4, Math.min(2.2, 4200 / maxSide));
            var vp = page.getViewport({ scale: scale });
            var canvas = document.createElement('canvas');
            canvas.width = Math.ceil(vp.width);
            canvas.height = Math.ceil(vp.height);
            var ctx = canvas.getContext('2d');
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            return page.render({ canvasContext: ctx, viewport: vp }).promise.then(function () {
              return new Promise(function (resolve, reject) {
                canvas.toBlob(function (blob) {
                  if (!blob) { reject(new Error('PDF 页面转换失败')); return; }
                  blob.arrayBuffer().then(function (b) {
                    var png = new Uint8Array(b);
                    items.push({
                      id: uid(),
                      name: file.name + ' · 第 ' + pageNo + ' 页',
                      kind: 'image',
                      fromPdf: true,
                      bytes: png,
                      mime: 'image/png',
                      width: canvas.width,
                      height: canvas.height,
                      size: png.byteLength,
                      thumbUrl: URL.createObjectURL(blob),
                    });
                    canvas.width = 0;
                    canvas.height = 0;
                    resolve();
                  }, reject);
                }, 'image/png');
              });
            });
          });
        })(i);
      }
      return chain.then(function () {
        try { doc.destroy(); } catch (e) {}
        return items;
      });
    });
  }

  function layoutSetStatus(msg) {
    var el = $('#layoutStatus');
    if (el) el.textContent = msg;
  }

  function refreshLayout() {
    var items = layout.items;
    var box = $('#layoutListBox');
    var list = $('#layoutList');
    box.hidden = items.length === 0;

    $('#layoutCount').textContent = '已添加 ' + items.length + ' 张';
    list.innerHTML = items.map(function (it, i) {
      return '' +
        '<div class="file-row" data-id="' + it.id + '" role="listitem">' +
          '<span class="row-idx">' + pad2(i + 1) + '</span>' +
          '<span class="row-thumb"><img src="' + it.thumbUrl + '" alt="" loading="lazy"></span>' +
          '<div class="row-main">' +
            '<div class="row-name" title="' + esc(it.name) + '">' + esc(it.name) + '</div>' +
            '<div class="row-sub">' + it.width + ' × ' + it.height + ' 像素' + (it.fromPdf ? ' · 来自 PDF' : ' · ' + fmtSize(it.size)) + '</div>' +
          '</div>' +
          '<div class="row-actions">' +
            '<button class="icon-act" type="button" data-act="up" title="上移"' + (i === 0 ? ' disabled' : '') + '>↑</button>' +
            '<button class="icon-act" type="button" data-act="down" title="下移"' + (i === items.length - 1 ? ' disabled' : '') + '>↓</button>' +
            '<button class="icon-act danger" type="button" data-act="del" title="移除">×</button>' +
          '</div>' +
        '</div>';
    }).join('');

    var perPage = layoutPerPage();
    var pages = items.length ? Math.ceil(items.length / perPage) : 0;
    var invoice = layout.mode === 'invoice';
    $('#layoutEstimate').textContent = items.length
      ? items.length + ' 张 · 预计 ' + pages + ' 页（' + (invoice ? '发票排版：每页 2 张，横版旋转 90°' : '每页 ' + layout.perPage + ' 张') + '）'
      : '还没有添加文件';

    var disabled = items.length === 0 || layout.busy;
    $('#layoutGenerate').disabled = disabled;
    $('#layoutPreview').disabled = disabled;
    if (!layout.busy) {
      $('#layoutGenerate').textContent = '生成 PDF';
      $('#layoutPreview').textContent = '预览排版';
    }
    // 发票排版固定 2 张/页，此时「每页张数」不可改
    $$('#layoutPer button').forEach(function (b) {
      b.disabled = layout.busy || invoice;
    });
    $$('#layoutMode button').forEach(function (b) {
      b.disabled = layout.busy;
    });
  }

  // 添加队列：连续多次选择 / 拖入文件时依次处理，不丢文件
  var layoutQueue = [];
  var layoutProcessing = false;

  function addLayoutFiles(fileList) {
    var files = Array.prototype.slice.call(fileList || []);
    if (!files.length) return Promise.resolve();
    return new Promise(function (resolve) {
      layoutQueue.push({ files: files, resolve: resolve });
      pumpLayoutQueue();
    });
  }

  function pumpLayoutQueue() {
    if (layoutProcessing || !layoutQueue.length) return;
    if (layout.busy) { setTimeout(pumpLayoutQueue, 160); return; } // 正在生成 PDF，稍后再处理
    var job = layoutQueue.shift();
    layoutProcessing = true;
    layout.busy = true;
    refreshLayout();
    processLayoutFiles(job.files).then(function () { job.resolve(); }, function () { job.resolve(); }).then(function () {
      layoutProcessing = false;
      layout.busy = false;
      refreshLayout();
      pumpLayoutQueue();
    });
  }

  // 把一批图片 / PDF 读入排版列表
  function processLayoutFiles(files) {
    var imgs = [], pdfs = [], skipped = [];
    files.forEach(function (f) {
      if (isPdfFile(f)) pdfs.push(f);
      else if (isImageFile(f)) imgs.push(f);
      else skipped.push(f.name || '未知文件');
    });
    if (!imgs.length && !pdfs.length) {
      toast('只支持 PNG / JPG / WebP / BMP / GIF 图片和 PDF 文件', 'warn');
      return Promise.resolve();
    }

    layoutSetStatus('正在读取文件…');

    var addedCount = 0;
    var chain = Promise.resolve();

    imgs.forEach(function (f) {
      chain = chain.then(function () {
        layoutSetStatus('正在读取图片：' + f.name);
        return imageDims(f).then(function (d) {
          layout.items.push({
            id: uid(),
            name: f.name,
            kind: 'image',
            file: f,
            size: f.size,
            width: d.w,
            height: d.h,
            thumbUrl: URL.createObjectURL(f),
            _bytes: null,
            _pngBytes: null,
          });
          addedCount++;
          refreshLayout();
        }).catch(function (e) {
          console.warn('读取图片失败', f.name, e);
          skipped.push(f.name);
        });
      });
    });

    pdfs.forEach(function (f) {
      chain = chain.then(function () {
        return pdfFileToImageItems(f, function (no, total) {
          layoutSetStatus('正在读取 PDF：' + f.name + '（第 ' + no + ' / ' + total + ' 页）');
        }).then(function (newItems) {
          if (!newItems.length) { skipped.push(f.name); return; }
          Array.prototype.push.apply(layout.items, newItems);
          addedCount += newItems.length;
          refreshLayout();
        }).catch(function (e) {
          console.warn('读取 PDF 失败', f.name, e);
          skipped.push(f.name);
          toast('「' + f.name + '」无法读取：' + friendlyPdfError(e), 'err');
        });
      });
    });

    return chain.then(function () {
      if (addedCount) {
        var pages = Math.ceil(layout.items.length / layoutPerPage());
        layoutSetStatus('已添加 ' + layout.items.length + ' 张，预计输出 ' + pages + ' 页' +
          (layout.mode === 'invoice' ? '（发票排版：每页 2 张，横版旋转 90°）' : '') +
          (skipped.length ? '（已跳过 ' + skipped.length + ' 个不支持的文件）' : ''));
      } else {
        layoutSetStatus('没有添加任何文件' + (skipped.length ? '（不支持的文件类型）' : ''));
      }
      if (skipped.length) toast('已跳过 ' + skipped.length + ' 个不支持或无法读取的文件：' + skipped.slice(0, 2).join('、') + (skipped.length > 2 ? ' 等' : ''), 'warn');
    });
  }

  // 把排版列表里的任意一张图变成 pdf-lib 可嵌入的对象（并缓存转码结果）
  function getEmbeddableImage(pdfDoc, item) {
    var embedPng = pdfDoc.embedPng.bind(pdfDoc);
    var embedJpg = pdfDoc.embedJpg.bind(pdfDoc);

    // 1) PDF 页渲染得到的 PNG
    if (item.bytes) {
      return embedPng(item.bytes).then(function (ref) {
        return { ref: ref, width: item.width, height: item.height };
      });
    }

    // 2) 普通图片文件：JPG / PNG 直接嵌入（速度快、质量无损）
    return Promise.resolve().then(function () {
      if (!item._bytes) {
        return item.file.arrayBuffer().then(function (b) { item._bytes = new Uint8Array(b); });
      }
    }).then(function () {
      if (item.kind === 'jpeg') {
        return embedJpg(item._bytes).then(function (ref) {
          return { ref: ref, width: item.width, height: item.height };
        }).catch(function () { return toPng(); });
      }
      if (item.kind === 'png' && !item._forcePng) {
        return embedPng(item._bytes).then(function (ref) {
          return { ref: ref, width: item.width, height: item.height };
        }).catch(function () { item._forcePng = true; return toPng(); });
      }
      return toPng();
    });

    // 3) 其他格式（WebP / BMP / GIF）或异常文件：浏览器解码后用 canvas 转成 PNG
    function toPng() {
      if (item._pngBytes) {
        return embedPng(item._pngBytes).then(function (ref) {
          return { ref: ref, width: item.width, height: item.height };
        });
      }
      return decodeToCanvas(item.file).then(function (canvas) {
        return new Promise(function (resolve, reject) {
          canvas.toBlob(function (blob) {
            if (!blob) { reject(new Error('图片转换失败：' + item.name)); return; }
            blob.arrayBuffer().then(function (b) {
              item._pngBytes = new Uint8Array(b);
              item.width = canvas.width;
              item.height = canvas.height;
              canvas.width = 0;
              canvas.height = 0;
              resolve();
            }, reject);
          }, 'image/png');
        });
      }).then(function () {
        return embedPng(item._pngBytes).then(function (ref) {
          return { ref: ref, width: item.width, height: item.height };
        });
      });
    }
  }

  function decodeToCanvas(file) {
    var decode = window.createImageBitmap
      ? createImageBitmap(file)
      : new Promise(function (resolve, reject) {
          var url = URL.createObjectURL(file);
          var img = new Image();
          img.onload = function () { resolve(img); setTimeout(function () { URL.revokeObjectURL(url); }, 100); };
          img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('图片无法解码')); };
          img.src = url;
        });
    return decode.then(function (src) {
      var w = src.width || src.naturalWidth;
      var h = src.height || src.naturalHeight;
      var canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      var ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(src, 0, 0);
      if (src.close) src.close();
      return canvas;
    });
  }

  // ======================================================================
  // 发票排版：每页 2 张，横版发票逆时针旋转 90°（PDF 页先裁掉四周空白）
  // 效果和常见的「一张 A4 横向打两张电子发票」排版一致：二维码在左下、
  // 标题竖排在左侧，两张并排铺满整页。
  // ======================================================================
  var INVOICE_WHITE_THRESH = 244; // 任一通道低于该值视为内容（发票线条、印章、二维码、文字）

  // 把排版列表里的一项（图片文件 / PDF 渲染出的 PNG）解码成白底 canvas
  async function itemToCanvas(item) {
    if (item.bytes) {
      var blob = new Blob([item.bytes], { type: 'image/png' });
      var bmp = await createImageBitmap(blob);
      var c = document.createElement('canvas');
      c.width = bmp.width;
      c.height = bmp.height;
      var g = c.getContext('2d');
      g.fillStyle = '#ffffff';
      g.fillRect(0, 0, c.width, c.height);
      g.drawImage(bmp, 0, 0);
      if (bmp.close) bmp.close();
      return c;
    }
    return decodeToCanvas(item.file);
  }

  // 裁掉四周纯白空白，返回新的 canvas（找不出有效内容时原样返回）
  function trimCanvasWhite(canvas, pad) {
    var w = canvas.width, h = canvas.height;
    if (w < 16 || h < 16) return canvas;
    var data;
    try { data = canvas.getContext('2d').getImageData(0, 0, w, h).data; } catch (e) { return canvas; }
    var top = -1, bottom = -1, left = w, right = -1;
    for (var y = 0; y < h; y++) {
      var row = y * w * 4;
      var hit = false;
      for (var x = 0; x < w; x++) {
        var i = row + x * 4;
        if (data[i] < INVOICE_WHITE_THRESH || data[i + 1] < INVOICE_WHITE_THRESH || data[i + 2] < INVOICE_WHITE_THRESH) {
          hit = true;
          if (x < left) left = x;
          if (x > right) right = x;
        }
      }
      if (hit) {
        if (top < 0) top = y;
        bottom = y;
      }
    }
    if (right < 0) return canvas; // 整页空白
    var bw = right - left + 1, bh = bottom - top + 1;
    // 内容太小（可能是噪点）就不裁
    if (bw < 24 || bh < 24 || (bw * bh) < (w * h) * 0.02) return canvas;
    var x0 = Math.max(0, left - pad), y0 = Math.max(0, top - pad);
    var x1 = Math.min(w, right + 1 + pad), y1 = Math.min(h, bottom + 1 + pad);
    if (x0 === 0 && y0 === 0 && x1 === w && y1 === h) return canvas;
    var out = document.createElement('canvas');
    out.width = x1 - x0;
    out.height = y1 - y0;
    var og = out.getContext('2d');
    og.fillStyle = '#ffffff';
    og.fillRect(0, 0, out.width, out.height);
    og.drawImage(canvas, x0, y0, x1 - x0, y1 - y0, 0, 0, x1 - x0, y1 - y0);
    return out;
  }

  // 逆时针旋转 90°（原图左上角转到左下角；发票右上角的发票号码会跑到左上角，与示例一致）
  function rotateCanvasCCW(src) {
    var out = document.createElement('canvas');
    out.width = src.height;
    out.height = src.width;
    var ctx = out.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, out.width, out.height);
    // 变换：x' = y，y' = 原宽 - x
    ctx.setTransform(0, -1, 1, 0, 0, src.width);
    ctx.drawImage(src, 0, 0);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    return out;
  }

  function canvasToPngBytes(canvas) {
    return new Promise(function (resolve, reject) {
      canvas.toBlob(function (blob) {
        if (!blob) { reject(new Error('发票图片转换失败')); return; }
        blob.arrayBuffer().then(function (b) { resolve(new Uint8Array(b)); }, reject);
      }, 'image/png');
    });
  }

  // 生成「发票排版」可嵌入的对象：先裁四周空白，再把横版发票逆时针旋转 90°（已是竖版则不动）
  async function embedInvoiceItem(pdfDoc, item) {
    if (!item.invoiceReady) {
      var canvas = await itemToCanvas(item);
      var trimmed = trimCanvasWhite(canvas, 8);
      if (trimmed !== canvas) {
        canvas.width = 0;
        canvas.height = 0;
        canvas = trimmed;
      }
      if (canvas.width > canvas.height) {
        var rot = rotateCanvasCCW(canvas);
        canvas.width = 0;
        canvas.height = 0;
        canvas = rot;
      }
      var bytes = await canvasToPngBytes(canvas);
      item.invoiceReady = { bytes: bytes, width: canvas.width, height: canvas.height };
      canvas.width = 0;
      canvas.height = 0;
    }
    var ref = await pdfDoc.embedPng(item.invoiceReady.bytes);
    return { ref: ref, width: item.invoiceReady.width, height: item.invoiceReady.height };
  }

  // 排版并生成 PDF（A4 横向，每页 2/3/4 栏，原比例居中，白底）
  // invoice=true 时为发票排版：固定每页 2 张、横版旋转 90°
  async function buildLayoutPdf(items, perPage, onProgress, invoice) {
    var PDFDocument = window.PDFLib.PDFDocument;
    if (invoice) perPage = 2;
    var pdf = await PDFDocument.create();
    pdf.setTitle(invoice ? '发票排版' : '图片排版');
    pdf.setAuthor('图片排版工具');
    pdf.setSubject(invoice ? '发票排版 · 每页 2 张 · 横版旋转 90° · A4 横向' : '每页 ' + perPage + ' 张 · A4 横向');
    pdf.setCreator('图片排版工具 网页版');

    var innerW = (297 - 2 * MARGIN_X) * MM;
    var innerH = (210 - 2 * MARGIN_Y) * MM;
    var cellW = innerW / perPage;
    var totalPages = Math.ceil(items.length / perPage);
    var availW = cellW - 2 * PAD_X * MM;
    var availH = innerH - 2 * PAD_Y * MM;

    for (var p = 0; p < totalPages; p++) {
      var page = pdf.addPage([PAGE_W, PAGE_H]);
      for (var k = 0; k < perPage; k++) {
        var idx = p * perPage + k;
        if (idx >= items.length) break;
        onProgress && onProgress(idx + 1, items.length);
        await nextFrame();
        var img = invoice ? await embedInvoiceItem(pdf, items[idx]) : await getEmbeddableImage(pdf, items[idx]);
        var scale = Math.min(availW / img.width, availH / img.height);
        var w = img.width * scale;
        var h = img.height * scale;
        var cellX = MARGIN_X * MM + k * cellW;
        var x = cellX + (cellW - w) / 2;
        var y = MARGIN_Y * MM + (innerH - h) / 2;
        page.drawImage(img.ref, { x: x, y: y, width: w, height: h });
      }
    }

    return await pdf.save();
  }

  // mode: 'download'（生成并下载）| 'preview'（仅预览，不下载）
  function runLayout(mode) {
    if (layout.busy) return;
    if (!layout.items.length) { toast('请先添加图片或 PDF', 'warn'); return; }

    layout.busy = true;
    refreshLayout();
    $('#layoutGenerate').textContent = '生成中…';
    $('#layoutPreview').textContent = '处理中…';
    var itemCount = layout.items.length;
    var perPage = layoutPerPage();
    var invoice = layout.mode === 'invoice';
    var pages = Math.ceil(itemCount / perPage);
    layoutSetStatus(invoice ? '正在生成发票排版 PDF…' : '正在生成 PDF…');

    buildLayoutPdf(layout.items, perPage, function (done, total) {
      layoutSetStatus('正在生成 PDF：' + done + ' / ' + total + ' 张…');
    }, invoice).then(function (bytes) {
      var fileName = invoice ? '发票排版.pdf' : '图片排版.pdf';
      layoutSetStatus('已生成：共 ' + itemCount + ' 张，输出 ' + pages + ' 页' + (invoice ? '（发票排版）' : '') + (mode === 'download' ? '，已开始下载' : ''));
      openPreview([{ name: fileName, downloadName: fileName, bytes: bytes }], {});
      if (mode === 'download') {
        downloadBlob(new Blob([bytes], { type: 'application/pdf' }), fileName);
        toast('已生成并开始下载：' + fileName + '（' + pages + ' 页）', 'ok');
      }
    }).catch(function (err) {
      console.error(err);
      layoutSetStatus('生成失败：' + friendlyPdfError(err));
      toast('生成失败：' + friendlyPdfError(err), 'err');
    }).then(function () {
      layout.busy = false;
      refreshLayout();
    });
  }

  function initLayout() {
    var imgInput = $('#layoutImgInput');
    var pdfInput = $('#layoutPdfInput');

    $('#layoutPickImg').addEventListener('click', function (e) { e.stopPropagation(); imgInput.click(); });
    $('#layoutPickPdf').addEventListener('click', function (e) { e.stopPropagation(); pdfInput.click(); });
    imgInput.addEventListener('change', function () {
      addLayoutFiles(imgInput.files);
      imgInput.value = '';
    });
    pdfInput.addEventListener('change', function () {
      addLayoutFiles(pdfInput.files);
      pdfInput.value = '';
    });
    // 点击拖拽区空白处 → 选择图片
    $('#layoutDrop').addEventListener('click', function (e) {
      if (e.target.closest('button')) return;
      imgInput.click();
    });

    // 排版模式：普通图片 / 发票排版（每页 2 张，横版旋转 90°）
    $$('#layoutMode button').forEach(function (b) {
      b.addEventListener('click', function () {
        if (layout.busy) return;
        var mode = b.dataset.mode === 'invoice' ? 'invoice' : 'normal';
        if (mode === layout.mode) return;
        layout.mode = mode;
        $$('#layoutMode button').forEach(function (x) { x.classList.toggle('active', x === b); });
        refreshLayout();
        if (layout.items.length) {
          var pages = Math.ceil(layout.items.length / layoutPerPage());
          layoutSetStatus(mode === 'invoice'
            ? '发票排版：每页 2 张，横版发票自动逆时针旋转 90°（PDF 页会先裁掉四周空白），共 ' + layout.items.length + ' 张，预计输出 ' + pages + ' 页'
            : '普通排版：每页 ' + layout.perPage + ' 张，共 ' + layout.items.length + ' 张，预计输出 ' + pages + ' 页');
        } else {
          layoutSetStatus(mode === 'invoice'
            ? '发票排版：添加电子发票 PDF 或发票图片，每页 2 张，横版自动逆时针旋转 90°'
            : '请添加图片或 PDF 开始排版（默认 2 张每页：左图右空）');
        }
      });
    });

    // 每页张数
    $$('#layoutPer button').forEach(function (b) {
      b.addEventListener('click', function () {
        if (layout.busy || layout.mode === 'invoice') return;
        layout.perPage = parseInt(b.dataset.per, 10) || 2;
        $$('#layoutPer button').forEach(function (x) { x.classList.toggle('active', x === b); });
        refreshLayout();
        if (layout.items.length) {
          var pages = Math.ceil(layout.items.length / layoutPerPage());
          layoutSetStatus('每页 ' + layout.perPage + ' 张，共 ' + layout.items.length + ' 张，预计输出 ' + pages + ' 页');
        }
      });
    });

    // 列表操作：上移 / 下移 / 移除
    $('#layoutList').addEventListener('click', function (e) {
      var btn = e.target.closest('button[data-act]');
      if (!btn || layout.busy) return;
      var row = btn.closest('.file-row');
      var idx = -1;
      for (var i = 0; i < layout.items.length; i++) {
        if (layout.items[i].id === row.dataset.id) { idx = i; break; }
      }
      if (idx < 0) return;
      var act = btn.dataset.act;
      if (act === 'del') {
        revokeLayoutItems([layout.items[idx]]);
        layout.items.splice(idx, 1);
      } else if (act === 'up' && idx > 0) {
        var up = layout.items.splice(idx, 1)[0];
        layout.items.splice(idx - 1, 0, up);
      } else if (act === 'down' && idx < layout.items.length - 1) {
        var down = layout.items.splice(idx, 1)[0];
        layout.items.splice(idx + 1, 0, down);
      }
      refreshLayout();
      if (layout.items.length) {
        layoutSetStatus('已添加 ' + layout.items.length + ' 张，预计输出 ' + Math.ceil(layout.items.length / layoutPerPage()) + ' 页');
      } else {
        layoutSetStatus('请添加图片或 PDF 开始排版（默认 2 张每页：左图右空）');
      }
    });

    $('#layoutClear').addEventListener('click', function () {
      if (layout.busy) return;
      revokeLayoutItems(layout.items);
      layout.items = [];
      refreshLayout();
      layoutSetStatus('已清空。请添加图片或 PDF 开始排版（默认 2 张每页：左图右空）');
    });

    $('#layoutGenerate').addEventListener('click', function () { runLayout('download'); });
    $('#layoutPreview').addEventListener('click', function () { runLayout('preview'); });

    refreshLayout();
  }

  // ======================================================================
  // 三、PDF 合并
  // ======================================================================
  var merge = { items: [], busy: false };

  function mergeSetStatus(msg) {
    var el = $('#mergeStatus');
    if (el) el.textContent = msg;
  }

  function refreshMerge() {
    var items = merge.items;
    var box = $('#mergeListBox');
    var list = $('#mergeList');
    box.hidden = items.length === 0;

    $('#mergeCount').textContent = '已添加 ' + items.length + ' 个 PDF';
    list.innerHTML = items.map(function (it, i) {
      return '' +
        '<div class="file-row" data-id="' + it.id + '" role="listitem">' +
          '<span class="row-idx">' + pad2(i + 1) + '</span>' +
          '<span class="file-ico pdf">PDF</span>' +
          '<div class="row-main">' +
            '<div class="row-name" title="' + esc(it.name) + '">' + esc(it.name) + '</div>' +
            '<div class="row-sub">共 ' + it.pages + ' 页</div>' +
          '</div>' +
          '<div class="row-meta">' + fmtSize(it.size) + '</div>' +
          '<div class="row-actions">' +
            '<button class="icon-act" type="button" data-act="up" title="上移"' + (i === 0 ? ' disabled' : '') + '>↑</button>' +
            '<button class="icon-act" type="button" data-act="down" title="下移"' + (i === items.length - 1 ? ' disabled' : '') + '>↓</button>' +
            '<button class="icon-act danger" type="button" data-act="del" title="移除">×</button>' +
          '</div>' +
        '</div>';
    }).join('');

    var totalPages = items.reduce(function (s, it) { return s + it.pages; }, 0);
    $('#mergeEstimate').textContent = items.length
      ? '共 ' + items.length + ' 个 PDF · 合计 ' + totalPages + ' 页'
      : '还没有添加 PDF';

    var disabled = items.length < 2 || merge.busy;
    $('#mergePreview').disabled = disabled;
    $('#mergeRun').disabled = disabled;
    if (!merge.busy) {
      $('#mergePreview').textContent = '预览合并';
      $('#mergeRun').textContent = '合并并下载';
    }
  }

  // 添加队列：连续多次选择 / 拖入 PDF 时依次处理，不丢文件
  var mergeQueue = [];
  var mergeProcessing = false;

  function addMergeFiles(fileList) {
    var files = Array.prototype.slice.call(fileList || []);
    if (!files.length) return Promise.resolve();
    return new Promise(function (resolve) {
      mergeQueue.push({ files: files, resolve: resolve });
      pumpMergeQueue();
    });
  }

  function pumpMergeQueue() {
    if (mergeProcessing || !mergeQueue.length) return;
    if (merge.busy) { setTimeout(pumpMergeQueue, 160); return; } // 正在合并，稍后再处理
    var job = mergeQueue.shift();
    mergeProcessing = true;
    merge.busy = true;
    refreshMerge();
    processMergeFiles(job.files).then(function () { job.resolve(); }, function () { job.resolve(); }).then(function () {
      mergeProcessing = false;
      merge.busy = false;
      refreshMerge();
      pumpMergeQueue();
    });
  }

  function processMergeFiles(files) {
    var pdfs = files.filter(isPdfFile);
    var ignored = files.length - pdfs.length;
    if (!pdfs.length) {
      toast('PDF 合并只接受 .pdf 文件', 'warn');
      return Promise.resolve();
    }

    var added = 0;
    var chain = Promise.resolve();

    pdfs.forEach(function (f) {
      chain = chain.then(function () {
        mergeSetStatus('正在读取：' + f.name + ' …');
        return f.arrayBuffer().then(function (buf) {
          var bytes = new Uint8Array(buf);
          return window.PDFLib.PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false })
            .then(function (doc) {
              var pages = doc.getPageCount();
              if (!pages) throw new Error('该 PDF 是空文件（0 页）');
              merge.items.push({ id: uid(), name: f.name, size: f.size, pages: pages, bytes: bytes });
              added++;
              refreshMerge();
            });
        }).catch(function (e) {
          console.warn('读取 PDF 失败', f.name, e);
          toast('「' + f.name + '」无法读取：' + friendlyPdfError(e), 'err');
        });
      });
    });

    return chain.then(function () {
      if (added) {
        var totalPages = merge.items.reduce(function (s, it) { return s + it.pages; }, 0);
        mergeSetStatus('已添加 ' + added + ' 个 PDF' +
          (merge.items.length >= 2 ? '，合计 ' + totalPages + ' 页，可以预览或合并' : '，再添加 1 个 PDF 即可合并') +
          (ignored ? '；已忽略 ' + ignored + ' 个非 PDF 文件' : ''));
      } else {
        mergeSetStatus('没有添加任何 PDF');
      }
      if (ignored) toast('已忽略 ' + ignored + ' 个非 PDF 文件（合并只接受 .pdf）', 'warn');
    });
  }

  // 按列表顺序原样合并（保留页面原有内容与矢量文字）
  async function buildMergedPdf(items, onProgress) {
    var PDFDocument = window.PDFLib.PDFDocument;
    var out = await PDFDocument.create();

    for (var i = 0; i < items.length; i++) {
      onProgress && onProgress(i + 1, items.length);
      await nextFrame();
      var src;
      try {
        src = await PDFDocument.load(items[i].bytes, { ignoreEncryption: true, updateMetadata: false });
      } catch (e) {
        throw new Error('「' + items[i].name + '」无法读取：' + friendlyPdfError(e));
      }
      var pages = await out.copyPages(src, src.getPageIndices());
      pages.forEach(function (p) { out.addPage(p); });
    }

    out.setTitle('合并结果');
    out.setAuthor('图片排版工具');
    out.setCreator('图片排版工具 网页版');
    return await out.save();
  }

  function runMerge(mode) {
    if (merge.busy) return;
    if (merge.items.length < 2) { toast('请至少添加 2 个 PDF 再合并', 'warn'); return; }

    merge.busy = true;
    refreshMerge();
    $('#mergePreview').textContent = '处理中…';
    $('#mergeRun').textContent = '合并中…';
    var items = merge.items.slice();
    var totalPages = items.reduce(function (s, it) { return s + it.pages; }, 0);
    mergeSetStatus('正在合并 ' + items.length + ' 个 PDF…');

    buildMergedPdf(items, function (done, total) {
      mergeSetStatus('正在合并：' + done + ' / ' + total + ' …');
    }).then(function (bytes) {
      var fileName = '合并结果.pdf';
      openPreview([{ name: mode === 'preview' ? '合并预览（按列表顺序）' : fileName, downloadName: fileName, bytes: bytes }], {});
      if (mode === 'download') {
        downloadBlob(new Blob([bytes], { type: 'application/pdf' }), fileName);
        mergeSetStatus('合并完成：' + items.length + ' 个 PDF → ' + totalPages + ' 页，已开始下载 ' + fileName);
        toast('已合并并开始下载：' + fileName + '（' + totalPages + ' 页）', 'ok');
      } else {
        mergeSetStatus('已按列表顺序临时合并（共 ' + totalPages + ' 页），正在预览；关闭预览后不会保存文件');
      }
    }).catch(function (err) {
      console.error(err);
      mergeSetStatus('合并失败：' + friendlyPdfError(err));
      toast('合并失败：' + friendlyPdfError(err), 'err');
    }).then(function () {
      merge.busy = false;
      refreshMerge();
    });
  }

  function initMerge() {
    var input = $('#mergeInput');
    $('#mergePick').addEventListener('click', function (e) { e.stopPropagation(); input.click(); });
    input.addEventListener('change', function () {
      addMergeFiles(input.files);
      input.value = '';
    });
    $('#mergeDrop').addEventListener('click', function (e) {
      if (e.target.closest('button')) return;
      input.click();
    });

    $('#mergeList').addEventListener('click', function (e) {
      var btn = e.target.closest('button[data-act]');
      if (!btn || merge.busy) return;
      var row = btn.closest('.file-row');
      var idx = -1;
      for (var i = 0; i < merge.items.length; i++) {
        if (merge.items[i].id === row.dataset.id) { idx = i; break; }
      }
      if (idx < 0) return;
      var act = btn.dataset.act;
      if (act === 'del') {
        merge.items.splice(idx, 1);
      } else if (act === 'up' && idx > 0) {
        var up = merge.items.splice(idx, 1)[0];
        merge.items.splice(idx - 1, 0, up);
      } else if (act === 'down' && idx < merge.items.length - 1) {
        var down = merge.items.splice(idx, 1)[0];
        merge.items.splice(idx + 1, 0, down);
      }
      refreshMerge();
      if (merge.items.length) {
        var totalPages = merge.items.reduce(function (s, it) { return s + it.pages; }, 0);
        mergeSetStatus('已添加 ' + merge.items.length + ' 个 PDF，合计 ' + totalPages + ' 页' +
          (merge.items.length >= 2 ? '，可以预览或合并' : '，再添加 1 个 PDF 即可合并'));
      } else {
        mergeSetStatus('按照列表从上到下的顺序合并，可用每行的 ↑ ↓ 调整顺序；双击某行可预览该文件');
      }
    });

    // 双击某行 → 预览单个 PDF
    $('#mergeList').addEventListener('dblclick', function (e) {
      var row = e.target.closest('.file-row');
      if (!row) return;
      var it = null;
      for (var i = 0; i < merge.items.length; i++) {
        if (merge.items[i].id === row.dataset.id) { it = merge.items[i]; break; }
      }
      if (!it) return;
      openPreview([{ name: it.name, downloadName: it.name, bytes: it.bytes }], {});
    });

    $('#mergeClear').addEventListener('click', function () {
      if (merge.busy) return;
      merge.items = [];
      refreshMerge();
      mergeSetStatus('已清空。按照列表从上到下的顺序合并，可用每行的 ↑ ↓ 调整顺序；双击某行可预览该文件');
    });

    $('#mergePreview').addEventListener('click', function () { runMerge('preview'); });
    $('#mergeRun').addEventListener('click', function () { runMerge('download'); });

    refreshMerge();
  }

  // ======================================================================
  // 四、PDF 拆分
  // ======================================================================
  var split = { src: null, mode: 'each', busy: false };

  function splitSetStatus(msg) {
    var el = $('#splitStatus');
    if (el) el.textContent = msg;
  }

  // 与桌面版 parse_page_ranges 保持一致的解析规则与提示文案
  function parseRanges(spec, total) {
    var text = String(spec == null ? '' : spec).trim();
    if (!text) throw new Error('请输入页码范围，例如：1-3, 5, 8-10');
    text = text.replace(/[，、；;\s]+/g, ',');
    var tokens = text.split(',').filter(Boolean);
    if (!tokens.length) throw new Error('请输入页码范围，例如：1-3, 5, 8-10');
    tokens = tokens.map(function (t) { return t.replace(/[~～—–－至到]/g, '-'); });

    var ranges = [];
    tokens.forEach(function (t) {
      var m = /^(\d+)(?:-(\d+))?$/.exec(t);
      if (!m) throw new Error('页码格式不对：「' + t + '」。正确写法示例：1-3, 5, 8-10');
      var a = parseInt(m[1], 10);
      var b = m[2] ? parseInt(m[2], 10) : a;
      if (a > b) throw new Error('范围「' + t + '」起止写反了（开始页不能大于结束页）');
      if (a < 1 || b > total) throw new Error('范围「' + t + '」超出页数：该 PDF 共 ' + total + ' 页，页码范围应为 1~' + total);
      ranges.push([a, b]);
    });
    return ranges;
  }

  function computeSplitGroups() {
    var src = split.src;
    if (!src) return null;
    var stem = stripExt(src.name);
    var width = String(src.pages).length;
    if (split.mode === 'each') {
      var each = [];
      for (var i = 1; i <= src.pages; i++) {
        each.push({ s: i, e: i, name: stem + '_第' + String(i).padStart(width, '0') + '页.pdf' });
      }
      return each;
    }
    var ranges = parseRanges($('#splitRanges').value, src.pages);
    return ranges.map(function (r) {
      var a = r[0], b = r[1];
      return { s: a, e: b, name: a === b ? stem + '_第' + a + '页.pdf' : stem + '_第' + a + '-' + b + '页.pdf' };
    });
  }

  function refreshSplitState() {
    var runBtn = $('#splitRun');
    var rangeInput = $('#splitRanges');
    if (!split.src) {
      runBtn.disabled = true;
      runBtn.textContent = '开始拆分';
      $('#splitEstimate').textContent = '请先选择要拆分的 PDF';
      return;
    }
    if (split.busy) {
      runBtn.disabled = true;
      runBtn.textContent = '正在拆分…';
      return;
    }
    runBtn.textContent = '开始拆分';
    if (split.mode === 'ranges' && !rangeInput.value.trim()) {
      rangeInput.classList.remove('invalid');
      $('#splitEstimate').textContent = '请输入页码范围，例如：1-3, 4-6, 8';
      runBtn.disabled = true;
      return;
    }
    try {
      var groups = computeSplitGroups();
      rangeInput.classList.remove('invalid');
      var preview = groups.slice(0, 4).map(function (g) {
        return g.s === g.e ? '第 ' + g.s + ' 页' : '第 ' + g.s + '-' + g.e + ' 页';
      }).join('、');
      $('#splitEstimate').textContent = '将生成 ' + groups.length + ' 个 PDF' +
        (groups.length ? '：' + preview + (groups.length > 4 ? ' 等' : '') : '');
      runBtn.disabled = groups.length === 0;
    } catch (e) {
      rangeInput.classList.add('invalid');
      $('#splitEstimate').textContent = '页码范围有误：' + e.message;
      runBtn.disabled = true;
    }
  }

  var splitLoadToken = 0;

  function showSplitSource(file) {
    if (!file) return Promise.resolve();
    if (!isPdfFile(file)) {
      toast('PDF 拆分只接受 .pdf 文件', 'warn');
      return Promise.resolve();
    }
    var token = ++splitLoadToken; // 连续选择多个文件时，只保留最后一次
    splitSetStatus('正在读取 PDF…');
    return file.arrayBuffer().then(function (buf) {
      var bytes = new Uint8Array(buf);
      return window.PDFLib.PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false })
        .catch(function (e) { throw new Error(friendlyPdfError(e)); })
        .then(function (doc) {
          if (token !== splitLoadToken) return;
          var pages = doc.getPageCount();
          if (!pages) throw new Error('该 PDF 是空文件（0 页）');
          split.src = { name: file.name, size: file.size, bytes: bytes, pages: pages };
          $('#splitFileName').textContent = file.name;
          $('#splitFileInfo').textContent = '共 ' + pages + ' 页 · ' + fmtSize(file.size);
          $('#splitFileCard').hidden = false;
          $('#splitOptions').hidden = false;
          $('#splitDrop').hidden = true;
          splitSetStatus('请选择拆分方式后点击「开始拆分」');
          refreshSplitState();
        });
    }).catch(function (e) {
      if (token !== splitLoadToken) return;
      console.warn('读取 PDF 失败', file.name, e);
      split.src = null;
      splitSetStatus('请选择要拆分的 PDF');
      toast('无法读取「' + file.name + '」：' + friendlyPdfError(e), 'err');
    });
  }

  function clearSplitSource() {
    if (split.busy) return;
    splitLoadToken++;
    split.src = null;
    $('#splitFileName').textContent = '';
    $('#splitFileInfo').textContent = '';
    $('#splitFileCard').hidden = true;
    $('#splitOptions').hidden = true;
    $('#splitDrop').hidden = false;
    $('#splitRanges').value = '';
    $('#splitRanges').classList.remove('invalid');
    splitSetStatus('拆分完成后会弹出预览，并可一键打包下载全部结果');
    refreshSplitState();
  }

  // 把多个产物打成一个 zip 下载（成功返回 true）
  function saveZip(outputs, zipName) {
    if (typeof window.JSZip === 'undefined') {
      toast('打包组件未加载，无法生成 ZIP', 'err');
      return Promise.resolve(false);
    }
    var zip = new window.JSZip();
    outputs.forEach(function (o) { zip.file(o.downloadName || o.name, o.bytes); });
    return zip.generateAsync({
      type: 'blob',
      compression: 'DEFLATE',
      compressionOptions: { level: 6 },
    }).then(function (blob) {
      downloadBlob(blob, zipName);
      return true;
    }).catch(function (e) {
      console.error(e);
      toast('打包失败：' + (e.message || e), 'err');
      return false;
    });
  }

  async function runSplit() {
    if (split.busy || !split.src) return;
    var groups;
    try {
      groups = computeSplitGroups();
      if (!groups || !groups.length) throw new Error('没有可拆分的页面');
    } catch (e) {
      toast(e.message, 'warn');
      if (split.mode === 'ranges') {
        $('#splitRanges').classList.add('invalid');
        $('#splitRanges').focus();
      }
      return;
    }

    split.busy = true;
    refreshSplitState();

    var PDFDocument = window.PDFLib.PDFDocument;
    var srcInfo = split.src;

    // 名称去重（重复范围 / 同名冲突时追加 (2)、(3)…）
    var used = {};
    groups.forEach(function (g) {
      var base = g.name.replace(/\.pdf$/i, '');
      var finalName = g.name;
      var k = 2;
      while (used[finalName.toLowerCase()]) {
        finalName = base + '(' + k + ').pdf';
        k++;
      }
      used[finalName.toLowerCase()] = true;
      g.finalName = finalName;
    });

    try {
      var srcDoc;
      try {
        srcDoc = await PDFDocument.load(srcInfo.bytes, { ignoreEncryption: true, updateMetadata: false });
      } catch (e) {
        throw new Error(friendlyPdfError(e));
      }

      var outputs = [];
      for (var i = 0; i < groups.length; i++) {
        var g = groups[i];
        splitSetStatus('正在拆分：' + (i + 1) + ' / ' + groups.length + ' …');
        await nextFrame();

        var out = await PDFDocument.create();
        var idxs = [];
        for (var p = g.s - 1; p <= g.e - 1; p++) idxs.push(p);
        var pages = await out.copyPages(srcDoc, idxs);
        pages.forEach(function (pg) { out.addPage(pg); });
        out.setTitle(stripExt(g.finalName));
        out.setAuthor('图片排版工具');
        out.setCreator('图片排版工具 网页版');
        var bytes = await out.save();
        outputs.push({ name: g.finalName, downloadName: g.finalName, bytes: bytes });
      }

      var stem = stripExt(srcInfo.name);
      var zipName = stem + '_拆分结果.zip';
      var names = outputs.slice(0, 3).map(function (o) { return o.downloadName; }).join('、') +
        (outputs.length > 3 ? ' 等' : '');
      splitSetStatus('拆分完成：共生成 ' + outputs.length + ' 个 PDF（' + names + '），已开始' +
        (outputs.length === 1 ? '下载' : '打包下载 ZIP'));

      // 自动下载：单个直接下 PDF，多个打成 ZIP
      if (outputs.length === 1) {
        downloadBlob(new Blob([outputs[0].bytes], { type: 'application/pdf' }), outputs[0].downloadName);
        toast('已生成并开始下载：' + outputs[0].downloadName, 'ok');
      } else {
        saveZip(outputs, zipName).then(function (ok) {
          if (ok) toast('已打包下载 ' + outputs.length + ' 个 PDF：' + zipName, 'ok');
        });
      }
      // 弹出预览，可逐个查看
      openPreview(outputs, { zipName: zipName });
    } catch (e) {
      console.error(e);
      splitSetStatus('拆分失败：' + (e.message || e));
      toast('拆分失败：' + friendlyPdfError(e), 'err');
    } finally {
      split.busy = false;
      refreshSplitState();
    }
  }

  function initSplit() {
    var input = $('#splitInput');

    $('#splitPick').addEventListener('click', function (e) { e.stopPropagation(); input.click(); });
    $('#splitReplace').addEventListener('click', function () { input.click(); });
    input.addEventListener('change', function () {
      var f = input.files && input.files[0];
      input.value = '';
      if (f) showSplitSource(f);
    });
    $('#splitDrop').addEventListener('click', function (e) {
      if (e.target.closest('button')) return;
      input.click();
    });
    $('#splitClear').addEventListener('click', clearSplitSource);

    $$('input[name="splitMode"]').forEach(function (radio) {
      radio.addEventListener('change', function () {
        split.mode = radio.value;
        $('#splitRangesRow').hidden = split.mode !== 'ranges';
        refreshSplitState();
        if (split.mode === 'ranges') $('#splitRanges').focus();
      });
    });
    $('#splitRanges').addEventListener('input', refreshSplitState);

    $('#splitRun').addEventListener('click', runSplit);

    refreshSplitState();
  }

  // ======================================================================
  // 五、PDF 预览弹窗（基于 pdf.js）
  // ======================================================================
  var pv = {
    open: false,
    items: [],
    idx: 0,
    page: 1,
    pages: 0,
    doc: null,
    baseW: 0,
    baseH: 0,
    scale: 1,
    fit: true,
    dpr: Math.min(window.devicePixelRatio || 1, 2),
    renderTask: null,
    token: 0,
    opts: {},
  };

  function pvShowLoading(on) {
    var el = $('#pvLoading');
    if (el) el.hidden = !on;
  }

  function pvRender() {
    if (!pv.open || !pv.doc) return Promise.resolve();
    var token = ++pv.token;
    pvShowLoading(true);

    var pageNum = pv.page;
    return pv.doc.getPage(pageNum).then(function (page) {
      if (token !== pv.token) return;
      var vp1 = page.getViewport({ scale: 1 });
      pv.baseW = vp1.width;
      pv.baseH = vp1.height;

      var body = $('#pvBody');
      var bodyW = body.clientWidth || 900;
      var fitScale = Math.max(0.08, (bodyW - 48) / vp1.width);
      if (pv.fit) pv.scale = fitScale;
      var scale = Math.max(0.05, Math.min(pv.scale, 8));
      pv.scale = scale;

      var vp = page.getViewport({ scale: scale * pv.dpr });
      var canvas = $('#pvCanvas');
      canvas.width = Math.max(1, Math.floor(vp.width));
      canvas.height = Math.max(1, Math.floor(vp.height));
      canvas.style.width = Math.floor(vp.width / pv.dpr) + 'px';
      canvas.style.height = Math.floor(vp.height / pv.dpr) + 'px';

      var ctx = canvas.getContext('2d', { alpha: false });
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      if (pv.renderTask) {
        try { pv.renderTask.cancel(); } catch (e) {}
        pv.renderTask = null;
      }
      var task = page.render({ canvasContext: ctx, viewport: vp });
      pv.renderTask = task;
      return task.promise.catch(function (e) {
        if (e && e.name === 'RenderingCancelledException') return;
        throw e;
      });
    }).then(function () {
      if (token !== pv.token) return;
      pv.renderTask = null;
      pvUpdateChrome(fitScaleOf());
      bodyTop();
      pvShowLoading(false);
    }).catch(function (e) {
      if (e && e.name === 'RenderingCancelledException') return;
      if (token !== pv.token) return;
      console.error('预览渲染失败', e);
      pvShowLoading(false);
      toast('预览渲染失败：' + (e.message || e), 'err');
    });

    function fitScaleOf() {
      var bodyW = $('#pvBody').clientWidth || 900;
      return Math.max(0.08, (bodyW - 48) / (pv.baseW || 1));
    }
    function bodyTop() {
      var body = $('#pvBody');
      body.scrollTop = 0;
      body.scrollLeft = 0;
    }
  }

  // 刷新预览窗口上的标题、页码、按钮状态
  function pvUpdateChrome(fitScale) {
    var item = pv.items[pv.idx] || { name: 'PDF' };
    $('#pvName').textContent = item.name;
    $('#pvPageLabel').textContent = pv.page + ' / ' + pv.pages + ' 页';
    $('#pvZoomLabel').textContent = Math.round((pv.scale / (fitScale || pv.scale || 1)) * 100) + '%';
    $('#pvPrev').disabled = pv.page <= 1;
    $('#pvNext').disabled = pv.page >= pv.pages;
    $('#pvFileLabel').textContent = (pv.idx + 1) + ' / ' + pv.items.length + ' 个文件';
    $('#pvFilePrev').disabled = pv.idx <= 0;
    $('#pvFileNext').disabled = pv.idx >= pv.items.length - 1;
  }

  // 加载当前文件（销毁上一个文档）
  function pvLoadFile() {
    var token = ++pv.token;
    pvShowLoading(true);
    var oldDoc = pv.doc;
    pv.doc = null;
    if (oldDoc) { try { oldDoc.destroy(); } catch (e) {} }

    var item = pv.items[pv.idx];
    if (!item) { pvShowLoading(false); return Promise.resolve(); }
    pv.page = 1;
    pv.pages = 0;
    pv.fit = true;
    pv.scale = 1;

    return window.pdfjsLib.getDocument(pdfjsOptions(item.bytes.slice())).promise.then(function (doc) {
      if (token !== pv.token) { try { doc.destroy(); } catch (e) {} return; }
      pv.doc = doc;
      pv.pages = doc.numPages;
      return pvRender();
    }).catch(function (e) {
      if (token !== pv.token) return;
      console.error('打开 PDF 失败', e);
      pvShowLoading(false);
      toast('无法打开该 PDF：' + friendlyPdfError(e), 'err');
    });
  }

  function pvGoto(delta) {
    if (!pv.doc) return;
    var n = pv.page + delta;
    if (n < 1 || n > pv.pages) return;
    pv.page = n;
    pvRender();
  }

  function pvGotoFile(delta) {
    if (pv.items.length < 2) return;
    var n = pv.idx + delta;
    if (n < 0 || n >= pv.items.length) return;
    pv.idx = n;
    pvLoadFile();
  }

  function pvZoom(factor) {
    if (!pv.doc) return;
    var bodyW = $('#pvBody').clientWidth || 900;
    var fitScale = Math.max(0.08, (bodyW - 48) / (pv.baseW || 1));
    if (pv.fit) pv.scale = fitScale;
    pv.fit = false;
    pv.scale = Math.max(fitScale * 0.4, Math.min(pv.scale * factor, fitScale * 4));
    pvRender();
  }

  function pvFitWidth() {
    if (!pv.doc) return;
    pv.fit = true;
    pvRender();
  }

  function openPreview(items, opts) {
    if (!items || !items.length) return;
    if (typeof window.pdfjsLib === 'undefined') {
      toast('预览组件未加载，无法打开预览', 'err');
      return;
    }
    pv.items = items.map(function (it) {
      return {
        name: it.name || 'PDF',
        downloadName: it.downloadName || it.name || 'download.pdf',
        bytes: it.bytes,
      };
    });
    pv.idx = 0;
    pv.page = 1;
    pv.fit = true;
    pv.opts = opts || {};
    pv.open = true;

    $('#pvFileGroup').hidden = pv.items.length < 2;
    $('#pvDownload').textContent = pv.items.length > 1 ? '打包下载 ZIP（' + pv.items.length + ' 个）' : '下载 PDF';
    var modal = $('#previewModal');
    modal.hidden = false;
    document.body.classList.add('pv-open');
    try { modal.querySelector('.modal-dialog').focus(); } catch (e) {}
    pvLoadFile();
  }

  function closePreview() {
    if (!pv.open) return;
    if (pr.open) closePrintDialog();
    pv.open = false;
    pv.token++;
    if (pv.renderTask) {
      try { pv.renderTask.cancel(); } catch (e) {}
      pv.renderTask = null;
    }
    if (pv.doc) {
      try { pv.doc.destroy(); } catch (e) {}
      pv.doc = null;
    }
    $('#previewModal').hidden = true;
    document.body.classList.remove('pv-open');
    var canvas = $('#pvCanvas');
    canvas.width = 0;
    canvas.height = 0;
    canvas.style.width = '0px';
    canvas.style.height = '0px';
    pv.items = [];
  }

  function pvDownload() {
    if (!pv.items.length) return;
    if (pv.items.length === 1) {
      var it = pv.items[0];
      downloadBlob(new Blob([it.bytes], { type: 'application/pdf' }), it.downloadName);
      toast('已开始下载：' + it.downloadName, 'ok');
      return;
    }
    var btn = $('#pvDownload');
    var oldText = btn.textContent;
    btn.disabled = true;
    btn.textContent = '正在打包…';
    var zipName = pv.opts.zipName || '拆分结果.zip';
    saveZip(pv.items, zipName).then(function (ok) {
      if (ok) toast('已打包下载 ' + pv.items.length + ' 个 PDF：' + zipName, 'ok');
    }).then(function () {
      btn.disabled = false;
      btn.textContent = oldText;
    });
  }

  function initPreview() {
    $$('[data-pv-close]').forEach(function (el) {
      el.addEventListener('click', closePreview);
    });
    $('#pvPrev').addEventListener('click', function () { pvGoto(-1); });
    $('#pvNext').addEventListener('click', function () { pvGoto(1); });
    $('#pvFilePrev').addEventListener('click', function () { pvGotoFile(-1); });
    $('#pvFileNext').addEventListener('click', function () { pvGotoFile(1); });
    $('#pvZoomIn').addEventListener('click', function () { pvZoom(1.15); });
    $('#pvZoomOut').addEventListener('click', function () { pvZoom(1 / 1.15); });
    $('#pvFit').addEventListener('click', pvFitWidth);
    $('#pvDownload').addEventListener('click', pvDownload);

    // 键盘：Esc 关闭，←/→ 翻页，Ctrl+←/→ 切换文件，PgUp/PgDn 翻页，Ctrl+P 打印
    document.addEventListener('keydown', function (e) {
      // 打印设置弹窗在最上层：只处理 Esc，避免误触预览翻页/关闭
      if (pr.open) {
        if (e.key === 'Escape') {
          e.preventDefault();
          closePrintDialog();
        }
        return;
      }
      if (!pv.open) return;
      var key = e.key;
      if (key === 'Escape') {
        e.preventDefault();
        closePreview();
        return;
      }
      if (e.ctrlKey && (key === 'p' || key === 'P')) {
        e.preventDefault();
        openPrintDialog();
        return;
      }
      if (e.ctrlKey && (key === 'ArrowLeft' || key === 'ArrowRight')) {
        e.preventDefault();
        pvGotoFile(key === 'ArrowLeft' ? -1 : 1);
        return;
      }
      if (key === 'ArrowLeft' || key === 'PageUp') {
        e.preventDefault();
        pvGoto(-1);
      } else if (key === 'ArrowRight' || key === 'PageDown') {
        e.preventDefault();
        pvGoto(1);
      }
    });

    // 窗口尺寸变化：适应宽度模式下重新排版渲染
    var resizeTimer = null;
    window.addEventListener('resize', function () {
      if (!pv.open || !pv.doc || !pv.fit) return;
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(function () {
        if (pv.open && pv.doc && pv.fit) pvRender();
      }, 180);
    });
  }

  // ======================================================================
  // 五之二、网页版打印（WPS 风格设置面板 + 浏览器打印）
  // 说明：网页无法直接调用系统打印机驱动，也拿不到打印机列表；
  // 这里在页面内完成「页码范围 / 奇偶 / 逆序 / 灰度 / 纸张 / 方向 / 缩放 / 份数」
  // 的排版与实时预览，再把结果放进隐藏 iframe 调起浏览器打印窗口，
  // 由浏览器弹窗完成打印机选择并输出到系统打印队列。
  // ======================================================================
  var PRINT_PAPERS = {
    A4: { label: 'A4', w: 210, h: 297 },
    A3: { label: 'A3', w: 297, h: 420 },
    A5: { label: 'A5', w: 148, h: 210 },
    B5: { label: 'B5', w: 176, h: 250 },
    Letter: { label: 'Letter', w: 215.9, h: 279.4 },
  };
  var PRINT_MARGIN_MM = 5;     // 浏览器读不到打印机不可打印边距，按常见 5mm 预留
  var PRINT_RENDER_DPI = 200;  // 打印栅格化分辨率（与桌面版 300DPI 上限对齐）
  var PRINT_MAX_DPI = 300;
  var PRINT_MAX_SIDE = 5200;   // 单张图像最长边像素上限，避免超大页面占内存

  var pr = {
    open: false,
    loaded: false,
    busy: false,
    items: [],
    allPages: [],     // [{file, page(0起), w, h}] w/h 为 PDF 页宽高（pt）
    docs: {},         // 文件序号 -> pdf.js 文档（打印渲染用，与预览的文档分开）
    pages: [],        // 按当前设置选中的页（打印顺序）
    token: 0,
    previewToken: 0,
    curFile: 0,
    curPage: 0,       // 当前预览页在文件内的 0 起始序号
    previewPos: 0,    // 打印预览正在看第几张（pr.pages 下标）
    copies: 1,
    grayscale: false,
    rangeMode: 'all',
    rangeSpec: '',
    parity: 'all',
    reverse: false,
    scaleMode: 'fit',
    paper: 'A4',
    orientation: 'auto',
    err: '',
    canFilter: undefined,
  };

  // 解析页码范围（如 "1-3,5"、"1，3、5"），返回 0 起始页码升序数组；格式错误抛异常
  function prParseRange(spec, total) {
    var s = String(spec == null ? '' : spec).trim();
    s = s.replace(/[，、；;]/g, ',');
    s = s.replace(/[－—–~～]/g, '-');
    s = s.replace(/\s*-\s*/g, '-');
    s = s.replace(/\s+/g, ',');
    var tokens = s.split(',').filter(function (t) { return t; });
    if (!tokens.length) throw new Error('请输入要打印的页码，例如：1-3,5');
    var picked = {};
    tokens.forEach(function (tok) {
      var m = /^(\d+)-(\d+)$/.exec(tok);
      if (m) {
        var a = parseInt(m[1], 10), b = parseInt(m[2], 10);
        if (a > b) throw new Error('页码范围「' + tok + '」的起始页不能大于结束页');
        if (a < 1 || b > total) throw new Error('页码范围「' + tok + '」超出范围（共 ' + total + ' 页）');
        for (var i = a; i <= b; i++) picked[i - 1] = true;
        return;
      }
      if (/^\d+$/.test(tok)) {
        var n = parseInt(tok, 10);
        if (n < 1 || n > total) throw new Error('页码 ' + n + ' 超出范围（共 ' + total + ' 页）');
        picked[n - 1] = true;
        return;
      }
      throw new Error('无法识别的页码「' + tok + '」，请用 1-3,5 这样的格式');
    });
    var out = [];
    for (var k = 0; k < total; k++) if (picked[k]) out.push(k);
    if (!out.length) throw new Error('没有可打印的页码');
    return out;
  }

  // 读取单个 PDF 每页尺寸（pt）：优先 pdf-lib（只解析结构，快），失败再用 pdf.js
  function prReadPageSizes(bytes, fi) {
    function byPdfjs() {
      return window.pdfjsLib.getDocument(pdfjsOptions(bytes.slice())).promise.then(function (doc) {
        var sizes = [];
        var chain = Promise.resolve();
        for (var n = 1; n <= doc.numPages; n++) {
          (function (pageNo) {
            chain = chain.then(function () { return doc.getPage(pageNo); }).then(function (pg) {
              var vp = pg.getViewport({ scale: 1 });
              sizes.push({ w: vp.width, h: vp.height });
            });
          })(n);
        }
        return chain.then(function () {
          try { doc.destroy(); } catch (e) {}
          return sizes;
        });
      });
    }
    if (typeof window.PDFLib !== 'undefined') {
      return window.PDFLib.PDFDocument.load(bytes.slice(), { ignoreEncryption: true, updateMetadata: false })
        .then(function (doc) {
          return doc.getPages().map(function (p) {
            var sz = p.getSize();
            return { w: sz.width, h: sz.height };
          });
        })
        .catch(function () { return byPdfjs(); });
    }
    return byPdfjs();
  }

  // 收集本次预览里所有文件的所有页（按文件顺序、页顺序拼接）
  function prCollectPages() {
    pr.allPages = [];
    var chain = Promise.resolve();
    pr.items.forEach(function (it, fi) {
      chain = chain.then(function () {
        return prReadPageSizes(it.bytes, fi).then(function (sizes) {
          sizes.forEach(function (sz, pi) {
            pr.allPages.push({ file: fi, page: pi, w: sz.w, h: sz.h });
          });
        });
      });
    });
    return chain.then(function () {
      var total = pr.allPages.length;
      if (!total) throw new Error('没有可打印的页面');
    });
  }

  // 按打印设置计算最终选中的页（已应用奇偶、逆序）；结果写入 pr.pages / pr.err
  function prSelectPages() {
    var total = pr.allPages.length;
    var err = '';
    var picked = [];
    if (pr.rangeMode === 'current') {
      var cur = -1;
      for (var i = 0; i < total; i++) {
        if (pr.allPages[i].file === pr.curFile && pr.allPages[i].page === pr.curPage) { cur = i; break; }
      }
      picked = [cur < 0 ? 0 : cur];
    } else if (pr.rangeMode === 'custom') {
      try {
        picked = prParseRange(pr.rangeSpec, total);
      } catch (e) {
        err = e.message || String(e);
      }
    } else {
      for (var j = 0; j < total; j++) picked.push(j);
    }
    if (!err) {
      if (pr.parity === 'odd') picked = picked.filter(function (k) { return (k + 1) % 2 === 1; });
      else if (pr.parity === 'even') picked = picked.filter(function (k) { return (k + 1) % 2 === 0; });
      if (pr.reverse) picked = picked.slice().reverse();
      if (!picked.length) err = '当前设置下没有可打印的页面';
    }
    pr.err = err;
    pr.pages = err ? [] : picked.map(function (k) { return pr.allPages[k]; });
    if (pr.previewPos >= pr.pages.length) pr.previewPos = 0;
    if (pr.previewPos < 0) pr.previewPos = 0;
    return pr.pages;
  }

  // 纸张与方向：orientation=auto 跟随所选第一页的横竖（与桌面版一致）
  function prResolvePaper(firstPage) {
    var item = PRINT_PAPERS[pr.paper] || PRINT_PAPERS.A4;
    var landscape;
    if (pr.orientation === 'auto') landscape = !!(firstPage && firstPage.w > firstPage.h);
    else landscape = pr.orientation === 'landscape';
    return {
      key: pr.paper in PRINT_PAPERS ? pr.paper : 'A4',
      label: item.label,
      landscape: landscape,
      w: landscape ? item.h : item.w,
      h: landscape ? item.w : item.h,
    };
  }

  // 计算一页在纸张上的位置与大小（mm）；fit/actual/shrink 与桌面版逻辑对应
  function prLayout(page, paper) {
    var pw = page.w * 25.4 / 72;   // 页面物理宽 mm
    var ph = page.h * 25.4 / 72;   // 页面物理高 mm
    var m = PRINT_MARGIN_MM;
    var availW = Math.max(10, paper.w - m * 2);
    var availH = Math.max(10, paper.h - m * 2);
    var w, h, x, y;
    if (pr.scaleMode === 'actual') {
      // 实际大小：按物理尺寸居中，超出纸张的部分在打印时被裁掉
      w = pw; h = ph;
      x = (paper.w - w) / 2;
      y = (paper.h - h) / 2;
    } else {
      var k = Math.min(availW / pw, availH / ph);
      if (pr.scaleMode === 'shrink') k = Math.min(1, k);
      w = pw * k; h = ph * k;
      x = m + (availW - w) / 2;
      y = m + (availH - h) / 2;
    }
    return { x: x, y: y, w: w, h: h };
  }

  function prGetDoc(fi) {
    if (pr.docs[fi]) return Promise.resolve(pr.docs[fi]);
    return window.pdfjsLib.getDocument(pdfjsOptions(pr.items[fi].bytes.slice())).promise.then(function (doc) {
      pr.docs[fi] = doc;
      return doc;
    });
  }

  // 更新汇总文字、错误提示、按钮状态、翻页条
  function prUpdateChrome() {
    var msg = $('#prMsg');
    var summary = $('#prSummary');
    var go = $('#prGo');
    if (!pr.loaded && !pr.err) {
      msg.hidden = true;
      summary.textContent = '正在读取页面信息…';
      go.disabled = true;
      $('#prPager').hidden = true;
      return;
    }
    if (pr.err) {
      msg.textContent = pr.err;
      msg.hidden = false;
      summary.textContent = '—';
      $('#prPager').hidden = true;
    } else {
      msg.hidden = true;
      var paper = prResolvePaper(pr.pages[0]);
      var n = pr.pages.length;
      var sheets = n * pr.copies;
      summary.textContent = paper.label + ' · ' + (paper.landscape ? '横向' : '纵向') + ' · ' + n + ' 页' +
        (pr.copies > 1 ? ' × ' + pr.copies + ' 份' : '') + ' · ' + (pr.grayscale ? '黑白' : '彩色') +
        ' · 共 ' + sheets + ' 张';
      $('#prPager').hidden = false;
      $('#prPageInfo').textContent = '第 ' + (pr.previewPos + 1) + ' / ' + n + ' 页';
      $('#prPrevPage').disabled = pr.previewPos <= 0;
      $('#prNextPage').disabled = pr.previewPos >= n - 1;
    }
    go.disabled = !!pr.err || !pr.pages.length || !!pr.busy;
  }

  // 渲染右侧实时预览（纸张比例、页面位置、灰度效果都按真实打印结果模拟）
  function prRenderPreview() {
    if (!pr.open) return;
    prSelectPages();
    prUpdateChrome();
    var token = ++pr.previewToken;
    var paperEl = $('#prPaperSheet');
    var img = $('#prPaperImg');
    if (!pr.loaded || pr.err || !pr.pages.length) {
      paperEl.hidden = true;
      img.hidden = true;
      img.removeAttribute('src');
      return;
    }
    var pageRef = pr.pages[pr.previewPos];
    var paper = prResolvePaper(pr.pages[0]);
    var wrap = $('#prPaperWrap');
    var maxH = Math.max(180, Math.min(520, (wrap.clientHeight || 420) - 12));
    var maxW = Math.max(180, (wrap.clientWidth || 520) - 12);
    var ph = maxH;
    var pwid = ph * paper.w / paper.h;
    if (pwid > maxW) {
      pwid = maxW;
      ph = pwid * paper.h / paper.w;
    }
    paperEl.style.width = Math.round(pwid) + 'px';
    paperEl.style.height = Math.round(ph) + 'px';
    paperEl.hidden = false;
    paperEl.setAttribute('data-paper', paper.label + (paper.landscape ? ' 横向' : ' 纵向'));

    prGetDoc(pageRef.file).then(function (doc) {
      if (token !== pr.previewToken) return null;
      return doc.getPage(pageRef.page + 1);
    }).then(function (page) {
      if (!page || token !== pr.previewToken) return null;
      var vp1 = page.getViewport({ scale: 1 });
      var lay = prLayout(pageRef, paper);
      var targetW = Math.max(40, pwid * (lay.w / paper.w));
      var scale = Math.min(6, Math.max(0.05, targetW / vp1.width));
      var vp = page.getViewport({ scale: scale });
      var canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(vp.width));
      canvas.height = Math.max(1, Math.round(vp.height));
      var ctx = canvas.getContext('2d', { alpha: false });
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      return page.render({ canvasContext: ctx, viewport: vp }).promise.then(function () {
        if (token !== pr.previewToken) return;
        img.src = canvas.toDataURL('image/jpeg', 0.86);
        img.style.left = (lay.x / paper.w * 100).toFixed(4) + '%';
        img.style.top = (lay.y / paper.h * 100).toFixed(4) + '%';
        img.style.width = (lay.w / paper.w * 100).toFixed(4) + '%';
        img.style.height = (lay.h / paper.h * 100).toFixed(4) + '%';
        img.classList.toggle('gray', !!pr.grayscale);
        img.hidden = false;
      });
    }).catch(function (e) {
      if (token !== pr.previewToken) return;
      console.error('打印预览渲染失败', e);
    });
  }

  // 设置变化后稍作防抖再刷新预览，避免连续输入时重复渲染
  var prTimer = null;
  function prSchedulePreview(delay) {
    clearTimeout(prTimer);
    prTimer = setTimeout(function () {
      if (pr.open) prRenderPreview();
    }, delay == null ? 70 : delay);
  }

  // 把面板控件重置为默认值（每次打开打印弹窗时调用）
  function prResetUI() {
    var copies = $('#prCopies');
    if (copies) copies.value = '1';
    var gray = $('#prGray');
    if (gray) gray.checked = false;
    var rev = $('#prReverse');
    if (rev) rev.checked = false;
    var spec = $('#prRangeSpec');
    if (spec) { spec.value = ''; spec.disabled = true; }
    var scale = $('#prScale');
    if (scale) scale.value = 'fit';
    var paper = $('#prPaper');
    if (paper) paper.value = 'A4';
    $$('#prRangeMode button').forEach(function (b) { b.classList.toggle('active', b.getAttribute('data-mode') === 'all'); });
    $$('#prParity button').forEach(function (b) { b.classList.toggle('active', b.getAttribute('data-parity') === 'all'); });
    $$('#prOrientation button').forEach(function (b) { b.classList.toggle('active', b.getAttribute('data-orient') === 'auto'); });
  }

  function openPrintDialog() {
    if (!pv.open || !pv.items.length) return;
    if (typeof window.pdfjsLib === 'undefined') {
      toast('预览组件未加载，无法打印', 'err');
      return;
    }
    if (pr.open) return;
    pr.items = pv.items.map(function (it) { return { name: it.name, bytes: it.bytes }; });
    pr.curFile = pv.idx;
    pr.curPage = Math.max(0, pv.page - 1);
    pr.copies = 1;
    pr.grayscale = false;
    pr.rangeMode = 'all';
    pr.rangeSpec = '';
    pr.parity = 'all';
    pr.reverse = false;
    pr.scaleMode = 'fit';
    pr.paper = 'A4';
    pr.orientation = 'auto';
    pr.previewPos = 0;
    pr.err = '';
    pr.loaded = false;
    pr.busy = false;
    pr.allPages = [];
    pr.pages = [];
    Object.keys(pr.docs).forEach(function (k) {
      try { pr.docs[k].destroy(); } catch (e) {}
    });
    pr.docs = {};
    pr.open = true;
    prResetUI();
    var modal = $('#printModal');
    modal.hidden = false;
    document.body.classList.add('pr-open');
    try { modal.querySelector('.modal-dialog').focus(); } catch (e) {}
    prUpdateChrome();

    var token = ++pr.token;
    prCollectPages().then(function () {
      if (!pr.open || token !== pr.token) return;
      pr.loaded = true;
      pr.pages = pr.allPages.slice();
      prRenderPreview();
    }).catch(function (e) {
      if (!pr.open || token !== pr.token) return;
      console.error('读取打印页面信息失败', e);
      pr.loaded = true;
      pr.err = '读取 PDF 页面信息失败：' + ((e && e.message) || e || '未知错误');
      prUpdateChrome();
    });
  }

  function closePrintDialog() {
    if (!pr.open) return;
    pr.open = false;
    pr.token++;
    pr.previewToken++;
    clearTimeout(prTimer);
    $('#printModal').hidden = true;
    document.body.classList.remove('pr-open');
    Object.keys(pr.docs).forEach(function (k) {
      try { pr.docs[k].destroy(); } catch (e) {}
    });
    pr.docs = {};
    pr.items = [];
    pr.allPages = [];
    pr.pages = [];
    pr.loaded = false;
    pr.busy = false;
  }

  // 是否支持 canvas filter（灰度用；不支持时退回逐像素计算）
  function prDetectFilter() {
    try {
      var c = document.createElement('canvas');
      c.width = c.height = 2;
      var ctx = c.getContext('2d');
      if (typeof ctx.filter !== 'string') return false;
      ctx.filter = 'grayscale(1)';
      ctx.fillStyle = '#ff0000';
      ctx.fillRect(0, 0, 2, 2);
      var d = ctx.getImageData(0, 0, 1, 1).data;
      return Math.abs(d[0] - d[1]) < 8 && d[0] > 10;
    } catch (e) {
      return false;
    }
  }

  function prToGrayscale(canvas) {
    var out = document.createElement('canvas');
    out.width = canvas.width;
    out.height = canvas.height;
    var ctx = out.getContext('2d');
    if (pr.canFilter === undefined) pr.canFilter = prDetectFilter();
    if (pr.canFilter) {
      ctx.filter = 'grayscale(1)';
      ctx.drawImage(canvas, 0, 0);
      ctx.filter = 'none';
      return out;
    }
    ctx.drawImage(canvas, 0, 0);
    try {
      var img = ctx.getImageData(0, 0, out.width, out.height);
      var d = img.data;
      for (var i = 0; i < d.length; i += 4) {
        var v = (d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114) | 0;
        d[i] = d[i + 1] = d[i + 2] = v;
      }
      ctx.putImageData(img, 0, 0);
    } catch (e) {}
    return out;
  }

  function prCanvasToBlob(canvas, type, quality) {
    return new Promise(function (resolve, reject) {
      try {
        canvas.toBlob(function (blob) {
          if (blob) resolve(blob);
          else reject(new Error('生成打印图像失败'));
        }, type, quality);
      } catch (e) {
        reject(e);
      }
    });
  }

  // 生成打印用 HTML：每页一个纸张大小的 div，图片按 mm 精确定位
  function prBuildHtml(seq, paper, title) {
    var W = paper.w;
    var H = paper.h;
    var css = '@page{size:' + W + 'mm ' + H + 'mm;margin:0;}' +
      'html,body{margin:0;padding:0;background:#fff;-webkit-print-color-adjust:exact;print-color-adjust:exact;}' +
      '.pg{position:relative;width:' + W + 'mm;height:' + (H - 0.1) + 'mm;overflow:hidden;' +
      'page-break-after:always;break-after:page;background:#fff;}' +
      '.pg:last-child{page-break-after:auto;break-after:auto;}' +
      '.pg img{position:absolute;display:block;border:0;margin:0;padding:0;}';
    var body = seq.map(function (rec) {
      return '<div class="pg"><img alt="" src="' + rec.url + '" style="left:' + rec.x.toFixed(3) + 'mm;top:' +
        rec.y.toFixed(3) + 'mm;width:' + rec.w.toFixed(3) + 'mm;height:' + rec.h.toFixed(3) + 'mm"></div>';
    }).join('');
    var safeTitle = String(title || '打印').replace(/[<>&"]/g, ' ');
    return '<!DOCTYPE html><html><head><meta charset="utf-8"><title>' + safeTitle + '</title><style>' + css +
      '</style></head><body>' + body + '</body></html>';
  }

  // 把打印 HTML 写进隐藏 iframe，等图片加载完成后调起浏览器打印窗口
  function prInvokePrint(html, paper, urls) {
    return new Promise(function (resolve, reject) {
      var old = document.getElementById('prPrintFrame');
      if (old && old.parentNode) old.parentNode.removeChild(old);
      var frame = document.createElement('iframe');
      frame.id = 'prPrintFrame';
      frame.setAttribute('aria-hidden', 'true');
      frame.setAttribute('tabindex', '-1');
      frame.style.cssText = 'position:fixed;left:-10000px;top:0;width:' + paper.w + 'mm;height:' + paper.h +
        'mm;border:0;pointer-events:none;opacity:0;';
      document.body.appendChild(frame);
      var doc = frame.contentWindow.document;
      doc.open();
      doc.write(html);
      doc.close();

      var imgs = Array.prototype.slice.call(doc.images || []);
      var wait = Promise.all(imgs.map(function (im) {
        if (im.complete && im.naturalWidth) return Promise.resolve();
        return new Promise(function (res) {
          im.addEventListener('load', res);
          im.addEventListener('error', res);
          setTimeout(res, 8000);
        });
      }));

      wait.then(function () {
        return new Promise(function (r) { setTimeout(r, 220); });
      }).then(function () {
        var win = frame.contentWindow;
        var cleaned = false;
        function cleanup() {
          if (cleaned) return;
          cleaned = true;
          setTimeout(function () {
            if (frame.parentNode) frame.parentNode.removeChild(frame);
            (urls || []).forEach(function (u) { try { URL.revokeObjectURL(u); } catch (e) {} });
          }, 1500);
        }
        try { win.addEventListener('afterprint', cleanup); } catch (e) {}
        try {
          win.focus();
          win.print();
        } catch (e) {
          cleanup();
          reject(e);
          return;
        }
        // 个别浏览器不触发 afterprint，兜底延时清理
        setTimeout(cleanup, 180000);
        resolve();
      });
    });
  }

  // 真正执行打印：先把选中的页按打印 DPI 渲染成图（灰度在此时烘焙进图像），再调起浏览器打印
  function prDoPrint() {
    if (pr.busy || !pr.loaded) return;
    prSelectPages();
    if (pr.err || !pr.pages.length) {
      prUpdateChrome();
      return;
    }
    var pages = pr.pages.slice();
    var copies = Math.max(1, Math.min(99, parseInt(pr.copies, 10) || 1));
    pr.copies = copies;
    var paper = prResolvePaper(pages[0]);
    var grayscale = !!pr.grayscale;
    var total = pages.length * copies;
    var btn = $('#prGo');
    pr.busy = true;
    btn.disabled = true;
    btn.textContent = '正在准备…（0/' + total + '）';

    var images = [];
    var cache = {};
    var done = 0;
    var urls = [];
    var chain = Promise.resolve();

    pages.forEach(function (p) {
      chain = chain.then(function () {
        var key = p.file + ':' + p.page;
        if (cache[key]) {
          images.push(cache[key]);
          done++;
          btn.textContent = '正在准备…（' + done + '/' + total + '）';
          return null;
        }
        var lay = prLayout(p, paper);
        return prGetDoc(p.file).then(function (doc) {
          return doc.getPage(p.page + 1);
        }).then(function (page) {
          var vp1 = page.getViewport({ scale: 1 });
          var targetW = lay.w * PRINT_RENDER_DPI / 25.4;
          var scale = Math.min(targetW / vp1.width, PRINT_MAX_DPI / 72);
          var estW = vp1.width * scale;
          var estH = vp1.height * scale;
          var maxSide = Math.max(estW, estH);
          if (maxSide > PRINT_MAX_SIDE) scale *= PRINT_MAX_SIDE / maxSide;
          var vp = page.getViewport({ scale: scale });
          var canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(vp.width));
          canvas.height = Math.max(1, Math.round(vp.height));
          var ctx = canvas.getContext('2d', { alpha: false });
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          return page.render({ canvasContext: ctx, viewport: vp }).promise.then(function () {
            var out = grayscale ? prToGrayscale(canvas) : canvas;
            return prCanvasToBlob(out, 'image/jpeg', 0.93);
          }).then(function (blob) {
            var url = URL.createObjectURL(blob);
            urls.push(url);
            var rec = { url: url, x: lay.x, y: lay.y, w: lay.w, h: lay.h };
            cache[key] = rec;
            images.push(rec);
            done++;
            btn.textContent = '正在准备…（' + done + '/' + total + '）';
          });
        });
      });
    });

    chain.then(function () {
      if (!pr.open) throw new Error('打印已取消');
      // 按份数展开：第 1 份全部页，第 2 份全部页…（与桌面版发送顺序一致）
      var seq = [];
      for (var c = 0; c < copies; c++) {
        for (var i = 0; i < pages.length; i++) seq.push(images[i]);
      }
      var title = (pr.items[0] && pr.items[0].name) || '打印';
      var html = prBuildHtml(seq, paper, title);
      btn.textContent = '正在调起打印…';
      return prInvokePrint(html, paper, urls);
    }).catch(function (e) {
      if (e && e.message === '打印已取消') return;
      console.error('打印准备失败', e);
      toast('打印准备失败：' + ((e && e.message) || e || '未知错误'), 'err');
    }).then(function () {
      pr.busy = false;
      btn.textContent = '打印';
      if (pr.open) prUpdateChrome();
    });
  }

  function initPrint() {
    $('#pvPrint').addEventListener('click', openPrintDialog);
    $$('[data-pr-close]').forEach(function (el) {
      el.addEventListener('click', closePrintDialog);
    });
    $('#prGo').addEventListener('click', prDoPrint);

    $('#prCopies').addEventListener('input', function () {
      var n = parseInt(this.value, 10);
      if (!isNaN(n) && n >= 1) pr.copies = Math.min(99, n);
      prUpdateChrome();
    });
    $('#prCopies').addEventListener('blur', function () {
      var n = parseInt(this.value, 10);
      if (isNaN(n) || n < 1) n = 1;
      if (n > 99) n = 99;
      pr.copies = n;
      this.value = String(n);
      prUpdateChrome();
    });
    $('#prGray').addEventListener('change', function () {
      pr.grayscale = !!this.checked;
      prSchedulePreview(0);
    });
    $('#prReverse').addEventListener('change', function () {
      pr.reverse = !!this.checked;
      prSchedulePreview(0);
    });

    $$('#prRangeMode button').forEach(function (b) {
      b.addEventListener('click', function () {
        pr.rangeMode = b.getAttribute('data-mode');
        $$('#prRangeMode button').forEach(function (x) { x.classList.toggle('active', x === b); });
        var spec = $('#prRangeSpec');
        spec.disabled = pr.rangeMode !== 'custom';
        if (pr.rangeMode === 'custom') {
          spec.focus();
        }
        pr.previewPos = 0;
        prSchedulePreview(0);
      });
    });
    $('#prRangeSpec').addEventListener('input', function () {
      pr.rangeSpec = this.value;
      pr.previewPos = 0;
      prSchedulePreview(140);
    });
    $$('#prParity button').forEach(function (b) {
      b.addEventListener('click', function () {
        pr.parity = b.getAttribute('data-parity');
        $$('#prParity button').forEach(function (x) { x.classList.toggle('active', x === b); });
        pr.previewPos = 0;
        prSchedulePreview(0);
      });
    });
    $('#prScale').addEventListener('change', function () {
      pr.scaleMode = this.value;
      prSchedulePreview(0);
    });
    $('#prPaper').addEventListener('change', function () {
      pr.paper = this.value;
      prSchedulePreview(0);
    });
    $$('#prOrientation button').forEach(function (b) {
      b.addEventListener('click', function () {
        pr.orientation = b.getAttribute('data-orient');
        $$('#prOrientation button').forEach(function (x) { x.classList.toggle('active', x === b); });
        prSchedulePreview(0);
      });
    });
    $('#prPrevPage').addEventListener('click', function () {
      if (pr.previewPos <= 0) return;
      pr.previewPos--;
      prRenderPreview();
    });
    $('#prNextPage').addEventListener('click', function () {
      if (pr.previewPos >= pr.pages.length - 1) return;
      pr.previewPos++;
      prRenderPreview();
    });

    var resizeTimer = null;
    window.addEventListener('resize', function () {
      if (!pr.open) return;
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(function () {
        if (pr.open) prRenderPreview();
      }, 160);
    });
  }

  // ======================================================================
  // 六、拖拽支持（三个面板各自接收，按当前页签自动分派）
  // ======================================================================
  function bindDrop(panelSel, handler) {
    var panel = $(panelSel);
    if (!panel) return;

    ['dragenter', 'dragover'].forEach(function (ev) {
      panel.addEventListener(ev, function (e) {
        if (e.dataTransfer) {
          // 只对文件拖拽高亮
          var types = e.dataTransfer.types || [];
          var hasFile = Array.prototype.indexOf.call(types, 'Files') >= 0;
          if (!hasFile) return;
          e.dataTransfer.dropEffect = 'copy';
        }
        e.preventDefault();
        e.stopPropagation();
        panel.classList.add('dragging');
      });
    });
    panel.addEventListener('dragleave', function (e) {
      if (!e.relatedTarget || !panel.contains(e.relatedTarget)) panel.classList.remove('dragging');
    });
    panel.addEventListener('drop', function (e) {
      e.preventDefault();
      e.stopPropagation();
      panel.classList.remove('dragging');
      var files = e.dataTransfer ? Array.prototype.slice.call(e.dataTransfer.files || []) : [];
      if (files.length) handler(files);
    });
  }

  function onDropLayout(files) {
    addLayoutFiles(files);
  }
  function onDropMerge(files) {
    addMergeFiles(files);
  }
  function onDropSplit(files) {
    var pdfs = files.filter(isPdfFile);
    if (!pdfs.length) {
      toast('PDF 拆分只接受 .pdf 文件', 'warn');
      return;
    }
    if (pdfs.length > 1) {
      toast('一次拆分一个 PDF，已取第一个：' + pdfs[0].name + '（其余请分别拖入）', 'warn');
    }
    showSplitSource(pdfs[0]);
  }

  function initDrop() {
    bindDrop('#panel-layout', onDropLayout);
    bindDrop('#panel-merge', onDropMerge);
    bindDrop('#panel-split', onDropSplit);

    // 拖到页面其他位置时不要直接打开文件
    ['dragover', 'drop'].forEach(function (ev) {
      document.addEventListener(ev, function (e) {
        if (e.target && e.target.closest && e.target.closest('.tool-panel')) return;
        e.preventDefault();
      });
    });
  }

  // 动态加载一个脚本，失败时把 <script> 移除并返回 rejected promise
  function loadScript(url) {
    return new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = url;
      s.async = false;
      s.onload = function () { resolve(url); };
      s.onerror = function () {
        if (s.parentNode) s.parentNode.removeChild(s);
        reject(new Error('加载失败：' + url));
      };
      document.head.appendChild(s);
    });
  }

  // 依次尝试多个候选地址，返回第一个加载成功的地址
  function loadFirst(urls) {
    return urls.reduce(function (p, url) {
      return p.then(function (v) { return v; }, function () { return loadScript(url); });
    }, Promise.reject(new Error('没有候选地址')));
  }

  // 检查第三方库是否齐全；index.html 里的静态 <script> 没加载到时，按候选路径补加载
  // （兼容标准布局 vendor/… 与平铺布局 根目录/…，也兼容后续调整后的上传方式）
  function ensureLibs() {
    var needPdfLib = typeof window.PDFLib === 'undefined';
    var needZip = typeof window.JSZip === 'undefined';
    var needPdfjs = typeof window.pdfjsLib === 'undefined';
    if (!needPdfLib && !needZip && !needPdfjs) return Promise.resolve(true);

    var chain = Promise.resolve(true);
    if (needPdfLib) {
      chain = chain.then(function () { return loadFirst(['vendor/pdf-lib.min.js', 'pdf-lib.min.js']); });
    }
    if (needZip) {
      chain = chain.then(function () { return loadFirst(['vendor/jszip.min.js', 'jszip.min.js']); });
    }
    if (needPdfjs) {
      chain = chain.then(function () {
        return loadFirst(['vendor/pdfjs/pdf.min.js', 'pdf.min.js']).then(function (url) {
          if (url.indexOf('vendor/pdfjs/') !== -1) {
            PDFJS_LAYOUT = 'nested';
            PDFJS_BASE = new URL('vendor/pdfjs/', window.location.href).href;
          } else {
            PDFJS_LAYOUT = 'flat';
            PDFJS_BASE = new URL('./', window.location.href).href;
          }
        });
      });
    }
    return chain.then(function () { return true; }, function (err) {
      console.warn('第三方库补加载失败：', err);
      return false;
    });
  }

  // ======================================================================
  // 七、启动
  // ======================================================================
  function boot() {
    initSiteLinks();
    initSupportJump();
    initTabs();
    initPreview();
    initPrint();

    var needLoad = typeof window.PDFLib === 'undefined' || typeof window.JSZip === 'undefined' || typeof window.pdfjsLib === 'undefined';
    if (needLoad) toast('正在加载在线工具组件…');

    ensureLibs().then(function () {
      if (typeof window.PDFLib === 'undefined' || typeof window.JSZip === 'undefined' || typeof window.pdfjsLib === 'undefined') {
        toast('在线工具组件加载失败，请刷新重试；也可以直接下载 Windows 桌面版使用', 'err');
        return;
      }
      try {
        window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS_BASE + 'pdf.worker.min.js';
      } catch (e) {
        console.warn('设置 pdf.js worker 失败', e);
      }

      initLayout();
      initMerge();
      initSplit();
      initDrop();
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
